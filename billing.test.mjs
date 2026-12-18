import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createOrder, expiry, initBilling, settle } from './billing.mjs';

test('provider test doubles require a matching settled payment and grant each order once', async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  initBilling(db);
  process.env.MOCKCHAT_PAYMENT_MODE='test';
  process.env.RAZORPAY_KEY_ID='rzp_test_fixture';
  process.env.RAZORPAY_KEY_SECRET='fixture';
  process.env.NOWPAYMENTS_API_KEY='fixture';
  let response;
  const network=t.mock.method(globalThis,'fetch',async()=>Response.json(response));
  for(const provider of ['razorpay','nowpayments']){
    response=provider==='razorpay'?{id:'plink_fixture',short_url:'https://example.invalid/pay'}:
      {id:'1234',invoice_url:'https://example.invalid/invoice'};
    const id=await createOrder(db,provider,provider);
    const order=db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    assert.equal(await createOrder(db,provider,provider),id);
    const receipt=provider==='razorpay'?{id:'plink_fixture',status:'paid',reference_id:id,currency:'USD',amount_paid:2999}:
      {payment_status:'finished',invoice_id:'1234',order_id:id,price_currency:'usd',price_amount:29.99};
    response={...receipt,reference_id:'someone-else',order_id:'someone-else'};
    assert.equal(await settle(db,order,'123'),false);
    response={...receipt,status:'created',payment_status:'waiting'};
    assert.equal(await settle(db,order,'123'),false);
    assert.equal(expiry(db,provider),0);
    response=receipt;
    assert(await settle(db,order,'123'));
    const until=expiry(db,provider);
    assert(until>Date.now());
    assert(await settle(db,order,'123'));
    assert.equal(expiry(db,provider),until);
    process.env.MOCKCHAT_PAYMENT_MODE='live';
    assert.equal(expiry(db,provider),0);
    process.env.MOCKCHAT_PAYMENT_MODE='test';
  }
  assert(network.mock.callCount()>2);
});
