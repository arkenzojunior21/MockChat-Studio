import sanitize from 'sanitize-html';
import sharp from 'sharp';
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';

const origin = 'https://render.invalid';
const assetPath = /^\/(assets|tools)\/[\w./% -]+\.(?:css|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot)$/i;
const attr = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const attrs = props => Object.entries(props || {}).filter(([k])=>['id','class','dir','lang','style'].includes(k))
  .map(([k,v])=>k+'="'+attr(v)+'"').join(' ');
let active = false;
function reject(res, status, error) { res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify({error})); }

export async function renderPreview(req, res, local, session, readArchive) {
  if (req.method !== 'POST' || req.headers.origin !== local || !session.premium) return reject(res,403,'premium');
  if (!req.headers['content-type']?.startsWith('application/json')) return reject(res,415,'failed');
  if (active) return reject(res,429,'busy');
  let browser;
  active = true;
  try {
    let size=0;
    const chunks=[];
    for await (const chunk of req) {
      size+=chunk.length;
      if (size>24*1024*1024) return reject(res,413,'too_large');
      chunks.push(chunk);
    }
    let job;
    try {job=JSON.parse(Buffer.concat(chunks).toString());} catch {return reject(res,400,'failed');}
    if (job?.v!==1 || ![job.width, job.height].every(n=>Number.isInteger(n)&&n>=1&&n<=8192) ||
      job.width*job.height>12_000_000 || !Array.isArray(job.styles) || !Array.isArray(job.resources) ||
      typeof job.markup!=='string' || !['png','jpg','jpeg','webp'].includes(job.format)) return reject(res,422,'failed');
    const markup=sanitize(job.markup,{
      allowedTags: ['div','section','main','article','header','footer','nav','aside','span','p','br','hr','img','i','b','strong','em','small','s','a','h1','h2','h3','h4','h5','ul','ol','li','dl','dt','dd','button','label','time','figure','figcaption','table','tbody','thead','tr','td','th','svg','g','path','rect','circle','ellipse','polygon','line','polyline','use'],
      allowedAttributes:{'*':['class','id','style','dir','lang','data-*','width','height','role','aria-*','fill','stroke','stroke-width','transform','d','cx','cy','r','x','y','rx','ry','x1','x2','y1','y2','points','opacity'],img:['src','alt'],svg:['viewBox','xmlns'],use:['href']},
      allowedSchemes:['https','data'], allowProtocolRelative:false, parser:{lowerCaseAttributeNames:false}
    });
    const styles=job.styles.map(s=>s.href && assetPath.test(String(s.href).split('?')[0]) ? '<link rel="stylesheet" href="'+attr(s.href)+'">' :
      typeof s.text==='string' ? '<style media="'+attr(s.media||'all')+'">'+s.text.replaceAll('<','\\3c ')+'</style>' : '').join('');
    const document='<!doctype html><html '+attrs(job.html)+'><head>'+styles+'</head><body '+attrs(job.body)+'>'+markup+'</body></html>';
    browser=await chromium.launch({...(process.env.MOCKCHAT_CHROME_PATH ? {executablePath:process.env.MOCKCHAT_CHROME_PATH} : {channel:process.env.MOCKCHAT_BROWSER || 'chrome'}),headless:true});
    const dimension=n=>Math.min(4096,Math.max(200,Number(n)||800));
    const scale=Math.min(4,Math.sqrt(24_000_000/(job.width*job.height)));
    const context=await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block',deviceScaleFactor:scale,colorScheme:job.dark?'dark':'light',
      viewport:{width:dimension(job.viewport?.[0]),height:dimension(job.viewport?.[1])}});
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin) return route.abort();
      if(route.request().isNavigationRequest()) {
        if(url.pathname!=='/preview') return route.abort();
        return route.fulfill({contentType:'text/html',body:document,headers:{'Content-Security-Policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; base-uri 'none'; form-action 'none'"}});
      }
      if(assetPath.test(url.pathname)){
        const key=createHash('sha256').update(url.pathname+url.search).digest('hex');
        const data=await readArchive(key);
        if(data){const end=data.indexOf(10);return route.fulfill({contentType:data.toString('utf8',0,end),body:data.subarray(end+1)});}
      }
      const index=url.pathname.match(/^\/__fd\/r\/(\d+)$/);
      const resource=index && job.resources[Number(index[1])];
      const match=typeof resource==='string' && resource.match(/^data:((?:image|font)\/[a-z0-9.+-]+);base64,([a-z\d+/=\s]+)$/i);
      if(match) return route.fulfill({contentType:match[1],body:Buffer.from(match[2],'base64')});
      return route.abort();
    });
    const page=await context.newPage();
    await page.goto(origin+'/preview',{waitUntil:'load',timeout:20000});
    const preview=page.locator('[data-fd-sr-root]').first();
    const bounds=await preview.boundingBox({timeout:3000});
    if(!bounds || bounds.width*bounds.height*scale*scale>24_000_001 || bounds.height>8192 || bounds.width>8192) return reject(res,413,'too_large');
    const png=await preview.screenshot({timeout:15000});
    const format=job.format==='jpg'?'jpeg':job.format;
    const quality=Math.round(Math.min(1,Math.max(0.1,Number(job.quality)||0.95))*100);
    const bytes=format==='png'?png:await sharp(png).toFormat(format,{quality}).toBuffer();
    res.writeHead(200,{'Content-Type':'image/'+format,'Cache-Control':'no-store'}).end(bytes);
  } catch { reject(res,500,'failed'); }
  finally {try {await browser?.close();} finally {active=false;}}
}
