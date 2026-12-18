import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const formats = JSON.parse(await readFile(new URL('./phone-formats.json', import.meta.url), 'utf8'));

export async function generatePhoneNumbers(req, res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }
  const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const country = fields.get('country');
  const prefix = fields.get('prefix') || '';
  const length = Number(fields.get('phLengthMax'));
  const count = Number(fields.get('numberCount'));
  if (!Object.hasOwn(formats, country) || !/^\d{0,3}$/.test(prefix) ||
      !Number.isInteger(length) || (length !== 0 && (length < 5 || length > 15)) ||
      !Number.isInteger(count) || count < 1 || count > 100) {
    res.writeHead(400).end('Invalid phone generator options.');
    return;
  }
  const choices = formats[country];
  if (!choices.length) {
    res.writeHead(422).end('No verified number format for this country.');
    return;
  }
  const numbers = Array.from({ length: count }, () => {
    const template = choices[randomInt(choices.length)];
    let remaining = length || template.replace(/[^#\d]/g, '').length;
    let number = '';
    for (const character of template) {
      if (!remaining) break;
      if (/[#\d]/.test(character)) remaining--;
      number += character === '#' ? randomInt(10) : character;
    }
    while (remaining-- > 0) number += randomInt(10);
    return { number, prefix };
  });
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(numbers));
}
