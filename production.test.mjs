import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

async function setup(t, host, origin, env={}) {
  const tmp=await mkdtemp(path.join(os.tmpdir(),'studio-production-'));
  const listener=http.createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  const server=spawn(process.execPath,['studio.mjs'],{windowsHide:true,stdio:['ignore','pipe','inherit'],env:{
    ...process.env,PORT:String(port),MOCKCHAT_HOST:'127.0.0.1',NODE_ENV:'production',MOCKCHAT_PUBLIC_URL:origin,
    MOCKCHAT_DATA_DIR:tmp,MOCKCHAT_SUPPORT_DIR:tmp,MOCKCHAT_PAYMENT_MODE:'local',
    GOOGLE_CLIENT_ID:'example.invalid',GOOGLE_CLIENT_SECRET:'unused-test-value',...env
  }});
  t.after(async()=>{
    if(server.exitCode===null){const done=once(server,'exit');server.kill();await done;}
    await rm(tmp,{recursive:true,force:true});
  });
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server stopped');})]);
  function request(url,cookie='',body='',headers={}){
    return new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port,path:url,method:body?'POST':'GET',
        headers:{host,origin,cookie,'content-type':'application/x-www-form-urlencoded',...headers}},res=>{
        let text='';
        res.setEncoding('utf8').on('data',part=>text+=part).on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}));
      });
      req.on('error',reject).end(body);
    });
  }
  return {request,port};
}

test('Dev Tunnel keeps HTTPS sessions separate from loopback and rejects other hosts',async t=>{
  const domain='sample-4173.asse.devtunnels.ms', origin='https://'+domain;
  const {request,port}=await setup(t,domain,origin,{
    NODE_ENV:'development',MOCKCHAT_PUBLIC_URL:'',MOCKCHAT_DEV_TUNNEL_URL:origin,MOCKCHAT_OFFLINE:'1'
  });
  const host='localhost:'+port;
  const headers={host,origin:'http://'+host,'x-forwarded-host':domain,'x-forwarded-proto':'https'};
  const get=(url,extra)=>request(url,'','',{...headers,...extra});
  assert.equal((await get('/')).status,200);
  assert((await get('/robots.txt')).text.includes(origin+'/sitemap.xml'));
  assert((await get('/robots.txt',{host:'127.0.0.1:'+port,'x-forwarded-host':''})).text.includes('http://127.0.0.1:'+port));
  assert.equal((await get('/login',{'x-forwarded-host':'other.asse.devtunnels.ms'})).status,421);
  assert.equal((await get('/login',{'x-forwarded-proto':'http'})).status,421);
  const fields='name=preview&password=sample-test-password';
  assert.equal((await request('/register','',fields,{...headers,origin:'https://example.invalid'})).status,403);
  const account=await request('/register','',fields,headers);
  assert.equal(account.status,200);
  const session=account.headers['set-cookie'][0];
  assert(session.includes('Secure'));
  assert.equal((await request('/account',session.split(';')[0],'',headers)).status,200);
});

test('production behind HTTPS proxy with disabled payments and Google state validation', async t=>{
  const host='studio.example.test', origin='https://'+host;
  const {request}=await setup(t,host,origin,{MOCKCHAT_DEV_TUNNEL_URL:'https://sample.asse.devtunnels.ms'});
  assert.equal((await request('/login','','',{host:'sample.asse.devtunnels.ms'})).status,421);
  assert.equal((await request('/healthz')).text,'ok');
  assert.doesNotMatch((await request('/pricing')).text,/pricing-get-started/);
  const oauth=await request('/auth/google?next=%2Faccount');
  const target=new URL(oauth.headers.location);
  assert.equal(target.host,'accounts.google.com');
  assert.equal(target.searchParams.get('code_challenge_method'),'S256');
  const callback='/auth/google/callback?state='+target.searchParams.get('state');
  assert.equal((await request(callback+'&code=invalid')).status,400);
  const binding=oauth.headers['set-cookie'][0].split(';')[0];
  assert.equal((await request(callback,binding)).status,400);
  assert.equal((await request(callback+'&code=invalid',binding)).status,400);
  const account=await request('/register','','name=tester&password=temporary-test-password');
  const session=account.headers['set-cookie'][0];
  for(const flag of ['HttpOnly','Secure','SameSite=Lax']) assert(session.includes(flag));
  const cookie=session.split(';')[0];
  assert.equal((await request('/account',cookie)).status,200);
  assert.doesNotMatch((await request('/checkout',cookie)).text,/Simulasi lokal|Mode uji/);
  assert.notEqual((await request('/checkout',cookie,'provider=local')).status,303);
});
