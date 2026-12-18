import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { openArchive } from './archive.mjs';
import { searchBlog, templatePath } from './blog.mjs';
import { generatePhoneNumbers } from './phone.mjs';

const origin = 'https://fakedetail.com';
const root = path.dirname(fileURLToPath(import.meta.url));
const cache = path.join(root, '.site-cache');
const routes = new Set(JSON.parse(await readFile(path.join(root, 'routes.json'), 'utf8')));
const pending = new Map();
const resource = /\.(?:css|m?js|json|webmanifest|ico|png|jpe?g|webp|svg|avif|gif|bmp|woff2?|ttf|otf|eot|mp[34]|webm|wav|ogg|pdf|wasm)$/i;
const blog = /^\/blog\/(?!wp-|feed(?:\/|$))[a-z0-9/-]*$/i;
const port = Number(process.env.PORT || 4173);
const local = 'http://127.0.0.1:' + port;
const readArchive = await openArchive(path.join(root, 'site'));
const offline = process.env.MOCKCHAT_OFFLINE === '1';
if (!offline) await mkdir(cache, { recursive: true });

function publicKey(url) {
  if (url.origin !== local || /%2f|%5c|%2e/i.test(url.pathname)) return null;
  if (/^\/(?:cdn-cgi\/|blog\/(?:wp-admin\/|wp-login\.php)|feedback-panel\/(?:admin|config)\.php)/i.test(url.pathname)) return null;
  if (routes.has(url.pathname) || blog.test(url.pathname)) return url.pathname;
  const trimmed = url.pathname.replace(/\/$/, '');
  if (routes.has(trimmed)) return trimmed;
  if (url.pathname === '/blog') return '/blog/';
  if (url.pathname === '/robots.txt' || url.pathname === '/sitemap.xml') return url.pathname;
  if (!resource.test(url.pathname)) return null;
  // Cache-busting values identify different deployed versions of an asset.
  return url.pathname + (/^\?(?:[\d.]+|(?:v|ver)=[\w.-]+)$/.test(url.search) ? url.search : '');
}

function localize(body, mime) {
  if (!/html|javascript|css|json|xml|svg/i.test(mime)) return body;
  let source = body.toString('utf8');
  // Preserve the current scheme and port in absolute URLs and inline JS configuration.
  source = source.replace(/(?:https?:)?\/\/(?:www\.)?fakedetail\.com(?=[/:?#"'\s<)]|$)/gi, local);
  source = source.replaceAll('https:\\/\\/fakedetail.com', local.replaceAll('/', '\\/'));
  return Buffer.from(source);
}

async function capture(key, entry) {
  const response = await fetch(origin + key, {
    redirect: 'manual',
    signal: AbortSignal.timeout(45000),
    headers: { 'Accept-Language': 'en-US,en;q=0.8' }
  });
  if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
    const next = new URL(response.headers.get('location'), origin + key);
    if (next.origin !== origin) throw new Error('External redirect');
    return { status: response.status, location: next.pathname + next.search, body: Buffer.alloc(0) };
  }
  const mime = response.headers.get('content-type') || 'application/octet-stream';
  if (!response.ok) return { status: response.status, mime: 'text/plain', body: Buffer.from('Source HTTP ' + response.status) };
  const body = Buffer.from(await response.arrayBuffer());
  const temp = entry + '.' + randomUUID();
  await writeFile(temp, gzipSync(Buffer.concat([Buffer.from(mime + '\n'), body])));
  await rename(temp, entry);
  return { status: 200, mime, body };
}

async function load(key) {
  const digest = createHash('sha256').update(key).digest('hex');
  const entry = path.join(cache, digest);
  let packed = await readArchive(digest);
  if (offline && !packed) {
    return { status: 503, mime: 'text/plain', body: Buffer.from('Resource missing from the local archive.') };
  }
  try {
    packed ??= gunzipSync(await readFile(entry));
    const end = packed.indexOf(10);
    return { status: 200, mime: packed.toString('utf8', 0, end), body: packed.subarray(end + 1) };
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (!pending.has(key)) pending.set(key, capture(key, entry).finally(() => pending.delete(key)));
  return pending.get(key);
}

if (process.argv.includes('--capture')) {
  const queue = [...routes, templatePath].sort((a, b) => a.length - b.length);
  const seen = new Set(queue);
  let completed = 0;
  let failed = 0;
  function discover(item, key) {
    if (!/html|css/i.test(item.mime)) return;
    const source = item.body.toString('utf8');
    const links = /\b(?:src|href|poster|data-src)\s*=\s*["']([^"'<>]+)["']|url\(\s*["']?([^)'"]+)["']?\s*\)/gi;
    for (const match of source.matchAll(links)) {
      let reference;
      try {
        reference = new URL((match[1] || match[2]).replaceAll('&amp;', '&'), origin + key);
      } catch {
        continue;
      }
      if (reference.origin !== origin) continue;
      const route = publicKey(new URL(reference.pathname + reference.search, local));
      if (!route || seen.has(route)) continue;
      seen.add(route);
      queue.push(route);
    }
  }
  async function worker() {
    while (queue.length) {
      const key = queue.shift();
      try {
        const page = await load(key);
        if (page.location) {
          const target = publicKey(new URL(page.location, local));
          if (target && !seen.has(target)) {
            seen.add(target);
            queue.push(target);
          }
        } else {
          if (page.status !== 200) throw new Error('HTTP ' + page.status);
          discover(page, key);
        }
        completed++;
        if (completed % 250 === 0) console.log(completed, 'captured;', queue.length, 'queued');
      } catch (error) {
        failed++;
        console.error(key, error.message);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(completed, 'pages and assets processed;', failed, 'failed');
  process.exitCode = failed ? 1 : 0;
} else {
  http.createServer(async (req, res) => {
    if (req.headers.host !== new URL(local).host) {
      res.writeHead(421).end('Open ' + local);
      return;
    }
    try {
      const url = new URL(req.url, local);
      if (req.method === 'POST' && url.pathname === '/assets/ajax/fake-phone-number.php') {
        await generatePhoneNumbers(req, res);
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(501).end('This operation needs a local backend.');
        return;
      }
      const key = publicKey(url);
      if (key === null) {
        res.writeHead(404).end('Unavailable local route');
        return;
      }
      const query = key === '/blog/' && url.searchParams.get('s')?.trim().slice(0, 200);
      const item = await load(query ? templatePath : key);
      if (item.location) {
        res.writeHead(item.status, { Location: item.location }).end();
        return;
      }
      let content = item.body;
      if (url.pathname === '/assets/js/phone-number-generator.min.js') {
        content = Buffer.from(content.toString('utf8').replace(
          "$('[data-toggle=\"tooltip\"]').tooltip()", "$.fn.tooltip && $('[data-toggle=\"tooltip\"]').tooltip()"
        ));
      }
      if (query && item.status === 200) {
        const articles = JSON.parse(await readFile(path.join(root, 'site', 'articles.json'), 'utf8'));
        const page = Math.max(1, parseInt(url.searchParams.get('paged'), 10) || 1);
        content = Buffer.from(searchBlog(content.toString('utf8'), articles, query, page));
      }
      const body = localize(content, item.mime);
      res.writeHead(item.status, {
        'Content-Type': item.mime,
        'Content-Length': body.length,
        'Content-Security-Policy': "form-action 'self'; frame-ancestors 'self'",
        'Referrer-Policy': 'no-referrer'
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      console.error(req.method, req.url.split('?')[0], error.message);
      res.writeHead(502).end('Could not read this page or asset.');
    }
  }).listen(port, '127.0.0.1', () => console.log(local));
}
