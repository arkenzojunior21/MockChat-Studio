(() => {
const search = document.querySelector('#tool-query');
if (search) {
  const cards = Array.from(document.querySelectorAll('.ms-tool'));
  const controls = document.querySelectorAll('.ms-filters button');
  const more = document.querySelector('#more-tools');
  const status = document.querySelector('#tool-status');
  let group = 'all';
  let count = 18;
  function update() {
    let total = 0;
    const words = search.value.trim().toLowerCase().split(/\s+/);
    for (const card of cards) {
      const text = (card.textContent + ' ' + card.pathname.replaceAll('-', ' ')).toLowerCase();
      const show = (group === 'all' || card.dataset.group === group) && words.every(w=>text.includes(w));
      card.hidden = !show || ++total > count;
    }
    more.hidden = total <= count;
    status.hidden = total > 0 && !search.value;
    status.textContent = total ? total + ' hasil' : 'Tidak ada hasil. Coba nama aplikasi atau pilih Semua.';
  }
  for (const control of controls) control.onclick = () => {
    group = control.dataset.filter;
    controls.forEach(c=>c.setAttribute('aria-pressed',String(c===control)));
    count = 18;
    update();
  };
  more.onclick = () => { count+=18; update(); };
  search.oninput = () => { count=18; update(); };
  update();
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
