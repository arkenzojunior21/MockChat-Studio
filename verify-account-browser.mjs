import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const dir = await mkdtemp(path.join(os.tmpdir(),'mockchat-browser-'));
const listener = net.createServer();
listener.listen(0,'127.0.0.1');
await once(listener,'listening');
const port = listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const base = 'http://127.0.0.1:'+port;
const preview = spawn(process.execPath,['studio.mjs'],{
  cwd:new URL('.',import.meta.url), windowsHide:true,
  env:{...process.env,NODE_ENV:'test',MOCKCHAT_HOST:'127.0.0.1',MOCKCHAT_PUBLIC_URL:base,PORT:String(port),MOCKCHAT_DATA_DIR:dir,MOCKCHAT_SUPPORT_DIR:dir,MOCKCHAT_PAYMENT_MODE:'local',MOCKCHAT_OFFLINE:'1'},
  stdio:['ignore','pipe','inherit']
});
let browser;
try {
  await Promise.race([once(preview.stdout,'data'),once(preview,'exit').then(()=>{throw Error('Preview exited before startup');})]);
  browser=await chromium.launch({channel:process.env.MOCKCHAT_BROWSER || 'chrome'});
  const page=await browser.newPage({acceptDownloads:true});
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    return /^https?:$/.test(url.protocol) && url.origin!==base ? route.abort() : route.continue();
  });
  await page.goto(base+'/pricing');
  await page.locator('a.pricing-get-started').first().click();
  await page.getByRole('link',{name:'Buat akun',exact:true}).click();
  await page.locator('[name=name]').fill('browser-test');
  await page.locator('[name=password]').fill('sample password for this test');
  await page.getByRole('button',{name:'Buat akun'}).click();
  await page.getByRole('link',{name:'Lanjutkan'}).click();
  await page.getByRole('button',{name:'Simulasi lokal'}).click();
  await page.getByRole('button',{name:'Konfirmasi simulasi'}).click();
  assert.match(await page.locator('main').innerText(),/Premium \(uji\)/);
  await page.getByRole('button',{name:'Keluar'}).click();
  await page.setViewportSize({width:360,height:800});
  await page.goto(base+'/login');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'Tampilkan'}).click();
  assert.equal(await page.locator('[name=password]').getAttribute('type'),'text');
  await page.getByRole('button',{name:'Sembunyikan'}).click();
  await page.locator('[name=name]').fill('browser-test');
  await page.locator('[name=password]').fill('wrong password');
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await page.getByRole('alert').waitFor();
  await page.locator('[name=name]').fill('browser-test');
  await page.locator('[name=password]').fill('sample password for this test');
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await page.waitForURL('**/account');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  execFileSync(process.execPath,['studio.mjs','--grant-editor','browser-test'],{
    cwd:new URL('.',import.meta.url),windowsHide:true,
    env:{...process.env,NODE_ENV:'test',MOCKCHAT_DATA_DIR:dir,MOCKCHAT_SUPPORT_DIR:dir,MOCKCHAT_DEV_TUNNEL_URL:''}
  });
  await page.reload();
  await page.locator('a[href="/studio-admin"]').click();
  await page.getByText('Kotak masuk dukungan').click();
  await page.getByText('Belum ada pesan.').waitFor();
  await page.getByRole('link',{name:'Tulis artikel'}).click();
  await page.locator('[name=slug]').fill('studio-test');
  await page.locator('[name=title]').fill('Verifikasi editorial');
  await page.locator('[name=body]').fill('Artikel khusus integrasi browser.');
  await page.locator('[name=publish]').check();
  await page.getByRole('button',{name:'Simpan',exact:true}).click();
  await page.waitForURL('**/studio-admin');
  await page.goto(base+'/blog/');
  await page.getByRole('searchbox',{name:'Cari artikel'}).fill('Verifikasi editorial');
  await page.getByRole('searchbox',{name:'Cari artikel'}).press('Enter');
  await page.locator('.ms-story-link').first().click();
  await page.waitForURL('**/blog/studio/studio-test');
  const render=await page.request.post(base+'/api/render/image',{headers:{Origin:base},data:{
    v:1,width:200,height:70,format:'webp',styles:[],resources:[],
    markup:'<div data-fd-sr-root style="width:200px;height:70px;background:teal">Preview</div>'
  }});
  assert.equal(render.status(),200);
  assert.equal((await render.body()).toString('ascii',8,12),'WEBP');
  await page.goto(base+'/id');
  assert.match(await page.title(),/MOCKCHAT STUDIO/);
  assert.match(await page.locator('.ms-head .ms-logo').innerText(),/MOCKCHAT STUDIO/);
  assert(await page.locator('.ms-tool').count()>250);
  assert.doesNotMatch(await page.locator('body').innerText(),/\p{Emoji_Presentation}/u);
  await page.locator('.ms-slides button').nth(1).click();
  assert.match(await page.locator('.ms-copy a:visible').innerText(),/Instagram/);
  await page.locator('.ms-pin:visible').first().click();
  await page.locator('.ms-menu').click();
  await page.locator('.ms-drawer [data-filter=saved]').click();
  await page.waitForURL('**/id#saved');
  await page.waitForFunction(()=>document.querySelector('#tool-status').textContent==='1');
  assert.equal(await page.locator('.ms-tool:visible').count(),1);
  await page.locator('.ms-menu').click();
  await page.locator('.ms-drawer [data-filter=calls]').click();
  await page.waitForFunction(()=>document.querySelector('.ms-bar h2').textContent==='Panggilan');
  await page.locator('#tool-query').fill('whatsapp');
  assert(await page.locator('.ms-tool:visible').count()>0);
  assert.equal(await page.locator('.ms-tool:visible:not([data-group=calls])').count(),0);
  await page.setViewportSize({width:1280,height:800});
  await page.goto(base+'/id/fake-name-generator');
  await page.keyboard.press('Control+k');
  const picker=page.locator('.ms-picker');
  await picker.locator('input').fill('whatsapp');
  await picker.locator('a').first().waitFor();
  await page.keyboard.press('Escape');
  await picker.waitFor({state:'hidden'});
  await page.locator('[name=gender]').selectOption('female');
  await page.locator('input[name=send]').click();
  await page.waitForLoadState('load');
  await page.locator('#mockchat-identity-data').waitFor({state:'attached'});
  const expected=await page.locator('#mockchat-identity-data').textContent().then(JSON.parse);
  for (const [button,format] of [['downloadJson','json'],['downloadCsv','csv'],['snapshot','png']]) {
    const event=page.waitForEvent('download',{timeout:60000});
    await page.locator('button[onclick*="'+button+'"]').first().click();
    const download=await event;
    assert(download.suggestedFilename().endsWith('.'+format));
    const data=await readFile(await download.path());
    if(format==='json') assert.deepEqual(JSON.parse(data),expected);
    if(format==='csv') assert(data.toString().includes(String(expected.first_name).replaceAll('"','""')));
    if(format==='png') assert.equal(data.readUInt32BE(0),0x89504e47);
  }
  await page.goto(base+'/fake-whatsapp-chat-generator');
  await page.locator('button.fd-export-btn').click();
  await page.getByRole('tab',{name:'Video',exact:true}).click();
  await page.getByText('Low 360p',{exact:true}).click();
  await page.getByText('WebM',{exact:true}).click();
  await page.getByRole('button',{name:'Record video',exact:true}).click();
  const event=page.waitForEvent('download',{timeout:120000});
  await page.getByRole('button',{name:'Download Video',exact:true}).last().click({timeout:120000});
  const video=await readFile(await (await event).path());
  assert.equal(video.readUInt32BE(0),0x1a45dfa3);
  console.log('Verified account checkout, login, admin publishing, blog search, favorites, category filtering, quick search, branding, Premium renderer, identity JSON/CSV/PNG and recorded WebM.');
} finally {
  await browser?.close();
  if(preview.exitCode===null && preview.signalCode===null){
    const closed=once(preview,'exit');preview.kill();await closed;
  }
  await rm(dir,{recursive:true,force:true});
}
