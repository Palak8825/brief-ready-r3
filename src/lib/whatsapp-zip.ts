import { MAX_EXPORT_BYTES } from "./whatsapp-export";

/**
 * The chat inside WhatsApp's exported .zip (iPhones and "Attach media" give
 * one), read in the browser. Only the file list at the end and the chat's own
 * bytes are read, so photos and videos in a large .zip are never opened.
 */

export type ZipRead = { text: string } | { error: "zip" | "zip_no_chat" | "too_large" };

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;
/** The end record (22 bytes) and the longest comment that may follow it. */
const TAIL = 22 + 0xffff;
/** A file list longer than this isn't a chat export. */
const MAX_LIST = 8 * 1024 * 1024;

interface Entry {
  name: string;
  method: number;
  encrypted: boolean;
  packed: number;
  size: number;
  at: number;
}

const view = async (blob: Blob, from: number, to: number) => new DataView(await blob.slice(from, to).arrayBuffer());

async function entries(zip: Blob): Promise<Entry[] | null> {
  const tailAt = Math.max(0, zip.size - TAIL);
  const tail = await view(zip, tailAt, zip.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== END) end--;
  if (end < 0) return null;
  const size = tail.getUint32(end + 12, true);
  const at = tail.getUint32(end + 16, true);
  if (size > MAX_LIST || at + size > zip.size) return null;

  const list = await view(zip, at, at + size);
  const found: Entry[] = [];
  for (let p = 0; p + 46 <= list.byteLength && list.getUint32(p, true) === ENTRY; ) {
    const nameLength = list.getUint16(p + 28, true);
    found.push({
      name: new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, Math.min(nameLength, list.byteLength - p - 46))),
      encrypted: (list.getUint16(p + 8, true) & 1) === 1,
      method: list.getUint16(p + 10, true),
      packed: list.getUint32(p + 20, true),
      size: list.getUint32(p + 24, true),
      at: list.getUint32(p + 42, true),
    });
    p += 46 + nameLength + list.getUint16(p + 30, true) + list.getUint16(p + 32, true);
  }
  // Bytes that aren't a file list: the start of the .zip is missing.
  return size > 0 && found.length === 0 ? null : found;
}

/** "_chat.txt" (iPhone) or "WhatsApp Chat with Riya.txt" (Android); otherwise the only .txt. A text file sent in the chat is not the chat. */
function chatEntry(all: Entry[]): Entry | undefined {
  const texts = all.filter((e) => /\.txt$/i.test(e.name) && !e.name.startsWith("__MACOSX/"));
  const base = (e: Entry) => e.name.split("/").at(-1)!;
  return texts.find((e) => base(e) === "_chat.txt") ?? texts.find((e) => /whatsapp/i.test(base(e))) ?? (texts.length === 1 ? texts[0] : undefined);
}

export async function chatFromZip(zip: Blob): Promise<ZipRead> {
  try {
    const all = await entries(zip);
    if (!all) return { error: "zip" };
    const chat = chatEntry(all);
    if (!chat) return { error: "zip_no_chat" };
    if (chat.size > MAX_EXPORT_BYTES) return { error: "too_large" };
    if (chat.encrypted || (chat.method !== 0 && chat.method !== 8)) return { error: "zip" };

    const local = await view(zip, chat.at, chat.at + 30);
    if (local.getUint32(0, true) !== LOCAL) return { error: "zip" };
    const from = chat.at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    const packed = zip.slice(from, from + chat.packed);
    const stream = chat.method === 8 ? packed.stream().pipeThrough(new DecompressionStream("deflate-raw")) : packed.stream();

    // Counted while unpacking: the size written in the .zip can be wrong.
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let read = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      read += value.byteLength;
      if (read > MAX_EXPORT_BYTES) {
        await reader.cancel();
        return { error: "too_large" };
      }
      text += decoder.decode(value, { stream: true });
    }
    if (read !== chat.size) return { error: "zip" };
    return { text: text + decoder.decode() };
  } catch {
    // Damaged, cut short, or a browser that can't unpack.
    return { error: "zip" };
  }
}
