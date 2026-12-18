import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';
import { searchBlog } from './blog.mjs';

const site = new URL('./site/', import.meta.url);
const index = JSON.parse(await readFile(new URL('index.json', site), 'utf8'));
const routes = JSON.parse(await readFile(new URL('./routes.json', import.meta.url), 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const expectedPages = new Set(routes.map(hash));
const groups = new Map();
for (const [key, [block, start, length]] of Object.entries(index)) {
  if (!groups.has(block)) groups.set(block, []);
  groups.get(block).push({ key, start, length });
}
for (const [block, entries] of groups) {
  const packed = await readFile(new URL(block + '.br', site));
  assert.equal(hash(packed).slice(0, 24), block, 'Invalid archive checksum');
  const data = brotliDecompressSync(packed);
  for (const { key, start, length } of entries) {
    assert(start >= 0 && length > 0 && start + length <= data.length, 'Invalid archive offset');
    if (expectedPages.delete(key)) {
      const header = data.subarray(start, start + Math.min(length, 32768)).toString('utf8');
      assert.match(header, /^text\/html/i);
      assert.match(header, /<title[^>]*>[^<]+<\/title>/i);
    }
  }
}
assert.equal(expectedPages.size, 0, 'Sitemap pages missing from the archive');
const articles = JSON.parse(await readFile(new URL('articles.json', site), 'utf8'));
assert(articles.length > 0, 'Blog index is empty');
const template = '<main id="primary" class="site-main">Nothing Found</main>';
assert.match(searchBlog(template, articles, 'chat', 1), /class="post-box"/);
assert.equal(searchBlog(template, articles, 'no-such-test-post-9865', 1), template);
console.log(`Verified ${routes.length} sitemap pages, ${Object.keys(index).length} archive entries and ${articles.length} blog articles.`);
