import { studioPage } from './design.mjs';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const saved = 'Saved to the MOCKCHAT STUDIO local inbox. No email was sent.';
const contactPath = /^\/(?:[a-z]{2}\/)?contact\/?$/;
const feedbackPath = /^\/(?:[a-z]{2}\/)?include\/feedback_submit\.php$/;

export function localizeSupport(html) {
  return html.replace(/<a\b[^>]*\bhref="https:\/\/mail\.google\.com\/[^"]*"[^>]*>Contact support<\/a>/gi,
    '<a href="/contact">Contact support</a>')
    .replace(/(<form class="contact-form" method="post">\s*<p class="contactus-note">)[\s\S]*?<\/p>/,
      '$1Messages are saved in this installation’s local inbox.</p>')
    .replace(/Your feedback helps us improve\. We read every message — thank you!/g,
      'Your feedback is saved in this installation’s local inbox.');
}

function invalid(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function field(value, label, limit, optional = false) {
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.length > limit) {
    throw invalid('Please check the ' + label + ' field.');
  }
  return value.trim();
}

function decode(value) {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw invalid('Invalid feedback format.');
  }
  return Buffer.from(value, 'base64').toString('utf8');
}

export async function handleSupportForm(req, res, url) {
  const feedback = feedbackPath.test(url.pathname);
  if (req.method !== 'POST' || (!feedback && !contactPath.test(url.pathname))) return false;
  let status = 200;
  let message = saved;
  try {
    if (req.headers.origin && req.headers.origin !== url.origin) {
      throw Object.assign(new Error('Submit this form from the local website.'), { status: 403 });
    }
    const type = feedback ? 'application/json' : 'application/x-www-form-urlencoded';
    if (req.headers['content-type']?.split(';')[0] !== type) throw invalid('Invalid submission format.');
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 40_960) throw Object.assign(new Error('Message is too large.'), { status: 413 });
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    let subject, email, text, name;
    if (feedback) {
      let data;
      try { data = JSON.parse(body); } catch { throw invalid('Invalid feedback format.'); }
      subject = field(decode(data?.title), 'title', 500, true);
      email = field(decode(data?.email), 'email', 254);
      text = field(decode(data?.message), 'message', 8192);
      if (text.length < 20 || text.split(/\s+/).length < 5) throw invalid('Please enter at least 5 words and 20 characters.');
    } else {
      const form = new URLSearchParams(body);
      name = field(form.get('username'), 'name', 200);
      subject = field(form.get('usersubject'), 'subject', 500);
      email = field(form.get('usermail'), 'email', 254);
      text = field(form.get('usermsg'), 'message', 8192);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Please enter a valid email address.');
    const directory = process.env.MOCKCHAT_SUPPORT_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), 'MOCKCHAT STUDIO', 'support');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const submission = { kind: feedback ? 'feedback' : 'contact', created: new Date().toISOString(), name, subject, email, text };
    await writeFile(path.join(directory, randomUUID() + '.json'), JSON.stringify(submission), { flag: 'wx', mode: 0o600, flush: true });
  } catch (error) {
    status = error.status || 500;
    message = error.status ? error.message : 'Could not save your message. Please try again.';
  }
  const mime = feedback ? 'application/json' : 'text/html; charset=utf-8';
  res.writeHead(status, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
  res.end(feedback ? JSON.stringify({ success: status === 200, message }) :
    studioPage('Contact','<p>' + message + '</p><a href="/contact">Return to contact form</a>',res.account));
  return true;
}
