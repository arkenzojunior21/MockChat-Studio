import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { handleSupportForm, localizeSupport } from './forms.mjs';

test('contact and feedback save only validated fields in the local inbox', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'mockchat-support-'));
  const previous = process.env.MOCKCHAT_SUPPORT_DIR;
  process.env.MOCKCHAT_SUPPORT_DIR = directory;
  const server = http.createServer((req, res) => handleSupportForm(req, res, new URL(req.url, 'http://' + req.headers.host)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    if (previous === undefined) delete process.env.MOCKCHAT_SUPPORT_DIR;
    else process.env.MOCKCHAT_SUPPORT_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const contact = new URLSearchParams({ username: 'Tester', usersubject: 'Preview', usermail: 'test@example.invalid', usermsg: 'Local test', contact_nonce: 'discard' });
  const receipt = await fetch(origin + '/contact', { method: 'POST', body: contact });
  assert.equal(receipt.status, 200);
  assert.match(await receipt.text(), /local inbox/);
  const encode = text => Buffer.from(text).toString('base64');
  const data = { title: encode('Test'), email: encode('test@example.invalid'), message: encode('A local feedback message for testing ✅'), cfToken: 'discard' };
  const send = data => fetch(origin + '/include/feedback_submit.php', { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } });
  assert.equal((await (await send(data)).json()).success, true);
  assert.equal((await send({ ...data, email: encode('invalid') })).status, 400);
  assert.equal((await fetch(origin + '/contact', { method: 'POST', body: contact, headers: { Origin: 'http://other.invalid' } })).status, 403);
  const files = await readdir(directory);
  assert.equal(files.length, 2);
  const records = await Promise.all(files.map(file => readFile(path.join(directory, file), 'utf8')));
  assert(records.every(record => !record.includes('discard')));
  assert(records.some(record => record.includes('✅')));
  assert.match(localizeSupport('<a href="https://mail.google.com/x">Contact support</a>'), /href="\/contact"/);
});
