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

export function searchBlog(articles, query) {
  const terms = query.toLowerCase().split(/\s+/);
  return articles.filter(a => {
    const fields = [a.title, a.summary, a.path, a.keywords].join(' ').toLowerCase();
    return terms.every(t => fields.includes(t));
  });
}
