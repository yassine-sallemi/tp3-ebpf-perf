const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createServer } = require('./app');

let stub, api, base, mode;

before(async () => {
  stub = http.createServer((req, res) => {
    if (mode === 'slow') return setTimeout(() => res.end('{}'), 500);
    res.writeHead(mode === 'fail' ? 500 : 200, { 'Content-Type': 'application/json' });
    res.end(mode === 'fail' ? '{"error":"x"}' : '{"item":"SKU-1","qty":2,"unitPrice":10,"total":20}');
  });
  await new Promise((r) => stub.listen(0, r));
  api = createServer({ pricingUrl: `http://127.0.0.1:${stub.address().port}`, timeoutMs: 200 });
  await new Promise((r) => api.listen(0, r));
  base = `http://127.0.0.1:${api.address().port}`;
});

after(() => {
  api.close();
  stub.close();
});

const order = (body) =>
  fetch(`${base}/order`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });

test('201 with total from pricing-engine', async () => {
  mode = 'ok';
  const res = await order('{"item":"SKU-1","qty":2}');
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.total, 20);
  assert.ok(body.orderId);
});

test('400 on invalid body', async () => {
  assert.equal((await order('{"item":"SKU-1"}')).status, 400);
  assert.equal((await order('nope')).status, 400);
});

test('502 when pricing-engine fails', async () => {
  mode = 'fail';
  const res = await order('{"item":"SKU-1","qty":2}');
  assert.equal(res.status, 502);
  assert.equal((await res.json()).upstream, 500);
});

test('502 when pricing-engine times out', async () => {
  mode = 'slow';
  const res = await order('{"item":"SKU-1","qty":2}');
  assert.equal(res.status, 502);
  assert.equal((await res.json()).upstream, 0);
});
