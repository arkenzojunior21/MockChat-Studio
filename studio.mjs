import { parseEnv } from 'node:util';
import { studioPage } from './design.mjs';
import { design, serveDesign } from './design.mjs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { openArchive } from './archive.mjs';
import { searchBlog, templatePath } from './blog.mjs';
import { generatePhoneNumbers } from './phone.mjs';
import { accountRoute, clientSession, currentUser, openAccounts, personalize } from './accounts.mjs';
import { brandHtml, brandIcon, brandTranslations } from './brand.mjs';
import { handleSync } from './sync.mjs';
import { handleSupportForm, localizeSupport } from './forms.mjs';
import { identityFormAction, identityDownloads, renderIdentity } from './identity.mjs';
import { discoverPublicReferences } from './capture.mjs';
import { renderPreview } from './render.mjs';
import { editorialRoute, grantEditor, publishedArticles } from './editorial.mjs';

const origin = 'https://fakedetail.com';
const root = path.dirname(fileURLToPath(import.meta.url));
const cache = path.join(root, '.site-cache');
const routes = new Set(JSON.parse(await readFile(path.join(root, 'routes.json'), 'utf8')));
const pending = new Map();
const resource = /\.(?:css|m?js|json|webmanifest|ico|png|jpe?g|webp|svg|avif|gif|bmp|woff2?|ttf|otf|eot|mp[34]|webm|wav|ogg|pdf|wasm)$/i;
const blog = /^\/blog\/(?!wp-|feed(?:\/|$))[a-z0-9/-]*$/i;
const port = Number(process.env.PORT || 4173);
const bind = process.env.MOCKCHAT_HOST || '127.0.0.1';
const publicUrl = new URL(process.env.MOCKCHAT_PUBLIC_URL || ('http://127.0.0.1:' + port));
if (!['http:','https:'].includes(publicUrl.protocol) || publicUrl.username || publicUrl.password || publicUrl.pathname !== '/') {
  throw new Error('MOCKCHAT_PUBLIC_URL must be an HTTP(S) origin.');
}
const local = publicUrl.origin;
const editorAccounts = await readFile(new URL('./editor-account.js',import.meta.url));
const readArchive = await openArchive(path.join(root, 'site'));
const production = process.env.NODE_ENV === 'production';
if (production && (!local.startsWith('https://') || !process.env.MOCKCHAT_DATA_DIR || !process.env.MOCKCHAT_SUPPORT_DIR)) {
  throw new Error('Production requires an HTTPS public URL and persistent data and support directories.');
}
let tunnelUrl;
if (!production && !process.env.MOCKCHAT_PUBLIC_URL && bind === '127.0.0.1') {
  let tunnel = process.env.MOCKCHAT_DEV_TUNNEL_URL;
  if (tunnel === undefined) {
    try {
      tunnel = parseEnv(await readFile(new URL('./.env', import.meta.url), 'utf8')).MOCKCHAT_DEV_TUNNEL_URL;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (tunnel) {
    if (!/^https:\/\/[a-z0-9-]+\.([a-z0-9-]+\.)?devtunnels\.ms\/?$/i.test(tunnel)) {
      throw new Error('MOCKCHAT_DEV_TUNNEL_URL must be an HTTPS Dev Tunnel origin.');
    }
    tunnelUrl = new URL(tunnel);
  }
}
const offline = production || process.env.MOCKCHAT_OFFLINE === '1';
const refresh = process.argv.includes('--capture') && process.argv.includes('--refresh');
if (refresh && offline) throw new Error('Refreshing requires a network connection.');
if (!offline) await mkdir(cache, { recursive: true });

function publicKey(url, expectedOrigin = local) {
  if (url.origin !== expectedOrigin || /%2f|%5c|%2e/i.test(url.pathname)) return null;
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

function localize(body, mime, local) {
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
  if (refresh) return capture(key, entry);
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

if (process.argv[2] === '--grant-editor') {
  const db = await openAccounts();
  try { grantEditor(db, process.argv[3] || ''); console.log('Peran editor tersimpan.'); } finally { db.close(); }
} else if (process.argv.includes('--capture')) {
  const queue = [...routes, templatePath].sort((a, b) => a.length - b.length);
  const seen = new Set(queue);
  let completed = 0;
  let failed = 0;
  function discover(item, key) {
    if (!/html|css/i.test(item.mime)) return;
    const source = item.body.toString('utf8');
    for (const reference of discoverPublicReferences(source, item.mime, origin + key)) {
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
  const db = await openAccounts();
  http.createServer(async (req, res) => {
    const host = req.headers.host?.toLowerCase();
    const forwarded = req.headers['x-forwarded-host'];
    const viaTunnel = tunnelUrl && forwarded === tunnelUrl.host &&
      req.headers['x-forwarded-proto'] === 'https' && host === 'localhost:' + port;
    const directTunnel = tunnelUrl && host === tunnelUrl.host && !forwarded;
    const local = viaTunnel || directTunnel ? tunnelUrl.origin : publicUrl.origin;
    if (!viaTunnel && !directTunnel && host !== publicUrl.host) {
      res.writeHead(421).end('Open ' + publicUrl.origin);
      return;
    }
    try {
      // Dev Tunnels rewrites both Host and same-site Origin to the loopback target.
      if (viaTunnel && req.headers.origin === 'http://' + host) req.headers.origin = local;
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('X-Frame-Options','SAMEORIGIN');
      if (production) res.setHeader('Strict-Transport-Security','max-age=31536000');
      const url = new URL(req.url, local);
      if (serveDesign(url.pathname,res)) return;
      if (url.pathname === '/healthz') { db.prepare('SELECT 1').get(); res.writeHead(200).end('ok'); return; }
      if (url.origin !== local) { res.writeHead(400).end(); return; }
      if (url.pathname === '/editor-account.js') {
        res.writeHead(200,{'Content-Type':'text/javascript'}).end(editorAccounts);
        return;
      }
      if (url.pathname === '/mockchat-icon.svg') {
        res.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(brandIcon);
        return;
      }
      if (['GET','HEAD'].includes(req.method) && ['/robots.txt','/sitemap.xml'].includes(url.pathname)) {
        const sitemap = url.pathname === '/sitemap.xml';
        const content = sitemap ? '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          [...routes].map(route=>'<url><loc>'+local+route+'</loc></url>').join('') + '</urlset>' :
          'User-agent: *\nDisallow: /account\nDisallow: /checkout\nDisallow: /api/\nSitemap: '+local+'/sitemap.xml\n';
        res.writeHead(200,{'Content-Type':sitemap?'application/xml':'text/plain'}).end(content);
        return;
      }
      const user = currentUser(req, db);
      const session = clientSession(db, user);
      if (url.pathname === '/api/render/image') { await renderPreview(req,res,local,session,readArchive); return; }
      if (await accountRoute(req, res, url, db, user, local)) return;
      if (await editorialRoute(req, res, url, db, user)) return;
      if (await handleSync(req, res, url, db, user, session)) return;
      if (await handleSupportForm(req, res, url)) return;
      const identity = /^(?:\/[a-z]{2})?\/fake-name-generator\/?$/.test(url.pathname);
      if (req.method === 'POST' && url.pathname === '/assets/ajax/fake-phone-number.php') {
        await generatePhoneNumbers(req, res);
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method) && !(identity && req.method === 'POST')) {
        res.writeHead(501).end('This operation needs a local backend.');
        return;
      }
      const key = publicKey(url, local);
      if (key === null) {
        res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'}).end(
          studioPage('Halaman tidak ditemukan','<a href="/">Kembali ke MOCKCHAT STUDIO</a>',user));
        return;
      }
      const query = key === '/blog/' && url.searchParams.get('s')?.trim().slice(0, 200);
      const item = await load(query ? templatePath : key);
      if (item.location) {
        res.writeHead(item.status, { Location: item.location }).end();
        return;
      }
      let content = item.body;
      if (url.pathname === '/assets/js/common-watermark.min.js') {
        content = Buffer.from(content.toString('utf8').replace('"FakeDetail.com"', '"MOCKCHAT STUDIO"'));
      }
      if (url.pathname.startsWith('/assets/i18n/') && item.status === 200 && /json/i.test(item.mime)) {
        content = Buffer.from(brandTranslations(content.toString('utf8')));
      }
      if (url.pathname === '/assets/js/phone-number-generator.min.js') {
        content = Buffer.from(content.toString('utf8').replace(
          "$('[data-toggle=\"tooltip\"]').tooltip()", "$.fn.tooltip && $('[data-toggle=\"tooltip\"]').tooltip()"
        ));
      }
      if (query && item.status === 200) {
        const articles = JSON.parse(await readFile(path.join(root, 'site', 'articles.json'), 'utf8'));
        const page = Math.max(1, parseInt(url.searchParams.get('paged'), 10) || 1);
        content = Buffer.from(searchBlog(content.toString('utf8'), [...publishedArticles(db),...articles], query, page));
      } else if (key === '/blog/' && item.status === 200) {
        const articles = publishedArticles(db);
        if (articles.length) {
          const list = '<section class="container"><h2>Artikel MOCKCHAT STUDIO</h2>'+articles.map(a=>'<p><a href="'+a.path+'">'+a.title+'</a></p>').join('')+'</section>';
          content = Buffer.from(content.toString('utf8').replace(/<section class="main-banner/, match=>list+match));
        }
      }
      if (/text\/html/i.test(item.mime)) {
        let html = content.toString('utf8');
        if (html.includes('common-auth.min.js')) html = html.replace(/<\/head>/i,'<script defer src="/editor-account.js"></script></head>');
        if (identity) {
          if (req.method === 'POST') html = await renderIdentity(req, html);
          html = identityDownloads(identityFormAction(html, url.pathname));
        }
        content = Buffer.from(design(brandHtml(personalize(localizeSupport(html), url.pathname, user, session)),key,user));
        res.setHeader('Cache-Control', 'private, no-store');
      }
      const body = localize(content, item.mime, local);
      res.writeHead(item.status, {
        'Content-Type': item.mime,
        'Content-Length': body.length,
        'Content-Security-Policy': "script-src 'self' 'unsafe-inline' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
        'Referrer-Policy': 'same-origin'
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      console.error(req.method, req.url.split('?')[0], error.message);
      res.writeHead(error.statusCode || 502).end(error.statusCode ? error.message : 'Could not read this page or asset.');
    }
  }).listen(port, bind, () => console.log(local));
}
