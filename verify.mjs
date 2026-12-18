import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';
import { blogIndex, design } from './design.mjs';

const site = new URL('./site/', import.meta.url);
const index = JSON.parse(await readFile(new URL('index.json', site), 'utf8'));
const routes = JSON.parse(await readFile(new URL('./routes.json', import.meta.url), 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const expectedPages = new Map(routes.map(route=>[hash(route),route]));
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
    const route=expectedPages.get(key);
    if (expectedPages.delete(key)) {
      if(route!=='/blog/'){
        const page=data.subarray(start,start+length).toString('utf8');
        const result=design(page.slice(page.indexOf('\n')+1),route,null);
        assert(result.includes('class="ms-head"')&&result.includes('class="ms-bottom"'),route+' layout missing');
        if(/^\/(?:[a-z]{2})?$/.test(route)){
          assert.equal(result.match(/class="ms-tool"/g)?.length,269,route+' catalog incomplete');
        }
      }
      const header = data.subarray(start, start + Math.min(length, 32768)).toString('utf8');
      assert.match(header, /^text\/html/i);
      assert.match(header, /<title[^>]*>[^<]+<\/title>/i);
    }
  }
}
assert.equal(expectedPages.size, 0, 'Sitemap pages missing from the archive');
const articles = JSON.parse(await readFile(new URL('articles.json', site), 'utf8'));
assert(articles.length > 0, 'Blog index is empty');
assert.match(blogIndex(null,articles,'chat',1), /class="ms-story-link"/);
assert.match(blogIndex(null,articles,'no-such-test-post-9865',1), /Artikel tidak ditemukan/);
assert(!blogIndex(null,articles,'"><script>alert(1)</script>',1).includes('<script>alert(1)'));
for (const article of articles) {
  const metadata = [article.title, article.summary, article.path].join(' ').toLowerCase();
  const bodyWord = article.keywords.split(' ').find(word => word.length >= 6 && !metadata.includes(word));
  assert(bodyWord, 'Article body missing from search index: ' + article.path);
  const results = Array.from({length: Math.ceil(articles.length / 9)}, (_, i) =>
    blogIndex(null, articles, bodyWord, i + 1)).join('');
  assert(results.includes('href="' + article.path + '"'), 'Body search missed ' + article.path);
  assert(results.includes('<small>' + article.date + '</small>'));
  assert(results.includes(article.title.replaceAll('<','&lt;')));
}
console.log(`Verified ${routes.length} sitemap pages, ${Object.keys(index).length} archive entries and ${articles.length} blog articles.`);
