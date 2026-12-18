import { studioPage } from './design.mjs';
import { readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initialized = new WeakSet();
function init(db) {
  if (initialized.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS editors(owner TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS articles(slug TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,published INTEGER DEFAULT 0,edited INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,article TEXT NOT NULL,author TEXT NOT NULL,body TEXT NOT NULL,approved INTEGER DEFAULT 0);`);
  initialized.add(db);
}
export function grantEditor(db, username) {
  init(db);
  const user=db.prepare('SELECT id FROM users WHERE name=?').get(username);
  if (!user) throw new Error('Daftarkan akun MOCKCHAT STUDIO terlebih dahulu.');
  db.prepare('INSERT OR IGNORE INTO editors VALUES(?)').run(user.id);
}
export function isEditor(db, user) {
  init(db);
  return !!user && !!db.prepare('SELECT owner FROM editors WHERE owner=?').get(user.id);
}
function page(res,title,body,status=200) {
  res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; style-src 'self'; font-src 'self'; script-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}).end(
    studioPage(esc(title),body,res.account));
}
const articleUrl=slug=>'/blog/studio/'+slug;
const redirect=(res,url)=>res.writeHead(303,{Location:url,'Cache-Control':'no-store'}).end();
async function fields(req) {
  if (!(req.headers['content-type'] || '').startsWith('application/x-www-form-urlencoded')) return null;
  const chunks=[]; let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>192*1024)return null;chunks.push(chunk);}
  return new URLSearchParams(Buffer.concat(chunks).toString());
}
export function publishedArticles(db) {
  init(db);
  return db.prepare('SELECT slug,title,body,edited FROM articles WHERE published=1 ORDER BY edited DESC').all().map(a=>({
    path:articleUrl(a.slug),title:esc(a.title),summary:esc(a.body.slice(0,200)),keywords:a.body.toLowerCase(),image:'',
    date:new Date(a.edited).toISOString().slice(0,10),published:new Date(a.edited).toISOString(),comments:''
  }));
}

async function inbox() {
  const dir=process.env.MOCKCHAT_SUPPORT_DIR || path.join(process.env.LOCALAPPDATA||os.homedir(),'MOCKCHAT STUDIO','support');
  let files;
  try {files=await readdir(dir);} catch(error){if(error.code==='ENOENT')return '';throw error;}
  const rows=await Promise.all(files.filter(f=>/^[\da-f-]{36}\.json$/i.test(f)).map(async f=>JSON.parse(await readFile(path.join(dir,f),'utf8'))));
  return rows.sort((a,b)=>b.created.localeCompare(a.created)).map(m=>`<article><strong>${esc(m.subject)}</strong><p>${esc(m.email)} · ${esc(m.created)}</p><blockquote>${esc(m.text)}</blockquote></article>`).join('');
}

export async function editorialRoute(req,res,url,db,user) {
  res.account=user;
  const route=url.pathname.replace(/\/$/,'');
  const admin=route==='/studio-admin' || route.startsWith('/studio-admin/');
  const article=route.match(/^\/blog\/studio\/([a-z0-9]+(?:-[a-z0-9]+)*)(\/comments)?$/);
  if (!admin && !article && route!=='/blog/wp-admin') return false;
  init(db);
  if (route==='/blog/wp-admin'){redirect(res,'/studio-admin');return true;}
  const post=req.method==='POST';
  if (!post && !['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return true;}
  if (post && req.headers.origin!==url.origin){res.writeHead(403).end();return true;}
  if (admin && !isEditor(db,user)) {
    if (!user) redirect(res,'/login?next=%2Fstudio-admin');
    else page(res,'Akses editor diperlukan','<p>Akun ini belum memiliki peran editor.</p>',403);
    return true;
  }
  const form=post?await fields(req):null;
  if(post&&!form){res.writeHead(400).end();return true;}
  if(article){
    const story=db.prepare('SELECT * FROM articles WHERE slug=? AND published=1').get(article[1]);
    if(!story){page(res,'Artikel tidak ditemukan','',404);return true;}
    if(post && article[2]){
      const text=form.get('body')?.trim();
      if(!user){redirect(res,'/login');return true;}
      if(!text || text.length>4000){page(res,'Komentar tidak valid','',400);return true;}
      db.prepare('INSERT INTO comments(article,author,body) VALUES(?,?,?)').run(story.slug,user.name,text);
      redirect(res,articleUrl(story.slug)+'?submitted=1');
    } else if(!post && !article[2]){
      const comments=db.prepare('SELECT author,body FROM comments WHERE article=? AND approved=1 ORDER BY id').all(story.slug);
      page(res,story.title,story.body.split(/\n\s*\n/).map(p=>'<p>'+esc(p).replaceAll('\n','<br>')+'</p>').join('')+
        '<h2>Komentar</h2>'+comments.map(c=>'<article><b>'+esc(c.author)+'</b><blockquote>'+esc(c.body)+'</blockquote></article>').join('')+
        (url.searchParams.has('submitted')?'<p>Komentar menunggu moderasi.</p>':'')+
        (user?`<form action="${articleUrl(story.slug)}/comments" method="post"><label>Komentar<textarea name="body" maxlength="4000" required></textarea></label><button>Kirim komentar</button></form>`:'<a href="/login">Masuk untuk berkomentar</a>'));
    } else res.writeHead(405).end();
  } else if(route==='/studio-admin/edit'){
    const slug=(post?form:url.searchParams).get('slug')||'';
    if(post){
      const title=form.get('title')?.trim(),body=form.get('body')?.trim();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>120||!title||title.length>200||!body||body.length>50000){page(res,'Artikel tidak valid','Periksa alamat, judul dan isi artikel.',400);return true;}
      const old=db.prepare('SELECT edited FROM articles WHERE slug=?').get(slug);
      if ((old?.edited||0)!==Number(form.get('version'))){page(res,'Artikel telah berubah','<a href="/studio-admin">Buka versi terbaru</a>',409);return true;}
      db.prepare('INSERT INTO articles VALUES(?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,body=excluded.body,published=excluded.published,edited=excluded.edited')
        .run(slug,title,body,form.has('publish')?1:0,Date.now());
      redirect(res,'/studio-admin');
    } else {
      const a=db.prepare('SELECT * FROM articles WHERE slug=?').get(slug);
      page(res,a?'Sunting artikel':'Tulis artikel',`<form method="post"><label>Alamat artikel<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" value="${esc(slug)}" ${a?'readonly':''}></label>
      <input name="version" type="hidden" value="${a?.edited||0}"><label>Judul<input name="title" maxlength="200" value="${esc(a?.title)}" required></label>
      <label>Isi artikel<textarea name="body" maxlength="50000" required>${esc(a?.body)}</textarea></label>
      <label><input type="checkbox" name="publish" ${a?.published?'checked':''}> Terbitkan</label><button>Simpan</button></form>`);
    }
  } else if(route==='/studio-admin/moderate' && post){
    const id=Number(form.get('id'));
    if(Number.isSafeInteger(id)){
      if(form.get('action')==='approve')db.prepare('UPDATE comments SET approved=1 WHERE id=?').run(id);
      else if(form.get('action')==='reject')db.prepare('DELETE FROM comments WHERE id=? AND approved=0').run(id);
    }
    redirect(res,'/studio-admin');
  } else if(route==='/studio-admin'&&!post){
    const rows=db.prepare('SELECT slug,title,published FROM articles ORDER BY edited DESC').all();
    const pending=db.prepare('SELECT * FROM comments WHERE approved=0 ORDER BY id').all();
    const stories=rows.map(r=>`<p><a href="/studio-admin/edit?slug=${r.slug}">${esc(r.title)}</a> · ${r.published?'Terbit':'Draf'}</p>`).join('');
    const moderation=pending.map(c=>`<article><b>${esc(c.author)}</b><blockquote>${esc(c.body)}</blockquote>
      <form action="/studio-admin/moderate" method="post"><input type="hidden" name="id" value="${c.id}">
      <button name="action" value="approve">Terbitkan</button><button name="action" value="reject">Tolak</button></form></article>`).join('');
    page(res,'Redaksi MOCKCHAT STUDIO',`<a class="ms-primary" href="/studio-admin/edit">Tulis artikel</a>
      <details open><summary>Artikel studio (${rows.length})</summary>${stories||'<p>Belum ada artikel.</p>'}</details>
      <details ${pending.length?'open':''}><summary>Moderasi komentar (${pending.length})</summary>${moderation||'<p>Tidak ada komentar yang menunggu.</p>'}</details>
      <details><summary>Kotak masuk dukungan</summary>${await inbox()||'<p>Belum ada pesan.</p>'}</details>`);
  } else page(res,'Halaman tidak ditemukan','',404);
  return true;
}
