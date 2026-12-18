import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';

export async function openArchive(directory) {
  let index;
  try {
    index = JSON.parse(await readFile(path.join(directory, 'index.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    index = {};
  }
  const blocks = new Map();
  // Frequently reused scripts and styles are scattered across compressed blocks.
  const assets = new Map();
  const inflight = new Map();
  let bytes = 0;
  async function readEntry(key) {
    if (assets.has(key)) return assets.get(key);
    const location = index[key];
    if (!location) return null;
    const [block, start, length] = location;
    if (!blocks.has(block)) {
      if (!inflight.has(block)) inflight.set(block,
        readFile(path.join(directory, block + '.br')).then(brotliDecompressSync).finally(()=>inflight.delete(block)));
      const data = await inflight.get(block);
      if (blocks.size >= 4) blocks.delete(blocks.keys().next().value);
      blocks.set(block, data);
    }
    const entry = blocks.get(block).subarray(start, start + length);
    if (length < 1024*1024 && !entry.subarray(0,9).equals(Buffer.from('text/html')) && !assets.has(key)) {
      while (bytes + length > 48*1024*1024) {
        const oldest = assets.keys().next().value;
        bytes -= assets.get(oldest).length;
        assets.delete(oldest);
      }
      bytes += length;
      assets.set(key,Buffer.from(entry));
    }
    return entry;
  }
  readEntry.has = key => Object.hasOwn(index,key);
  return readEntry;
}
