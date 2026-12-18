import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { editorialRoute, grantEditor, publishedArticles } from './editorial.mjs';

test('editor publishes and unpublishes an article; comments require moderation',async t=>{
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE users(id TEXT,name TEXT); INSERT INTO users VALUES('editor-id','editor')");
  grantEditor(db,'editor');
  const server=http.createServer(async(req,res)=>{
    const user=req.headers['x-test-role']==='editor'?{id:'editor-id',name:'editor'}:{id:'reader-id',name:'reader'};
    if (!await editorialRoute(req,res,new URL(req.url,base),db,user)) res.writeHead(404).end();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();});
  const post=(p,data,role)=>fetch(base+p,{method:'POST',headers:{Origin:base,'x-test-role':role},body:new URLSearchParams(data),redirect:'manual'});
  const article={slug:'test-post',title:'Studio <news>',body:'Demo article body',publish:'on',version:'0'};
  assert.equal((await post('/studio-admin/edit',article,'reader')).status,403);
  assert.equal((await post('/studio-admin/edit',article,'editor')).status,303);
  assert.equal((await post('/studio-admin/edit',article,'editor')).status,409);
  assert.equal(publishedArticles(db)[0].title,'Studio &lt;news&gt;');
  assert.equal((await post('/blog/studio/test-post/comments',{body:'Reader comment'},'reader')).status,303);
  async function content(){return (await fetch(base+'/blog/studio/test-post')).text();}
  assert(!(await content()).includes('Reader comment'));
  assert.equal((await post('/studio-admin/moderate',{id:1,action:'approve'},'editor')).status,303);
  assert((await content()).includes('Reader comment'));
  delete article.publish;
  article.version=String(db.prepare('SELECT edited FROM articles').get().edited);
  assert.equal((await post('/studio-admin/edit',article,'editor')).status,303);
  assert.equal((await fetch(base+'/blog/studio/test-post')).status,404);
  assert.deepEqual(publishedArticles(db),[]);
});
