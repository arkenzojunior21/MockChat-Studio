import { searchBlog } from './blog.mjs';
import { coast } from './coast.mjs';
import { gateways } from './billing.mjs';
import { readFile } from 'node:fs/promises';

const files = new Map([['/coast.svg',{mime:'image/svg+xml',bytes:Buffer.from(coast())}]]);
for (const [url, filename, mime] of [
  ['/studio.css','studio.css','text/css'],
  ['/studio-ui.js','studio-ui.js','text/javascript'],
  ['/dm-sans.woff2','node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2','font/woff2']
]) files.set(url,{mime,bytes:await readFile(new URL(filename,import.meta.url))});

export function serveDesign(path,res) {
  const file=files.get(path);
  if(!file) return false;
  res.writeHead(200,{'Content-Type':file.mime,'Cache-Control':'no-cache'}).end(file.bytes);
  return true;
}

const langs = {en:'English',id:'Indonesia',es:'Español',de:'Deutsch',fr:'Français',pt:'Português',tr:'Türkçe',ar:'العربية',fa:'فارسی',hi:'हिन्दी',ru:'Русский',ja:'日本語',zh:'中文'};
const localized = path => langs[path.split('/')[1]] ? path.split('/')[1] : 'en';
const home = code => code==='en'?'/':'/'+code;
const theme = '<link rel="stylesheet" href="/studio.css"><script src="/studio-ui.js" defer></script>';

const names = 'search menu x globe chevron-down compass bookmark history messages-square panels-top-left camera phone database book-open life-buoy arrow-up-right arrow-right layout-grid list layers smartphone'.split(' ');
const icons = new Map(await Promise.all(names.map(async name=>{
  const data=await readFile(new URL('./node_modules/lucide-static/icons/'+name+'.svg',import.meta.url),'utf8');
  return [name,data.slice(data.indexOf('<svg')).replace('<svg','<svg aria-hidden="true"')];
})));
const ico=name=>icons.get(name);
const logo='<img width="34" height="34" alt="" src="/mockchat-icon.svg"><span>MOCKCHAT <strong>STUDIO</strong></span>';
const groups={chat:['messages-square','Chat'],lists:['panels-top-left','Status & daftar'],social:['camera','Media sosial'],calls:['phone','Panggilan'],data:['database','Data uji']};
const library={all:['compass','Jelajahi'],saved:['bookmark','Favorit'],recent:['history','Terakhir dibuka']};
function rail(lang){
  const links=items=>Object.entries(items).map(([key,[icon,label]])=>`<a data-filter="${key}" href="${home(lang)}#${key}" aria-pressed="${key==='all'}">${ico(icon)}${label}</a>`).join('');
  return `<nav class="ms-rail" aria-label="Pustaka simulator">${links(library)}<h2>Kategori</h2>${links(groups)}
    <hr><a href="/blog/">${ico('book-open')}Blog</a><a href="/contact">${ico('life-buoy')}Bantuan</a></nav>`;
}
export function navigation(user,path='/',catalog=false){
  const lang=localized(path);
  const suffix=path.replace(/^\/(?:id|de|es|tr|pt|ar|fr|fa|hi|ru|ja|zh)(?=\/|$)/,'');
  const localSuffix=/^\/(?:fake-|pricing|imei-|user-face|password-)/.test(suffix)?suffix:'';
  const options=Object.entries(langs).map(([code,label])=>'<a hreflang="'+code+'" href="'+(code==='en'?'':'/'+code)+(localSuffix|| (code==='en'?'/':''))+'">'+label+'</a>').join('');
  return `<div class="ms-head" data-home="${home(lang)}">
    <button type="button" class="ms-menu" aria-label="Menu">${ico('menu')}</button>
    <a class="ms-logo" href="${home(lang)}">${logo}</a>
    ${catalog?'':'<a class="ms-index" href="'+home(lang)+'">'+ico('compass')+'Simulator</a>'}
    <label class="ms-search" for="tool-query">${ico('search')}<input type="search" id="tool-query" aria-label="Cari simulator" placeholder="Cari simulator atau aplikasi…" autocomplete="off"><kbd>Ctrl K</kbd></label>
    <div class="ms-actions"><a href="/pricing" class="ms-plus">${ico('layers')}Premium</a>
    <details><summary aria-label="Bahasa simulator">${ico('globe')}${lang.toUpperCase()}${ico('chevron-down')}</summary><div>${options}</div></details>
    <a class="ms-primary" href="${user?'/account':'/login'}">${user?'Akun saya':'Masuk'}</a></div>
  </div>
  <dialog class="ms-drawer"><button type="button" aria-label="Tutup menu">${ico('x')}</button>${rail(lang)}<a href="/pricing">Premium</a></dialog>
  <dialog class="ms-picker"><div><b>Cari simulator</b><button type="button" aria-label="Tutup pencarian">${ico('x')}</button></div>
    <input type="search" placeholder="Ketik nama aplikasi" aria-label="Pencarian cepat"><section></section></dialog>`;
}
const footer=`<div class="ms-bottom"><a class="ms-logo" href="/">${logo}</a>
  <a href="/about">Tentang</a><a href="/blog/">Blog</a><a href="/contact">Bantuan</a><a href="/privacy">Privasi</a><a href="/disclaimer">Aturan penggunaan</a><a href="/refund-policy">Pengembalian dana</a></div>`;
const examples=[
  ['WhatsApp Chat','fake-whatsapp-chat-generator','Udah sampai mana?','Di depan pantai. Biru banget!','Tunggu, aku nyusul.'],
  ['Instagram DM','fake-instagram-chat-generator','Lokasi fotonya di mana?','Di ujung dermaga.','Besok ke sana lagi, yuk!'],
  ['iMessage','fake-iphone-text-messenger-generator','Jadi naik kapal sore ini?','Iya, berangkat jam lima.','Aku bawain kamera.']
];
const conversation=(row,i)=>`<div class="ms-talk" aria-hidden="true" ${i?'hidden':''}><span>${row[2]} <small>16.20</small></span><span>${row[3]} <small>16.21</small></span><span>${row[4]} <small>16.22</small></span></div>`;
const scene=`<div class="ms-art">${conversation(examples[0],0)}</div>`;
function hero(lang){
  return `<section class="ms-hero" aria-label="Contoh percakapan"><div class="ms-copy"><h1>Buat percakapan<br>versimu.</h1>
    <div aria-live="polite">${examples.map(([label,slug],i)=>`<a ${i?'hidden':''} href="${lang==='en'?'':'/'+lang}/${slug}">Buka ${label} ${ico('arrow-right')}</a>`).join('')}</div></div>
    ${examples.map(conversation).join('')}
    <div class="ms-slides">${examples.map(([label],i)=>`<button type="button" aria-label="${label}" aria-pressed="${!i}"></button>`).join('')}</div></section>`;
}
function doc(title,body,extra=''){
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.includes('MOCKCHAT STUDIO')?title:title+' · MOCKCHAT STUDIO'}</title><link rel="icon" href="/mockchat-icon.svg">${extra}${theme}</head><body class="ms-page">${body}${footer}</body></html>`;
}
export function studioPage(title,content,user,split=false,path='/'){
  const type=title==='Premium'?'pricing':split?'auth':/Redaksi|artikel/.test(title)?'admin':content.includes('<textarea')?'story':'account';
  return doc(title,navigation(user,path)+`<main class="ms-content ms-${type}"><section class="ms-form"><h1>${title}</h1>${content}</section>${split?scene:''}</main>`);
}
const emoji = /\p{Regional_Indicator}{2}|(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*|[0-9#*]\uFE0F?\u20E3/gu;
export function cleanText(value){return value.replace(emoji,'');}

function directory(html,path,user) {
  const lang=localized(path);
  const cards=new Map();
  for(const section of html.matchAll(/<section [^>]*id="tools-(\w+)"[^>]*>([\s\S]*?)<\/section>/g)){
    const category=section[1];
    for(const card of section[2].matchAll(/<a class="fdh-card" href="([^"]+)"[^>]*data-tool="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)){
      const [,href,slug,inner]=card;
      const label=inner.match(/<h3[^>]*>(.*?)<\/h3>/)?.[1];
      const desc=inner.match(/class="fdh-card-desc">([\s\S]*?)<\/span>/)?.[1]||'';
      const icon=inner.match(/<span class="fdh-ico [^>]+>(.*?)<\/span>/)?.[1]||'';
      if (!label || cards.has(slug)) continue;
      cards.set(slug,`<div class="ms-entry"><a class="ms-tool" data-group="${category}" href="${new URL(href,'https://fakedetail.com').pathname}"><span class="ms-app">${icon.includes("fa-brands")?icon:ico(groups[category]?.[0]||"smartphone")}</span><span><strong>${cleanText(label)}</strong><small>${cleanText(desc)}</small></span></a><button type="button" class="ms-pin" aria-label="Favorit" aria-pressed="false">${ico("bookmark")}</button></div>`);
    }
  }
  return doc('MOCKCHAT STUDIO',navigation(user,path,true)+`<div class="ms-desk">${rail(lang)}<main>
    ${hero(lang)}<section id="catalog"><div class="ms-bar"><h2>Semua simulator</h2><span id="tool-status" role="status">${cards.size}</span>
    <select aria-label="Urutkan simulator"><option value="default">Rekomendasi</option><option value="az">Nama A–Z</option><option value="za">Nama Z–A</option></select>
    <div class="ms-layout"><button aria-label="Kisi" aria-pressed="true">${ico('layout-grid')}</button><button aria-label="Daftar" aria-pressed="false">${ico('list')}</button></div></div>
    <div class="ms-grid" lang="${lang}">${[...cards.values()].join('')}</div><p class="ms-empty" hidden></p>
    <button id="more-tools" hidden>Tampilkan lebih banyak ${ico('chevron-down')}</button></section></main></div>`,'<link rel="stylesheet" href="/assets/css/all.min.css?17122623">');
}

export function design(html,path,user){
  if(/^\/(?:id|de|es|tr|pt|ar|fr|fa|hi|ru|ja|zh)?$/.test(path)) return directory(html,path,user);
  if(/\/contact$/.test(path)) return studioPage('Hubungi kami',`<p>Jelaskan kendala yang kamu temui dan nama simulator yang sedang dipakai. Pesan masuk ke kotak bantuan studio.</p>
    <form method="post" class="contact-form"><label>Nama<input required name="username" autocomplete="name" maxlength="200"></label><label>Email<input required type="email" name="usermail" autocomplete="email" maxlength="254"></label>
    <label>Subjek<input required name="usersubject" maxlength="500"></label><label>Pesan<textarea required name="usermsg" maxlength="8192"></textarea></label><button>Kirim pesan</button></form>`,user,false,path);
  if(/\/pricing$/.test(path)) return studioPage('Premium',`<p>Satu kali bayar untuk satu tahun. Tanpa perpanjangan otomatis.</p>
    <div class="ms-price">US$29.99 <small>/ tahun</small></div>
    <ul><li>Rekam dan unduh video tanpa watermark</li><li>Ekspor gambar resolusi tinggi</li><li>Simpan hingga 100 proyek dan 200 berkas media per simulator</li></ul>
    ${gateways().length ? '<a class="ms-primary pricing-get-started" href="/checkout">Pilih Premium</a>' : '<p>Pendaftaran Premium belum dibuka. Simulator gratis tetap tersedia.</p><a href="/#catalog">Lihat simulator</a>'}<p><a href="/contact">Pertanyaan tentang paket?</a></p>`,user,true,path);
  const kind=path.startsWith('/blog/')?'blog':/\/(about|privacy|disclaimer|changelogs|refund-policy|write-for-us)$/.test(path)?'info':html.includes('fd-tool-nav-head')?'editor':'data';
  return html.replace(/<title>[^<]*<\/title>/gi,cleanText).replace(/<\/head>/i,theme+'</head>')
    .replace(/<body\b[^>]*>/i,m=>m.slice(0,-1)+' data-studio="'+kind+'">'+navigation(user,path))
    .replace(/<\/body>/i,footer+'</body>')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]*>|[^<]+/gi, part =>
      /^<script/i.test(part)&&/googletagmanager\.com|cloudflareinsights\.com|challenges\.cloudflare\.com/i.test(part)&&part.length<2500?'':part);
}

export function blogIndex(user,articles,query,page,hasImage=()=>true){
  const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const matches=searchBlog(articles,query);
  const link=(i,label)=>`<a href="/blog/?s=${encodeURIComponent(query)}&amp;paged=${i}">${label}</a>`;
  const start=(page-1)*9;
  const rows=matches.slice(start,start+9).map(a=>{
    const image=a.image.startsWith('https://fakedetail.com/')?new URL(a.image).pathname:'';
    const cover=image&&hasImage(image) ? `<img src="${escape(image)}" loading="lazy" alt="">` :
      `<span class="ms-cover" aria-hidden="true">${ico(/chat|whatsapp/.test(a.path)?'messages-square':/privacy|anonymous/.test(a.path)?'globe':'layers')}</span>`;
    return `<a class="ms-story-link" href="${escape(a.path)}">${cover}<small>${escape(a.date)}</small><h2>${a.title.replaceAll('<','&lt;')}</h2><p>${a.summary.replaceAll('<','&lt;')}</p></a>`;
  }).join('');
  return doc('Blog',navigation(user)+`<main class="ms-journal">
    <div><h1>Blog</h1><form action="/blog/"><input type="search" name="s" value="${escape(query)}" placeholder="Cari artikel" aria-label="Cari artikel"><button aria-label="Cari">${ico('search')}</button></form></div>
    <section>${rows||'<p>Artikel tidak ditemukan. <a href="/blog/">Lihat semua artikel</a></p>'}</section>
    <nav>${page>1?link(page-1,'Sebelumnya'):''}${start+9<matches.length?link(page+1,'Selanjutnya'):''}</nav></main>`);
}
