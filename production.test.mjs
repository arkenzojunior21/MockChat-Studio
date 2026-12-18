import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

test('production behind HTTPS proxy with disabled payments and Google state validation', async t=>{
  const host='studio.example.test', origin='https://'+host;
  const tmp=await mkdtemp(path.join(os.tmpdir(),'studio-production-'));
  const listener=http.createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  const server=spawn(process.execPath,['studio.mjs'],{windowsHide:true,stdio:['ignore','pipe','inherit'],env:{
    ...process.env,PORT:String(port),MOCKCHAT_HOST:'127.0.0.1',NODE_ENV:'production',MOCKCHAT_PUBLIC_URL:origin,
    MOCKCHAT_DATA_DIR:tmp,MOCKCHAT_SUPPORT_DIR:tmp,MOCKCHAT_PAYMENT_MODE:'local',
    GOOGLE_CLIENT_ID:'example.invalid',GOOGLE_CLIENT_SECRET:'unused-test-value'
  }});
  t.after(async()=>{
    if(server.exitCode===null){const done=once(server,'exit');server.kill();await done;}
    await rm(tmp,{recursive:true,force:true});
  });
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server stopped');})]);
  function request(url,cookie='',body=''){
    return new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port,path:url,method:body?'POST':'GET',
        headers:{host,origin,cookie,'content-type':'application/x-www-form-urlencoded'}},res=>{
        let text='';
        res.setEncoding('utf8').on('data',part=>text+=part).on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}));
      });
      req.on('error',reject).end(body);
    });
  }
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
