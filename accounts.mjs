import { OAuth2Client } from 'google-auth-library';
import { studioPage } from './design.mjs';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createOrder, expiry, gateways, initBilling, paymentMode, settle } from './billing.mjs';
import { isEditor } from './editorial.mjs';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day = 86400000;
const sessionName = 'mockchat_session';
const nextPage = value => ['/checkout','/studio-admin'].includes(value) ? value : '/account';
const limits = { free: { records: 2, library: 3 }, premium: { records: 100, library: 200 } };

export async function openAccounts() {
  const dir = process.env.MOCKCHAT_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'MOCKCHAT STUDIO', 'app');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, 'accounts.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      salt TEXT NOT NULL, password_hash TEXT NOT NULL, recovery TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_states(hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, destination TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oauth_google(subject TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner);`);
  initBilling(db);
  return db;
}

function cookie(req) {
  return req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(sessionName + '='))?.slice(sessionName.length + 1) || '';
}

export function currentUser(req, db) {
  const key = cookie(req);
  if (!/^[\w-]{43}$/.test(key)) return null;
  return db.prepare('SELECT u.id,u.name FROM users u JOIN sessions s ON u.id=s.owner WHERE s.hash=? AND s.expires>?')
    .get(digest(key), Date.now()) || null;
}

export function clientSession(db, user) {
  const premium = !!user && expiry(db, user.id) > Date.now();
  return { loggedIn: !!user, premium, accountStorage: !!user, limits: premium ? limits.premium : limits.free,
    features: { full_screen: premium, server_render: premium, video_download: premium },
    accountKey: user?.id.replaceAll('-', '') || null };
}

function setCookie(res, key, seconds, local) {
  res.setHeader('Set-Cookie', `${sessionName}=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${local.startsWith('https:') ? '; Secure' : ''}`);
}

function startSession(db, res, userId, local) {
  const key = token();
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(key), userId, Date.now() + 30 * day);
  setCookie(res, key, 30 * day / 1000, local);
}

function redirect(res, to) {
  res.writeHead(303, { Location: to, 'Cache-Control': 'no-store' }).end();
}

function page(res, title, content, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' });
  const split = /Selamat datang|Buat akun|Pulihkan akun/.test(title);
  res.end(studioPage(escape(title), content, res.account, split));
}

function field(name, label, type = 'text', attrs = '') {
  return `<label>${label}<input type="${type}" name="${name}" required ${attrs}></label>`;
}
const username = field('name', 'Nama pengguna atau email', 'text', 'autocomplete="username" maxlength="254"');
const newPass = field('password', 'Kata sandi baru (minimal 12 karakter)', 'password', 'autocomplete="new-password" minlength="12" maxlength="128"');
const googleEnabled = () => process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET;
async function googleLogin(req,res,url,db,local) {
  const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,local+'/auth/google/callback');
  const qs = url.searchParams;
  const flags = '; HttpOnly; SameSite=Lax; Path=/auth/google'+(local.startsWith('https:')?'; Secure':'');
  if (url.pathname==='/auth/google') {
    const state=token(), binding=token();
    const {codeVerifier,codeChallenge}=await client.generateCodeVerifierAsync();
    db.prepare('DELETE FROM oauth_states WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO oauth_states VALUES(?,?,?,?)').run(digest(state+binding),codeVerifier,nextPage(qs.get('next')),Date.now()+600000);
    res.setHeader('Set-Cookie','mc_google='+binding+'; Max-Age=600'+flags);
    return redirect(res,client.generateAuthUrl({scope:['openid','email'],state,code_challenge:codeChallenge,code_challenge_method:'S256'}));
  }
  const binding=req.headers.cookie?.match(/(?:^|;\s*)mc_google=([\w-]{43})(?:;|$)/)?.[1];
  const state=qs.get('state');
  res.setHeader('Set-Cookie','mc_google=; Max-Age=0'+flags);
  const flow=binding && /^[\w-]{43}$/.test(state) && db.prepare('DELETE FROM oauth_states WHERE hash=? AND expires>? RETURNING *').get(digest(state+binding),Date.now());
  if (!flow || !qs.get('code')) return authPage(res,'/login','/account','Permintaan Google dibatalkan atau kedaluwarsa. Silakan coba lagi.',400);
  try {
    const {tokens}=await client.getToken({code:qs.get('code'),codeVerifier:flow.verifier});
    const ticket=await client.verifyIdToken({idToken:tokens.id_token,audience:process.env.GOOGLE_CLIENT_ID});
    const claims=ticket.getPayload();
    if(!claims?.sub || claims.email_verified!==true) throw Error('Invalid identity');
    // Never merge a local username with an OAuth identity based on an email address.
    const subject=digest(claims.sub);
    let owner=db.prepare('SELECT owner FROM oauth_google WHERE subject=?').get(subject)?.owner;
    if(!owner){
      owner=randomUUID();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(owner,'Google · '+owner.slice(0,12),token(),randomBytes(64).toString('hex'),digest(token()));
        db.prepare('INSERT INTO oauth_google VALUES(?,?)').run(subject,owner);
        db.exec('COMMIT');
      } catch(e) {db.exec('ROLLBACK');throw e;}
    }
    startSession(db,res,owner,local);
    redirect(res,flow.destination);
  } catch {
    authPage(res,'/login',flow.destination,'Google belum dapat memverifikasi akun. Coba lagi.',502);
  }
}

function authPage(res, route, next, error = '', status = 200) {
  const suffix = '?next=' + encodeURIComponent(next);
  const hidden = `<input type="hidden" name="next" value="${escape(next)}">`;
  const notice = error ? `<p role="alert">${escape(error)}</p>` : '';
  const register = route === '/register', recover = route === '/forgot-password';
  const title = register ? 'Buat akun' : recover ? 'Pulihkan akun' : 'Selamat datang kembali';
  const recovery = field('recovery', 'Kode pemulihan', 'password', 'autocomplete="off" maxlength="100"');
  const pass = register || recover ? newPass : field('password', 'Kata sandi', 'password', 'autocomplete="current-password" maxlength="128"');
  const intro = recover ? 'Gunakan kode yang kamu simpan saat mendaftar.' : register ? 'Simpan proyek dan pengaturan simulator di akunmu.' : 'Masuk untuk melanjutkan proyek yang kamu simpan.';
  const google = !recover && googleEnabled() ? '<a class="ms-google" href="/auth/google'+suffix+'">Lanjutkan dengan Google</a>' : '';
  page(res, title, '<p>' + intro + '</p>' + notice + google + `<form method="post" action="${route}">${hidden}${username}${recover ? recovery : ''}${pass}
    <button>${register ? 'Buat akun' : recover ? 'Ganti kata sandi' : 'Masuk'}</button></form>
    <p>${register || recover ? `<a href="/login${suffix}">Kembali ke halaman masuk</a>` :
    `<a href="/register${suffix}">Buat akun</a> · <a href="/forgot-password${suffix}">Lupa kata sandi?</a>`}</p>`, status);
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw Object.assign(new Error('Form too large'), {statusCode:413});
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString());
}
const hashPass = (password, salt) => derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
const address = req => process.env.MOCKCHAT_TRUST_PROXY === '1' ? req.headers['x-real-ip'] || req.socket.remoteAddress : req.socket.remoteAddress;
const attempts = new Map();
function allowedAttempt(address) {
  const now = Date.now();
  for (const [key, bucket] of attempts) if (bucket.until <= now) attempts.delete(key);
  const bucket = attempts.get(address) || { count: 0, until: now + 60000 };
  attempts.set(address, bucket);
  return ++bucket.count <= 18;
}
async function submitAuth(req, res, db, route, data, local) {
  const next = nextPage(data.get('next'));
  const name = (data.get('name') || '').trim();
  const password = data.get('password') || '';
  if (!allowedAttempt(address(req))) return authPage(res, route, next, 'Terlalu banyak percobaan. Coba lagi sebentar.', 429);
  const identifier = /^[\p{L}\p{N}_.-]{2,40}$/u.test(name) || (name.length<=254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(name));
  if (!identifier || password.length > 128 || !password.length)
    return authPage(res, route, next, 'Periksa nama pengguna atau email dan kata sandi.', 400);
  const user = db.prepare('SELECT * FROM users WHERE name=?').get(name);
  if (route === '/login') {
    const hash = await hashPass(password, user?.salt || 'mockchat-dummy-hash');
    if (!user || !db.prepare('SELECT 1 FROM users WHERE id=? AND password_hash=?').get(user.id,user.password_hash) || !timingSafeEqual(hash, Buffer.from(user.password_hash, 'hex'))) return authPage(res, route, next, 'Nama pengguna atau kata sandi salah.', 401);
    startSession(db, res, user.id, local);
    return redirect(res, next);
  }
  if (password.length < 12) return authPage(res, route, next, 'Gunakan setidaknya 12 karakter untuk kata sandi.', 400);
  const reset = route === '/forgot-password';
  if (reset && (!user || !timingSafeEqual(Buffer.from(user.recovery, 'hex'), Buffer.from(digest(data.get('recovery') || ''), 'hex'))))
    return authPage(res, route, next, 'Nama pengguna atau kode pemulihan salah.', 400);
  const id = reset ? user.id : randomUUID();
  const recovery = token(), salt = randomBytes(16).toString('hex');
  const hash = (await hashPass(password, salt)).toString('hex');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (reset) {
      const changed = db.prepare('UPDATE users SET salt=?,password_hash=?,recovery=? WHERE id=? AND recovery=?').run(salt, hash, digest(recovery), id, user.recovery);
      if (!changed.changes) throw new Error('Kode pemulihan telah digunakan.');
      db.prepare('DELETE FROM sessions WHERE owner=?').run(id);
    } else {
      const inserted = db.prepare('INSERT OR IGNORE INTO users VALUES(?,?,?,?,?)').run(id, name, salt, hash, digest(recovery));
      if (!inserted.changes) throw new Error('Nama pengguna sudah terdaftar.');
    }
    startSession(db, res, id, local);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    if (!error.code) return authPage(res, route, next, error.message, 409);
    throw error;
  }
  page(res, 'Simpan kode pemulihan', `<p>Gunakan kode ini jika kamu lupa kata sandi MOCKCHAT STUDIO. Simpan di tempat pribadi.</p>
    <p><code>${escape(recovery)}</code></p><a class="button" href="${next}">Lanjutkan</a>`);
}

const gatewayLabels = { local: 'Simulasi lokal', razorpay: 'Kartu melalui Razorpay', nowpayments: 'Kripto melalui NOWPayments' };
function orderPage(db, user, order, res, notice = '') {
  const local = order.mode === 'local';
  if (order.paid) return redirect(res, '/account');
  page(res, local ? 'Simulasi pembayaran' : 'Konfirmasi pembayaran', `<p>MOCKCHAT STUDIO Premium · US$29.99 · 1 tahun</p>
  ${notice ? '<p role="status">' + escape(notice) + '</p>' : ''}
  ${local ? '<p>Uji alur aktivasi dengan transaksi lokal tanpa biaya.</p>' :
    `<p><a class="button" target="_blank" rel="noreferrer" href="${escape(order.link)}">Bayar di ${escape(gatewayLabels[order.provider])}</a></p><p>Setelah selesai, kembali untuk memeriksa status.</p>`}
  <form method="post" action="/checkout/confirm"><input type="hidden" name="order" value="${order.id}">
  ${order.provider === 'nowpayments' ? field('paymentId','ID pembayaran dari NOWPayments') : ''}
  <button>${local ? 'Konfirmasi simulasi' : 'Periksa pembayaran'}</button></form>`);
}

export async function accountRoute(req, res, url, db, user, local) {
  const route = url.pathname.replace(/^\/(?:id|es|tr|ar|ru|fr|zh|pt|fa|hi|de|ja)\//,'/').replace(/\/$/, '');
  if (googleEnabled() && ['/auth/google','/auth/google/callback'].includes(url.pathname)) {
    if (req.method!=='GET') res.writeHead(405).end();
    else if (user) redirect(res,'/account');
    else if (!allowedAttempt(address(req))) res.writeHead(429).end();
    else await googleLogin(req,res,url,db,local);
    return true;
  }
  const auth = ['/register','/login','/forgot-password'].includes(route);
  if (!auth && !['/account','/logout','/checkout','/checkout/confirm','/api/auth/session'].includes(route)) return false;
  res.account = user;
  const post = req.method === 'POST';
  if (!post && !['GET','HEAD'].includes(req.method)) { res.writeHead(405).end(); return true; }
  if (post && req.headers.origin !== local) { res.writeHead(403).end('Invalid form origin'); return true; }
  if (post && !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) { res.writeHead(415).end(); return true; }
  if (auth) {
    if (post) await submitAuth(req, res, db, route, await body(req), local);
    else if (user && route !== '/forgot-password') redirect(res, nextPage(url.searchParams.get('next')));
    else authPage(res, route, nextPage(url.searchParams.get('next')));
  } else if (route === '/api/auth/session') {
    res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({session:clientSession(db,user)}));
  } else if (!user) {
    redirect(res, '/login?next=' + (route.startsWith('/checkout') ? '%2Fcheckout' : '%2Faccount'));
  } else if (route === '/logout') {
    if (post) {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(cookie(req)));
      setCookie(res, '', 0, local);
      redirect(res, '/');
    } else page(res, 'Keluar dari MOCKCHAT STUDIO?', '<form method="post"><button>Keluar</button></form>');
  } else if (route === '/account') {
    const until = expiry(db, user.id);
    const active = until > Date.now();
    const plan = active ? 'Premium' + (paymentMode()==='live' ? '' : ' (uji)') : 'Paket Gratis';
    const quota=active ? limits.premium : limits.free;
    const expiryDate=new Date(until).toISOString().slice(0,10);
    page(res, 'Akun MOCKCHAT STUDIO', `<div class="ms-profile">
      <div class="ms-identity"><b>${escape(Array.from(user.name)[0].toUpperCase())}</b><strong>${escape(user.name)}</strong>
        <form action="/logout" method="post"><button>Keluar</button></form></div>
      <div class="ms-plan"><h2>${plan}</h2>
        ${active ? '<p>Aktif sampai <time datetime="'+expiryDate+'">'+expiryDate+'</time></p>' : ''}
        <p>Kamu bisa menyimpan ${quota.records} proyek dan ${quota.library} berkas media per simulator.</p>
        <a href="/pricing">Detail Premium</a></div>
      <nav><a href="/">Buka simulator</a><a href="/#saved">Favorit di browser ini</a><a href="/#recent">Terakhir dibuka</a>
      ${isEditor(db,user)?'<a href="/studio-admin">Redaksi dan kotak masuk</a>':''}</nav></div>`);
  } else {
    try {
      if (post && route === '/checkout') {
        const data = await body(req);
        const id = await createOrder(db, user.id, data.get('provider'));
        redirect(res, '/checkout?order=' + id);
      } else if (url.searchParams.has('order') || route === '/checkout/confirm') {
        const data = post ? await body(req) : url.searchParams;
        const order = db.prepare('SELECT * FROM orders WHERE id=? AND owner=? AND mode=? AND link IS NOT NULL').get(data.get('order') || '', user.id, paymentMode());
        if (!order) page(res, 'Transaksi tidak ditemukan', '<a href="/checkout">Kembali ke pembayaran</a>',404);
        else if (post && await settle(db, order, data.get('paymentId'))) redirect(res, '/account');
        else orderPage(db, user, order, res, post ? 'Penyedia belum mengonfirmasi pembayaran penuh.' : '');
      } else {
        const options = gateways();
        page(res, 'Pilih pembayaran', `<p>Premium selama satu tahun dengan sekali bayar <strong>US$29.99</strong>. Tanpa perpanjangan otomatis.</p>
        ${expiry(db,user.id)>Date.now()?'<p>Pembelian berikutnya memperpanjang masa aktif selama satu tahun.</p>':''}
        ${options.length && paymentMode()!=='live'?'<p>Mode uji aktif. Tidak ada tagihan uang sungguhan.</p>':''}
        ${options.map(g=>`<form method="post"><input type="hidden" name="provider" value="${g}"><button>${gatewayLabels[g]}</button></form>`).join('') || '<p>Metode pembayaran belum dikonfigurasi.</p>'}`);
      }
    } catch (error) {
      if (error.statusCode) throw error;
      page(res,'Pembayaran belum dikonfirmasi','<p>Periksa kembali status transaksi atau konfigurasi penyedia pembayaran.</p><a href="/checkout">Kembali ke pembayaran</a>',503);
    }
  }
  return true;
}

export function personalize(html, pathname, user, session) {
  let result = html.replace(/window\.FD_SESSION\s*=\s*(\{[^;]*?\});/, (match, json) => {
    try { return 'window.FD_SESSION = ' + JSON.stringify({...JSON.parse(json), ...session}) + ';'; } catch { return match; }
  });
  if (user) {
    result = result.replace(/<a\b[^>]*href="(?:https?:\/\/[^/" ]+)?\/login"[^>]*>[\s\S]*?<\/a>/gi,
      () => '<a class="user-profile-detail" href="/account" title="Akun MOCKCHAT STUDIO"><i class="fa-regular fa-circle-user" aria-hidden="true"></i> ' + escape(user.name) + '</a>');
  }
  if (/\/pricing\/?$/.test(pathname)) {
    // Take both the main CTA and the sticky mobile CTA through the local checkout.
    result = result.replace(/<button([^>]*class="pricing-get-started"[^>]*)>([\s\S]*?)<\/button>/gi,
      (_, attrs, label) => `<a${attrs.replace(/\s+type="button"/,'')} href="/checkout" onclick="event.stopImmediatePropagation()" style="display:flex;align-items:center;justify-content:center;text-decoration:none">${label}</a>`);
  }
  return result;
}
