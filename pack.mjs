import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { brotliCompressSync, constants, gunzipSync } from 'node:zlib';
import { articleMetadata } from './blog.mjs';
import { openArchive } from './archive.mjs';
import { randomUUID } from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const destination = path.join(root, 'site');
const existing = process.argv.includes('--refresh') ? await openArchive(destination) : null;
const articles = new Map();
try {
  for (const article of JSON.parse(await readFile(path.join(destination, 'articles.json'), 'utf8'))) {
    articles.set(article.path, article);
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const cache = path.join(root, '.site-cache');
const routes = JSON.parse(await readFile(path.join(root, 'routes.json'), 'utf8'));
const digest = value => createHash('sha256').update(value).digest('hex');
const locales = /^\/(?:ar|de|es|fa|fr|hi|id|ja|pt|ru|tr|zh)(?=\/|$)/;
const names = new Map(routes.map(route => [digest(route), route.replace(locales, '') + '\t' + route]));
const files = (await readdir(cache)).filter(name => /^[a-f0-9]{64}$/.test(name));
files.sort((a, b) => (names.get(a) ?? '~' + a).localeCompare(names.get(b) ?? '~' + b));
await mkdir(destination, { recursive: true });
let index;
try {
  index = JSON.parse(await readFile(path.join(destination, 'index.json'), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  index = {};
}
let parts = [];
let keys = [];
let offset = 0;
let block = 0;
async function flush() {
  if (!parts.length) return;
  const compressed = brotliCompressSync(Buffer.concat(parts), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 4, [constants.BROTLI_PARAM_LGWIN]: 24 }
  });
  const name = digest(compressed).slice(0, 24);
  await writeFile(path.join(destination, name + '.br'), compressed);
  for (const [key, start, length] of keys) index[key] = [name, start, length];
  parts = [];
  keys = [];
  offset = 0;
  block++;
}
for (const key of files) {
  let entry = gunzipSync(await readFile(path.join(cache, key)));
  if (entry.subarray(0, 9).toString() === 'text/html') {
    // Discard production CDN per-request telemetry from the local snapshot.
    const clean = entry.toString('utf8').replace(/<script\b[^>]*>(?:(?!<\/script>)[\s\S])*?__CF\$cv\$params(?:(?!<\/script>)[\s\S])*?<\/script>/gi, '');
    entry = Buffer.from(clean);
    if (!names.has(key)) {
      const article = articleMetadata(clean);
      if (article) articles.set(article.path, article);
    }
  }
  if (index[key] && (!existing || (await existing(key)).equals(entry))) continue;
  if (offset + entry.length > 12 * 1024 * 1024) await flush();
  keys.push([key, offset, entry.length]);
  parts.push(entry);
  offset += entry.length;
}
await flush();
async function publish(name, value) {
  const target = path.join(destination, name);
  const temp = target + '.' + randomUUID();
  await writeFile(temp, JSON.stringify(value));
  await rename(temp, target);
}
await publish('index.json', index);
await publish('articles.json', [...articles.values()].sort((a,b) => b.published.localeCompare(a.published)));
console.log(files.length, 'public responses in', block, 'blocks');
