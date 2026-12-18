function* srcsetUrls(value) {
  // Commas can belong to the URL itself (notably in data URLs).
  let rest = value.trimStart();
  while (rest) {
    const url = rest.match(/^[^\s]+/)[0];
    yield url.replace(/,+$/, '');
    rest = rest.slice(url.length);
    if (!url.endsWith(',')) {
      const comma = rest.indexOf(',');
      if (comma === -1) return;
      rest = rest.slice(comma + 1);
    }
    rest = rest.replace(/^[\s,]+/, '');
  }
}

export function* discoverPublicReferences(source, mime, pageUrl) {
  const references = new Set();
  function css(value) {
    for (const match of value.matchAll(/url\(\s*["']?([^)'"]+)["']?\s*\)/gi)) references.add(match[1].trim());
    for (const match of value.matchAll(/@import\s+["']([^"']+)["']/gi)) references.add(match[1]);
  }
  if (/css/i.test(mime)) css(source);
  if (/html/i.test(mime)) {
    const html = source.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
    for (const match of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) css(match[1]);
    for (const tag of html.matchAll(/<[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
      for (const attr of tag[0].matchAll(/\s(src|href|poster|data-src|srcset|data-srcset|imagesrcset|style)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
        const name = attr[1].toLowerCase();
        const value = (attr[2] ?? attr[3] ?? attr[4]).replaceAll('&amp;', '&');
        if (name === 'style') css(value);
        else if (name.endsWith('srcset')) for (const url of srcsetUrls(value)) references.add(url);
        else references.add(value);
      }
    }
  }
  const origin = new URL(pageUrl).origin;
  for (const reference of references) {
    if (!reference || reference.startsWith('#') || !URL.canParse(reference, pageUrl)) continue;
    const url = new URL(reference, pageUrl);
    if (url.origin === origin && !url.username && !url.password) yield url;
  }
}
