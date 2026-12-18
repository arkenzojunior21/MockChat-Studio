import { randomUUID } from 'node:crypto';

const cents = 2999;
export function paymentMode() {
  const mode = process.env.MOCKCHAT_PAYMENT_MODE || (process.env.NODE_ENV==='production' ? 'disabled' : 'local');
  if (process.env.NODE_ENV==='production' && mode==='local') return 'disabled';
  if (!['local', 'test', 'live','disabled'].includes(mode)) throw new Error('Invalid payment mode');
  return mode;
}

export function gateways() {
  if (paymentMode() === 'disabled') return [];
  if (paymentMode() === 'local') return ['local'];
  const result = [];
  const prefix = paymentMode() === 'test' ? 'rzp_test_' : 'rzp_live_';
  if (process.env.RAZORPAY_KEY_ID?.startsWith(prefix) && process.env.RAZORPAY_KEY_SECRET) result.push('razorpay');
  if (process.env.NOWPAYMENTS_API_KEY) result.push('nowpayments');
  return result;
}

async function api(provider, endpoint, payload) {
  const razor = provider === 'razorpay';
  const base = razor ? 'https://api.razorpay.com/v1/' :
    paymentMode() === 'test' ? 'https://api-sandbox.nowpayments.io/v1/' : 'https://api.nowpayments.io/v1/';
  const auth = razor ? { Authorization: 'Basic ' + Buffer.from(process.env.RAZORPAY_KEY_ID + ':' + process.env.RAZORPAY_KEY_SECRET).toString('base64') } :
    { 'x-api-key': process.env.NOWPAYMENTS_API_KEY };
  const response = await fetch(base + endpoint, {
    method: payload ? 'POST' : 'GET', headers: { ...auth, 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined, signal: AbortSignal.timeout(15000), redirect: 'error'
  });
  if (!response.ok) throw new Error('Payment service could not confirm the request.');
  return response.json();
}

export function initBilling(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, mode TEXT NOT NULL, provider TEXT NOT NULL,
    remote_id TEXT, link TEXT, paid INTEGER DEFAULT 0, created INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS plans (owner TEXT NOT NULL, mode TEXT NOT NULL, until_ms INTEGER NOT NULL, PRIMARY KEY(owner,mode));`);
}

export function expiry(db, owner) {
  return db.prepare('SELECT until_ms FROM plans WHERE owner=? AND mode=?').get(owner, paymentMode())?.until_ms || 0;
}

export async function createOrder(db, owner, provider) {
  if (!gateways().includes(provider)) throw new Error('Payment method unavailable.');
  const id = randomUUID();
  const mode = paymentMode();
  const existing = db.prepare('SELECT id FROM orders WHERE owner=? AND mode=? AND provider=? AND paid=0 AND created>? AND link IS NOT NULL ORDER BY created DESC LIMIT 1')
    .get(owner, mode, provider, Date.now() - 20 * 60_000);
  if (existing) return existing.id;
  db.prepare('INSERT INTO orders(id,owner,provider,mode,created) VALUES(?,?,?,?,?)').run(id, owner, provider, mode, Date.now());
  let remote = id, link = '';
  if (provider === 'razorpay') {
    const r = await api(provider, 'payment_links', { amount: cents, currency: 'USD', reference_id: id, description: 'MOCKCHAT STUDIO Premium · 1 year' });
    remote = r.id;
    link = r.short_url;
  } else if (provider === 'nowpayments') {
    const r = await api(provider, 'invoice', { price_amount: cents / 100, price_currency: 'usd', order_id: id, order_description: 'MOCKCHAT STUDIO Premium · 1 year' });
    remote = String(r.id);
    link = r.invoice_url;
  }
  if (provider !== 'local' && (!remote || new URL(link).protocol !== 'https:')) throw new Error('Invalid provider response.');
  db.prepare('UPDATE orders SET remote_id=?,link=? WHERE id=?').run(remote, link, id);
  return id;
}

export async function settle(db, order, paymentId) {
  if (order.mode !== paymentMode() || !gateways().includes(order.provider)) return false;
  if (order.paid) return true;
  if (order.provider === 'razorpay') {
    const r = await api(order.provider, 'payment_links/' + encodeURIComponent(order.remote_id));
    if (r.status !== 'paid' || r.reference_id !== order.id || r.currency !== 'USD' || r.amount_paid !== cents || r.id !== order.remote_id) return false;
  } else if (order.provider === 'nowpayments') {
    if (!/^\d{1,30}$/.test(paymentId || '')) return false;
    const r = await api(order.provider, 'payment/' + paymentId);
    if (r.payment_status !== 'finished' || String(r.invoice_id) !== order.remote_id || r.order_id !== order.id ||
        r.price_currency?.toLowerCase() !== 'usd' || Math.round(Number(r.price_amount) * 100) !== cents) return false;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('UPDATE orders SET paid=1 WHERE id=? AND paid=0').run(order.id).changes) {
      const date = new Date(Math.max(Date.now(), expiry(db, order.owner)));
      date.setUTCFullYear(date.getUTCFullYear() + 1);
      db.prepare('INSERT INTO plans VALUES(?,?,?) ON CONFLICT(owner,mode) DO UPDATE SET until_ms=excluded.until_ms').run(order.owner, order.mode, date.getTime());
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return true;
}
