const placeholder = 'mockchat-search-preview';
export const templatePath = '/blog/?s=' + placeholder;

export function articleMetadata(html) {
  const meta = name => html.match(new RegExp('<meta property="' + name + '" content="([^"]*)"'))?.[1] || '';
  const published = meta('article:published_time');
  const url = meta('og:url');
  if (!published || !url.startsWith('https://fakedetail.com/blog/')) return null;
  const section = html.split('<div class="excerpt-content">')[1] || '';
  const content = section.split(/<div class="(?:col-lg-4|post-navigation|sidebar)|<aside\b|<footer\b/)[0];
  const words = content.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>|&(?:#\d+|#x[\da-f]+|\w+);/gi, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return { path: new URL(url).pathname, title: meta('og:title').replace(/ - Fakedetail Blog$/i, ''),
    summary: meta('og:description'), image: meta('og:image'), published,
    date: html.match(/<span class="data-date">([^<]+)/)?.[1] || '',
    comments: html.match(/<span class="data-comments">(\d+)/)?.[1] || '',
    keywords: [...new Set(words)].join(' ') };
}

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function searchBlog(template, articles, query, page) {
  const terms = query.toLowerCase().split(/\s+/);
  const matches = articles.filter(a => {
    const fields = [a.title, a.summary, a.path, a.keywords].join(' ').toLowerCase();
    return terms.every(t => fields.includes(t));
  });
  const term = escapeHtml(query);
  const html = template.replace(/value="mockchat-search-preview"/g, () => `value="${term}"`)
    .replace(/<title>[^<]*<\/title>/i, () => `<title>Search results for ${term} - Fakedetail Blog</title>`);
  const start = (page - 1) * 10;
  const rows = matches.slice(start, start + 10);
  if (!rows.length) return html;
  const cards = rows.map(a => {
    const image = a.image.startsWith('https://fakedetail.com/') ? new URL(a.image).pathname : '';
    const url = escapeHtml(a.path);
    const title = a.title.replaceAll('<', '&lt;');
    const summary = a.summary.replaceAll('<', '&lt;');
    return `<div class="post-box"><div class="row"><div class="col-5"><div class="post-thumbnail">
      <a href="${url}" style="background-image:url('${escapeHtml(image.replaceAll("'", '%27'))}')"></a></div></div>
      <div class="col-7"><div class="post-content"><h3 class="h3-title"><a href="${url}">${title}</a></h3>
      <div class="post-content-text"><p>${summary}</p></div><div class="post-metacontent">
      <span class="post-metadate">${escapeHtml(a.date || '')}</span>
      <span class="data-comments">${escapeHtml(a.comments || '')}</span></div></div></div></div></div>`;
  }).join('');
  const link = (n, label) => `<a href="/blog/?s=${encodeURIComponent(query)}&amp;paged=${n}">${label}</a>`;
  const prev = page > 1 ? link(page - 1, 'Previous') : '';
  const next = start + rows.length < matches.length ? link(page + 1, 'Next') : '';
  return html.replace(/<main id="primary" class="site-main">[\s\S]*?<\/main>/, () =>
    `<main id="primary" class="site-main"><header class="page-header"><h1 class="page-title">Search Results for: <span>${term}</span></h1></header>${cards}${prev} ${next}</main>`);
}
