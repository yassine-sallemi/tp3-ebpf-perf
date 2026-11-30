const ds = { type: 'prometheus', uid: 'prometheus' };
const NS = 'k8s_namespace_name="perf-lab"';
const SRV = `http_server_request_duration_seconds`;
const CLI = `http_client_request_duration_seconds`;
const F = `${NS},http_route!="/healthz"`;
const W = '[1m]';

const q = (expr, legendFormat, refId) => ({ datasource: ds, expr, legendFormat, refId, range: true });
const quantile = (p) =>
  q(`histogram_quantile(${p}, sum by (le, service_name) (rate(${SRV}_bucket{${F}}${W}))) * 1000`, `{{service_name}} p${p * 100}`, `p${p * 100}`);
const meanSrv = (svc) => `sum(rate(${SRV}_sum{${F},service_name="${svc}"}${W})) / sum(rate(${SRV}_count{${F},service_name="${svc}"}${W})) * 1000`;
const meanCli = `sum(rate(${CLI}_sum{${NS},service_name="order-api"}${W})) / sum(rate(${CLI}_count{${NS},service_name="order-api"}${W})) * 1000`;

let id = 0;
const panel = (title, targets, unit, gridPos, extra = {}) => ({
  id: ++id,
  type: 'timeseries',
  title,
  datasource: ds,
  gridPos,
  targets,
  fieldConfig: { defaults: { unit, custom: { lineWidth: 2, fillOpacity: 0, showPoints: 'never' } }, overrides: [] },
  options: { legend: { displayMode: 'table', placement: 'right', calcs: ['mean', 'max', 'lastNotNull'] }, tooltip: { mode: 'multi' } },
  ...extra,
});

const dashboard = {
  uid: 'perf-lab-red',
  title: 'perf-lab RED (Beyla eBPF)',
  tags: ['ebpf', 'beyla', 'red'],
  timezone: 'browser',
  refresh: '5s',
  schemaVersion: 39,
  time: { from: 'now-15m', to: 'now' },
  panels: [
    panel('Rate (req/s)', [q(`sum by (service_name) (rate(${SRV}_count{${F}}${W}))`, '{{service_name}}', 'A')], 'reqps', { x: 0, y: 0, w: 12, h: 8 }),
    panel('Errors (% 5xx)', [
      q(`100 * sum by (service_name) (rate(${SRV}_count{${F},http_response_status_code=~"5.."}${W})) / sum by (service_name) (rate(${SRV}_count{${F}}${W}))`, '{{service_name}}', 'A'),
    ], 'percent', { x: 12, y: 0, w: 12, h: 8 }),
    panel('Latency p50 / p95 / p99 (ms)', [quantile(0.5), quantile(0.95), quantile(0.99)], 'ms', { x: 0, y: 8, w: 12, h: 9 }),
    panel('Mean latency (ms)', [
      q(`sum by (service_name) (rate(${SRV}_sum{${F}}${W})) / sum by (service_name) (rate(${SRV}_count{${F}}${W})) * 1000`, '{{service_name}} mean', 'A'),
    ], 'ms', { x: 12, y: 8, w: 12, h: 9 }),
    panel('Decomposition order-api (ms): T_interne = T_serveur(A) - T_client(A→B)', [
      q(meanSrv('order-api'), 'T_serveur(A)', 'A'),
      q(meanCli, 'T_client(A→B)', 'B'),
      q(`(${meanSrv('order-api')}) - (${meanCli})`, 'T_interne(A)', 'C'),
    ], 'ms', { x: 0, y: 17, w: 12, h: 9 }),
    panel('pricing-engine CPU (cores) & throttling', [
      q(`sum(rate(container_cpu_usage_seconds_total{namespace="perf-lab",container="pricing-engine"}${W}))`, 'CPU used', 'A'),
      q(`max(kube_pod_container_resource_limits{namespace="perf-lab",container="pricing-engine",resource="cpu"})`, 'CPU limit', 'B'),
      q(`sum(rate(container_cpu_cfs_throttled_periods_total{namespace="perf-lab",container="pricing-engine"}${W})) / sum(rate(container_cpu_cfs_periods_total{namespace="perf-lab",container="pricing-engine"}${W}))`, 'throttled ratio', 'C'),
    ], 'short', { x: 12, y: 17, w: 12, h: 9 }),
    panel('Little: requests in flight on pricing-engine (L = λ × W)', [
      q(`sum(rate(${SRV}_count{${F},service_name="pricing-engine"}${W})) * sum(rate(${SRV}_sum{${F},service_name="pricing-engine"}${W})) / sum(rate(${SRV}_count{${F},service_name="pricing-engine"}${W}))`, 'L (pricing-engine)', 'A'),
    ], 'short', { x: 0, y: 26, w: 24, h: 8 }),
  ],
};

process.stdout.write(JSON.stringify(dashboard, null, 2) + '\n');
