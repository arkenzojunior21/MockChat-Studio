import { gateways } from './billing.mjs';
import { readFile } from 'node:fs/promises';

const files = new Map();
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
const logo = '<span class="ms-mark" aria-hidden="true"><b></b></span><span>MOCKCHAT <strong>STUDIO</strong></span>';

export function navigation(user,path='/') {
  const lang=localized(path);
  const suffix=path.replace(/^\/(?:id|de|es|tr|pt|ar|fr|fa|hi|ru|ja|zh)(?=\/|$)/,'');
  const localSuffix=/^\/(?:fake-|pricing|imei-|user-face|password-)/.test(suffix)?suffix:'';
  const options=Object.entries(langs).map(([code,label])=>'<a hreflang="'+code+'" href="'+(code==='en'?'':'/'+code)+(localSuffix|| (code==='en'?'/':''))+'">'+label+'</a>').join('');
  return `<div class="ms-head"><div class="ms-wrap">
    <a class="ms-logo" href="${home(lang)}">${logo}</a>
    <nav aria-label="Menu utama"><a href="${home(lang)}#catalog">Simulator</a><a href="/blog/">Blog</a><a href="/pricing">Premium</a></nav>
    <div class="ms-actions"><details><summary aria-label="Bahasa">${lang.toUpperCase()} <span></span></summary><div>${options}</div></details>
    <a class="ms-primary" href="${user?'/account':'/login'}">${user?'Akun saya':'Masuk'}</a></div>
  </div></div>`;
}
const footer = '<div class="ms-bottom"><div class="ms-wrap"><a class="ms-logo" href="/">'+logo+'</a><a href="/about">Tentang</a><a href="/contact">Bantuan</a><a href="/privacy">Privasi</a><a href="/disclaimer">Aturan penggunaan</a><a href="/refund-policy">Pengembalian dana</a></div></div>';
const scene = `<div class="ms-scene" aria-hidden="true"><div class="ms-paper"><div class="ms-poster"><b>Sabtu<br>di Kota.</b><i></i></div><span>STUDIO KOTA &nbsp; / &nbsp; 16.00</span></div><div class="ms-thread">
<div class="ms-thread-head"><span>R</span><b>Raka</b><small>16.02</small></div>
<div class="ms-in">Posternya sudah siap?</div><div class="ms-out">Sudah. Ini versi finalnya.</div><div class="ms-in">Pas! Sampai Sabtu.</div></div></div>`;

export function studioPage(title,content,user,split=false,path='/') {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.includes('MOCKCHAT STUDIO')?title:title+' · MOCKCHAT STUDIO'}</title><link rel="icon" href="/mockchat-icon.svg">${theme}</head><body class="ms-page">${navigation(user,path)}<main class="ms-wrap ms-content ${split?'ms-split':''}"><section class="ms-form"><h1>${title}</h1>${content}</section>${split?scene:''}</main>${footer}</body></html>`;
}

const groups={chat:'Chat',lists:'Status & daftar',social:'Media sosial',calls:'Panggilan',data:'Data uji'};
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
      cards.set(slug,`<a class="ms-tool" data-group="${category}" href="${new URL(href,'https://fakedetail.com').pathname}"><span class="ms-app">${icon}</span><span><strong>${cleanText(label)}</strong><small>${cleanText(desc)}</small></span></a>`);
    }
  }
  const tabs=Object.entries({all:'Semua',...groups}).map(([key,label])=>`<button type="button" aria-pressed="${key==='all'}" data-filter="${key}">${label}</button>`).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MOCKCHAT STUDIO</title><link rel="icon" href="/mockchat-icon.svg"><link rel="stylesheet" href="/assets/css/all.min.css?17122623">${theme}</head>
  <body class="ms-page">${navigation(user,path)}<main class="ms-wrap"><section class="ms-hero"><div><h1>Bikin cerita<br>lewat <em>layar.</em></h1><p>Susun percakapan, unggahan, atau panggilan. Lihat pratinjau dan unduh hasilnya sebagai gambar atau video.</p>
  <a class="ms-primary" href="${lang==='en'?'':'/'+lang}/fake-whatsapp-chat-generator">Buat chat</a></div>${scene}</section>
  <section id="catalog"><div class="ms-bar"><h2>Pilih simulator</h2><label class="ms-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="tool-query" aria-label="Cari simulator" placeholder="Cari aplikasi atau jenis layar"></label></div>
  <div class="ms-filters">${tabs}</div><p id="tool-status" role="status" hidden></p><div class="ms-grid" lang="${lang}">${[...cards.values()].join('')}</div>
  <button id="more-tools" hidden>Tampilkan lebih banyak</button></section></main>${footer}</body></html>`;
}

export function design(html,path,user){
  if(/^\/(?:id|de|es|tr|pt|ar|fr|fa|hi|ru|ja|zh)?$/.test(path)) return directory(html,path,user);
  if(/\/pricing$/.test(path)) return studioPage('Premium',`<p>Satu kali bayar untuk satu tahun. Tanpa perpanjangan otomatis.</p>
    <div class="ms-price">US$29.99 <small>/ tahun</small></div>
    <ul><li>Rekam dan unduh video tanpa watermark</li><li>Ekspor gambar resolusi tinggi</li><li>Simpan hingga 100 proyek dan 200 berkas media per simulator</li></ul>
    ${gateways().length ? '<a class="ms-primary pricing-get-started" href="/checkout">Pilih Premium</a>' : '<p>Pendaftaran Premium belum dibuka. Simulator gratis tetap tersedia.</p><a href="/#catalog">Lihat simulator</a>'}<p><a href="/contact">Pertanyaan tentang paket?</a></p>`,user,true,path);
  return html.replace(/<title>[^<]*<\/title>/gi,cleanText).replace(/<\/head>/i,theme+'</head>')
    .replace(/<body\b[^>]*>/i,m=>m+navigation(user,path))
    .replace(/<\/body>/i,footer+'</body>')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<[^>]*>|[^<]+/gi, part =>
      /^<script/i.test(part)&&/googletagmanager\.com|cloudflareinsights\.com|challenges\.cloudflare\.com/i.test(part)&&part.length<2500?'':part);
}
