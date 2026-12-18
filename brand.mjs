const name = 'MOCKCHAT STUDIO';
export const brandIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path fill="#86adff" d="M3 16q0-7 7-7h16q7 0 7 7v10q0 7-7 7H12l-9 6Z"/><path fill="#2357e8" d="M8 9q0-7 7-7h16q7 0 7 7v22l-8-5H15q-7 0-7-7Z"/><path d="M15 11h16M15 17h10" stroke="white" stroke-width="3" stroke-linecap="round"/></svg>';

export function brandTranslations(json) {
  return JSON.stringify(JSON.parse(json), (_, value) => typeof value === 'string' && !/(https?:\/\/|@|<script)/i.test(value) ? copy(value) : value);
}

function copy(text) {
  return text.replace(/\bhttps?:\/\/[^\s"'<>]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\bFake\s*Details?(?:\.com)?(?: Online Generator| Generator)?\b/gi,
    token => /^(?:https?:)|@/i.test(token) ? token : name);
}

export function brandHtml(html) {
  // Preserve URLs, class names, stored record keys and executable third-party code.
  return html.replace(/<span class="fdh-h1-brand">[\s\S]*?<span class="fdh-spark fdh-spark--r"/g,
    '<span class="fdh-h1-brand">MOCKCHAT <span class="fdh-h1-accent">STUDIO</span><span class="fdh-spark fdh-spark--r"')
    .replace(/Fake\s*<span>Detail<\/span>/gi, 'MOCKCHAT <span>STUDIO</span>')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>|[^<]+/gi, part => {
      if (!part.startsWith('<')) return copy(part);
      if (/^<script/i.test(part)) {
        return part.replace(/("title"\s*:\s*")([^"\n]*?)(")/g, (_, a, title, b) => a + copy(title) + b);
      }
      if (/^<(?:style|!)/i.test(part)) return part;
      if (/^<img\b/i.test(part) && /\/(?:logo-70x70|themes\/blog\/assets\/images\/logo)\.png/i.test(part)) {
        if (/themes\/blog\//i.test(part)) return '<img src="/mockchat-icon.svg" width="38" height="38" alt="" style="width:38px;vertical-align:middle"> <strong>MOCKCHAT STUDIO</strong>';
        return part.replace(/src="[^"]*"/,'src="/mockchat-icon.svg"').replace(/alt="[^"]*"/,'alt="MOCKCHAT STUDIO"');
      }
      if (/^<link\b/i.test(part) && /rel="(?:shortcut icon|icon|apple-touch-icon)"/i.test(part)) {
        return part.replace(/href="[^"]*"/,'href="/mockchat-icon.svg"').replace(/ type="[^"]*"/,'');
      }
      return part.replace(/\b(alt|title|aria-label|placeholder)="([^"]*)"/gi, (_, attr, value) => attr + '="' + copy(value) + '"')
        .replace(/\bcontent="([^"]*)"/i, (match,value) => /^<meta/i.test(part) && !/https?:|@/.test(value) ? 'content="' + copy(value) + '"' : match);
    }).replace(/<title>([\s\S]*?)<\/title>/i, (_, title) => '<title>' +
      (title.includes(name) ? title : title + ' · ' + name) + '</title>')
    .replace(/<\/head>/i, '<script>document.addEventListener("DOMContentLoaded",function(){const el=document.querySelector("title");if(!el)return;function brand(){const s=el.textContent.replace(/Fake\\s*Details?(?:\\.com)?/gi,"MOCKCHAT STUDIO");const t=s.includes("MOCKCHAT STUDIO")?s:s+" · MOCKCHAT STUDIO";if(el.textContent!==t)el.textContent=t}brand();new MutationObserver(brand).observe(el,{childList:true,characterData:true,subtree:true})});</script></head>');
}
