import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {openArchive} from './archive.mjs';
import {identityFormAction, renderIdentity} from './identity.mjs';

const read = await openArchive(fileURLToPath(new URL('./site/', import.meta.url)));
const params = {nameset:'id_ID',locale:'id_ID',ageLower:'28',ageUpper:'28',gender:'female',favcolor:'#237654'};
const request = fields => Readable.from([Buffer.from(new URLSearchParams(fields).toString())]);
let total = 0;
for(const language of ['', 'id','ar','de','es','fa','fr','hi','ja','pt','ru','tr','zh']){
  const route = (language ? '/'+language : '') + '/fake-name-generator';
  const entry = await read(createHash('sha256').update(route).digest('hex'));
  const html = identityFormAction(entry.subarray(entry.indexOf(10)+1).toString(),route);
  assert(html.includes('<form action="'+route+'" method="post">'));
  const options = html.match(/<select[^>]*name="nameset"[\s\S]*?<\/select>/)[0];
  const locales = language ? ['id_ID'] : Array.from(options.matchAll(/value="([^"]+)"/g),m=>m[1]);
  for(const locale of locales){
    const result=await renderIdentity(request({...params,locale,nameset:locale}),html);
    const exports=Array.from(result.matchAll(/var e = (\{"first_name":[^\n]*?\});/g),m=>JSON.parse(m[1]));
    assert.equal(exports.length,2);
    assert.deepEqual(exports[0],exports[1]);
    assert.equal(exports[0].age,28);
    assert.equal(exports[0].gender,'female');
    assert(exports[0].phone_code>0);
    assert(result.includes('<span class="ageRangeCount">28 - 28</span>'));
    assert(result.includes('value="'+locale+'" selected>')||new RegExp('value="'+locale+'"\\s+selected>').test(result));
    total++;
  }
  await assert.rejects(renderIdentity(request({...params,nameset:'unknown'}),html),{statusCode:400});
}
console.log(total+' identity form and export cases passed');
