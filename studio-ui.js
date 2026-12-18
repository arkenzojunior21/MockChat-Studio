(() => {
const one=(q,root=document)=>root.querySelector(q);
const all=(q,root=document)=>Array.from(root.querySelectorAll(q));
const head=one('.ms-head');
if(!head)return;
const home=head.dataset.home;
const drawer=one('.ms-drawer');
const picker=one('.ms-picker');
const query=one('input',picker);
const search=one('#tool-query');
const desk=one('.ms-desk');
const key=path=>path.replace(/^\/[a-z]{2}\//,'/');
const prefs=new Map();
function get(k,def){
  try{return JSON.parse(localStorage.getItem('studio:'+k))??def}catch{return prefs.get(k)??def}
}
function set(k,v){
  prefs.set(k,v);
  try{localStorage.setItem('studio:'+k,JSON.stringify(v))}catch{}
}
function remember(path){
  set('recent',[key(path),...get('recent',[]).filter(x=>x!==key(path))].slice(0,32));
}
if(['data','editor'].includes(document.body.dataset.studio))remember(location.pathname);
one('.ms-menu').onclick=()=>drawer.showModal();
for(const dialog of [picker,drawer]){
  one('button',dialog).onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target===dialog||e.target.closest('a'))dialog.close();
  });
}
const matches=(card,words)=>{
  const text=(card.textContent+' '+card.pathname.replaceAll('-',' ')).toLowerCase();
  return words.trim().toLowerCase().split(/\s+/).every(w=>text.includes(w));
};
let choices;
const output=one('section',picker);
function suggest(){
  if (!choices) return;
  output.replaceChildren(...choices.filter(c=>matches(c,query.value)).slice(0,9).map(c=>{
    const link=document.createElement('a');
    link.href=c.pathname;
    link.textContent=one('strong',c).textContent;
    return link;
  }));
  if(!output.children.length)output.textContent='Tidak ada hasil. Coba nama aplikasi lain.';
}
async function quick(){
  if(!picker.open)picker.showModal();
  query.value=search.value;
  query.focus();
  if(!choices){
    output.textContent='Memuat simulator…';
    try{
      const response=await fetch(home);
      if(!response.ok)throw Error();
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      choices=all('.ms-tool',doc);
    }catch{output.textContent='Pencarian gagal dimuat. Buka kembali untuk mencoba lagi.';return}
  }
  suggest();
}
query.oninput=suggest;
picker.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();picker.close();return}
  const links=all('a',output);
  const i=links.indexOf(document.activeElement);
  if(e.key==='Enter'&&i===-1&&links.length)links[0].click();
  if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();
    (links[i+(e.key==='ArrowDown'?1:-1)]||query).focus();
  }
};
if(!desk){
  search.readOnly=true;
  search.onclick=quick;
  search.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')quick()};
}
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
    e.preventDefault();
    drawer.close();
    if(desk){search.focus();search.select()}else quick();
  }
});
if(desk){
  const grid=one('.ms-grid');
  const cards=all('.ms-tool',grid);
  const controls=all('[data-filter]');
  const more=one('#more-tools');
  const empty=one('.ms-empty');
  const order=one('.ms-bar select');
  const layouts=all('.ms-layout button');
  const slides=all('.ms-slides button');
  slides.forEach((button,i)=>button.onclick=()=>{
    slides.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    for(const selector of ['.ms-copy a','.ms-talk'])all(selector,desk).forEach((el,j)=>el.hidden=j!==i);
  });
  function layout(n){
    grid.classList.toggle('ms-list',n===1);
    layouts.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===n)));
  }
  layout(get('layout',0));
  layouts.forEach((b,i)=>b.onclick=()=>{layout(i);set('layout',i)});
  let group='all',count=18;
  function update(){
    const fav=get('favorites',[]),recent=get('recent',[]);
    const word=search.value.trim();
    const selected=controls.find(c=>c.dataset.filter===group);
    one('.ms-hero').hidden=!!word||group!=='all';
    one('.ms-bar h2').textContent=group!=='all'?selected.textContent.trim():word?'Hasil pencarian':'Semua simulator';
    controls.forEach(c=>c.setAttribute('aria-pressed',String(c.dataset.filter===group)));
    const visible=cards.filter(card=>{
      const id=key(card.pathname);
      const saved=fav.includes(id);
      card.parentElement.hidden=true;
      card.nextElementSibling.setAttribute('aria-pressed',String(saved));
      return (group==='all'||card.dataset.group===group||group==='saved'&&saved||group==='recent'&&recent.includes(id))&&matches(card,word);
    });
    if(order.value!=='default')visible.sort((a,b)=>a.textContent.localeCompare(b.textContent)*(order.value==='az'?1:-1));
    else if(group==='recent')visible.sort((a,b)=>recent.indexOf(key(a.pathname))-recent.indexOf(key(b.pathname)));
    visible.slice(0,count).forEach((c,i)=>{c.parentElement.style.order=i;c.parentElement.hidden=false});
    more.hidden=visible.length<=count;
    one('#tool-status').textContent=visible.length;
    empty.hidden=visible.length!==0;
    empty.textContent=word?'Tidak ada hasil. Coba nama aplikasi lain.':group==='saved'?'Klik ikon penanda pada simulator untuk menyimpannya di browser ini.':'Simulator yang kamu buka di browser ini akan muncul di sini.';
  }
  for(const card of cards){
    const pin=card.nextElementSibling;
    pin.setAttribute('aria-label','Favorit '+one('strong',card).textContent);
    pin.onclick=()=>{
      const fav=get('favorites',[]),id=key(card.pathname);
      set('favorites',fav.includes(id)?fav.filter(v=>v!==id):[...fav,id]);
      update();
    };
  }
  function select(){
    group=controls.find(c=>c.hash===location.hash)?.dataset.filter||'all';
    count=18;search.value='';update();
  }
  for(const c of controls)c.onclick=()=>{
    if(location.hash===c.hash)select();
    window.scrollTo({top:0});
  };
  window.addEventListener('hashchange',select);
  window.addEventListener('pageshow',update);
  window.addEventListener('storage',update);
  more.onclick=()=>{count+=18;update()};
  order.onchange=update;
  search.oninput=()=>{count=18;update();window.scrollTo({top:0})};
  search.onkeydown=e=>{if(e.key==='Enter')all('.ms-entry:not([hidden])',grid).sort((a,b)=>a.style.order-b.style.order)[0]?.firstElementChild.click()};
  select();
}
for(const img of all('.ms-story-link img')){
  const fallback=()=>{if(img.getAttribute('src')!=='/coast.svg')img.src='/coast.svg'};
  img.onerror=fallback;
  if(img.complete&&!img.naturalWidth)fallback();
}
const nav=one('.fd-tool-nav');
if(nav){
  const title=one('.fd-tool-nav-head',nav);
  const panel=one('.fd-tool-nav-body',nav);
  if(title&&panel){
    const toolbar=document.createElement('div');
    toolbar.className='ms-toolbar';
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.textContent='Ganti simulator';
    toggle.setAttribute('aria-expanded','false');
    toggle.onclick=()=>{
      const opened=nav.classList.toggle('ms-expanded');
      toggle.setAttribute('aria-expanded',String(opened));
      toggle.textContent=opened?'Tutup pilihan':'Ganti simulator';
      if(opened)window.dispatchEvent(new Event('resize'));
    };
    toolbar.append(toggle);
    const preview=one('.social-page .right-part');
    if(preview){
      const jump=document.createElement('button');
      jump.type='button';
      jump.textContent='Pratinjau';
      jump.onclick=()=>preview.scrollIntoView({block:'start'});
      toolbar.append(jump);
    }
    title.append(toolbar);
  }
}
const info=one('[data-studio=info] main.article > .container');
if(info){
  const headings=all('h2,h3',info).filter(h=>h.textContent.trim());
  if(headings.length>1){
    const toc=document.createElement('nav');
    toc.className='ms-toc';
    toc.setAttribute('aria-label','Daftar isi');
    headings.forEach((h,i)=>{
      if(!h.id)h.id='bagian-'+(i+1);
      const a=document.createElement('a');a.href='#'+h.id;a.textContent=h.textContent.trim();
      toc.append(a);
    });
    info.prepend(toc);
  }
}
for(const code of all('.ms-form code')){
  const copy=document.createElement('button');
  copy.type='button';copy.textContent='Salin kode';
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(code.textContent);copy.textContent='Kode disalin'}
    catch{copy.textContent='Pilih dan salin kode di atas'}
  };
  code.after(copy);
}
for (const input of document.querySelectorAll('.ms-form input[type=password]')) {
  const wrapper = document.createElement('span');
  wrapper.className = 'ms-password';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ms-reveal';
  button.textContent = 'Tampilkan';
  button.onclick = () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    button.textContent = input.type === 'text' ? 'Sembunyikan' : 'Tampilkan';
  };
  input.replaceWith(wrapper);
  wrapper.append(input,button);
}
document.addEventListener('click', event => {
  document.querySelectorAll('.ms-actions details[open]').forEach(menu=>{
    if (!menu.contains(event.target)) menu.open=false;
  });
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelectorAll('.ms-actions details').forEach(menu=>menu.open=false);
});

// Do not alter preview DOM, editor fields, pasted content or picker options.
const preserve = 'script,style,textarea,input,select,code,pre,[contenteditable],.fd-preview-popup,.preview-popup,#temp_download,#preview,.device-preview,.modal-body,[class*="emoji"],[class*="keyboard"],.message-text,.text-msg,.message-reaction-box,.message-read-status,[class*="chat-body"],.reaction-option,.pre-reply-text,[class*="device-screen"],[data-fd-sr-root]';
const decoration = /\p{Regional_Indicator}{2}|(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*|[0-9#*]\uFE0F?\u20E3/gu;
function clean(node) {
  if (!node.parentElement || node.parentElement.closest(preserve)) return;
  const text=node.data.replace(decoration,'');
  if(text!==node.data) node.data=text;
}
function sweep(root) {
  if(root.nodeType===Node.TEXT_NODE) return clean(root);
  if(root.nodeType!==Node.ELEMENT_NODE || root.closest(preserve)) return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()) clean(walker.currentNode);
}
const simulator = !!document.querySelector('.social-page') || /\/(?:fake-|imei-|user-face|password-)/.test(location.pathname);
const roots = simulator ? document.querySelectorAll('.ms-head,.ms-bottom,.feedback-for-opt,.fd-suggest-tool,.description-section,.social-page>.container>.row>.col-12,.article h1,.faq-section,.article-content,.tool-description,.faq-wrapper,.article-faq,.how-to-use,.fd-tool-nav,.tool-content-section,footer') : [document.body];
for(const root of roots) {
  sweep(root);
  new MutationObserver(records=>{
    for(const record of records) {
      if(record.type==='characterData') clean(record.target);
      else record.addedNodes.forEach(sweep);
    }
  }).observe(root,{childList:true,subtree:true,characterData:true});
}

})();
