const http = require('node:http');
const { randomUUID } = require('node:crypto');

const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });

function getPrice(baseUrl, item, qty, timeoutMs) {
  const url = `${baseUrl}/price?item=${encodeURIComponent(item)}&qty=${qty}`;
  return new Promise((resolve) => {
    const req = http.get(url, { agent, timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(body) });
        } catch {
          resolve({ status: res.statusCode, body: null });
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolve({ status: 0, body: null }));
  });
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(null);
      }
    });
  });
}

function createServer({ pricingUrl, timeoutMs = 2000 }) {
  return http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') return send(res, 200, { status: 'ok' });
    if (req.method !== 'POST' || req.url !== '/order') return send(res, 404, { error: 'not found' });

    const order = await readJson(req);
    const qty = Number(order?.qty);
    if (!order?.item || !Number.isInteger(qty) || qty < 1) {
      return send(res, 400, { error: 'item and qty (integer >= 1) required' });
    }

    const price = await getPrice(pricingUrl, order.item, qty, timeoutMs);
    if (price.status !== 200 || !price.body) {
      return send(res, 502, { error: 'pricing-engine unavailable', upstream: price.status });
    }
    send(res, 201, { orderId: randomUUID(), item: order.item, qty, total: price.body.total });
  });
}

module.exports = { createServer };
