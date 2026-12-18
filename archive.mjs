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
  return async function readEntry(key) {
    const location = index[key];
    if (!location) return null;
    const [block, start, length] = location;
    if (!blocks.has(block)) {
      const data = brotliDecompressSync(await readFile(path.join(directory, block + '.br')));
      if (blocks.size >= 4) blocks.delete(blocks.keys().next().value);
      blocks.set(block, data);
    }
    return blocks.get(block).subarray(start, start + length);
  };
}
