import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = new URL(process.env.MOCKCHAT_TEST_URL || 'http://127.0.0.1:4173');
if (!['127.0.0.1', 'localhost'].includes(base.hostname)) throw Error('Expected a local preview.');
const browser = await chromium.launch({channel: process.env.MOCKCHAT_BROWSER || 'chrome'});
const context = await browser.newContext({acceptDownloads: true});
await context.route('**/*', route => {
  const url = new URL(route.request().url());
  return /^https?:$/.test(url.protocol) && url.origin !== base.origin ? route.abort() : route.continue();
});
const problems = new Map();
function record(page, message) {
  const key = message.replace(base.origin, '');
  if (!problems.has(key)) problems.set(key, new Set());
  problems.get(key).add(page);
}
async function scan(route) {
  const page = await context.newPage();
  page.on('pageerror', e => record(route, e.message));
  page.on('response', res => {
    if (res.url().startsWith(base.origin + '/') && res.status() >= 400) record(route, res.status() + ' ' + res.url());
  });
  try {
    const response = await page.goto(new URL(route, base).href, {waitUntil: 'load'});
    assert.equal(response.status(), 200);
    assert((await page.title()).includes('MOCKCHAT STUDIO'));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    if (route.startsWith('/blog/')) {
      await page.locator('.ms-story-link').first().waitFor();
      await page.locator('.ms-story-link img').evaluateAll(images=>Promise.all(images.map(img=>{
        img.loading='eager';
        return img.decode();
      })));
    }
  } catch (error) {
    record(route, error.message);
  } finally {
    await page.close();
  }
}
async function exportsCheck() {
  const page = await context.newPage();
  try {
    await page.goto(new URL('/fake-whatsapp-chat-generator',base).href);
    assert.doesNotMatch(await page.locator('.description-section,.fd-suggest-tool,.feedback-for-opt').allInnerTexts().then(a=>a.join(' ')),/\p{Emoji_Presentation}/u);
    await page.locator('textarea[name=message-input]').fill('Local export verification 🌴');
    await page.getByRole('button', {name:'Add Message', exact:true}).click();
    assert(await page.getByText('Local export verification 🌴', {exact:true}).first().isVisible());
    for (const [format, signature] of [['png','89504e47'],['jpeg','ffd8ff'],['webp','52494646']]) {
      const dialog = page.getByRole('dialog');
      if (!await dialog.isVisible()) await page.locator('button.fd-export-btn').click();
      if (!await dialog.locator('#download-image-format').isVisible()) await dialog.getByRole('button',{name:'More',exact:true}).click();
      await dialog.locator('#download-image-format').selectOption(format);
      const download = page.waitForEvent('download');
      await dialog.getByRole('button',{name:'Download Screenshot',exact:true}).click();
      const data = await readFile(await (await download).path());
      assert(data.length > 1024 && data.toString('hex',0,4).startsWith(signature), format + ' invalid');
      console.log(format.toUpperCase(), data.length, 'bytes');
    }
  } finally {
    await page.close();
  }
}
try {
  if (!process.argv.includes('--exports-only')) {
    const routes = JSON.parse(await readFile(new URL('./routes.json',import.meta.url),'utf8')).filter(
      path => path === '/blog/' || (path.split('/').length === 2 && !/^\/[a-z]{2}$/.test(path)));
    if (process.argv.includes('--blog-only')) routes.splice(0,routes.length,'/blog/');
    const articles = JSON.parse(await readFile(new URL('./site/articles.json',import.meta.url),'utf8'));
    for(let i=2;i<=Math.ceil(articles.length/9);i++) routes.push('/blog/?paged='+i);
    const total = routes.length;
    let checked = 0;
    async function worker() {
      while(routes.length) {
        await scan(routes.shift());
        if (++checked % 25 === 0) console.log(checked, '/', total, 'pages checked');
      }
    }
    await Promise.all([worker(),worker()]);
    console.log('Canonical pages checked:', total);
  }
  if (!process.argv.includes('--scan-only')) await exportsCheck();
  for (const [message, routes] of problems) console.error(message, 'on', routes.size, 'page(s), including', [...routes][0]);
  if(problems.size) process.exitCode = 1;
} finally {
  await browser.close();
}
