import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.BASE_URL || 'http://localhost:30080';
const RATE = Number(__ENV.RATE || 50);
const DURATION = __ENV.DURATION || '3m';

const profiles = {
  constant: {
    executor: 'constant-arrival-rate',
    rate: RATE,
    timeUnit: '1s',
    duration: DURATION,
    preAllocatedVUs: 50,
    maxVUs: 400,
  },
  ramp: {
    executor: 'ramping-arrival-rate',
    startRate: 10,
    timeUnit: '1s',
    preAllocatedVUs: 100,
    maxVUs: 1500,
    stages: [
      { target: 150, duration: __ENV.RAMP || '5m' },
      { target: 150, duration: '1m' },
    ],
  },
};

export const options = {
  scenarios: { orders: profiles[__ENV.PROFILE || 'constant'] },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  const body = JSON.stringify({ item: `SKU-${1 + Math.floor(Math.random() * 50)}`, qty: 1 + Math.floor(Math.random() * 5) });
  const res = http.post(`${BASE}/order`, body, { headers: { 'Content-Type': 'application/json' }, timeout: '10s' });
  check(res, { 'status 201': (r) => r.status === 201 });
}
