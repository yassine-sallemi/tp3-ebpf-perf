#!/usr/bin/env bash
# usage: tools/results.sh <scenario> <start_epoch> <end_epoch>   -> results/<scenario>.json
set -euo pipefail
cd "$(dirname "$0")/.."
scenario=$1; start=$2; end=$3
PROM=${PROM:-http://localhost:30090}
win="$(( end - start ))s"
F='k8s_namespace_name="perf-lab",http_route!="/healthz"'
S=http_server_request_duration_seconds
C=http_client_request_duration_seconds

query() {
  curl -s --get "$PROM/api/v1/query" --data-urlencode "query=$1" --data-urlencode "time=$end" \
    | jq '[.data.result[] | {key: (.metric.service_name // "all"), value: (.value[1] | tonumber)}] | from_entries'
}

rate() { echo "sum by (service_name) (rate(${1}{${2}}[$win]))"; }
q() { echo "1000 * histogram_quantile($1, sum by (le, service_name) (rate(${S}_bucket{$F}[$win])))"; }

jq -n \
  --arg scenario "$scenario" --arg window "$win" \
  --argjson rps  "$(query "$(rate ${S}_count "$F")")" \
  --argjson mean "$(query "1000 * $(rate ${S}_sum "$F") / $(rate ${S}_count "$F")")" \
  --argjson p50  "$(query "$(q 0.50)")" \
  --argjson p95  "$(query "$(q 0.95)")" \
  --argjson p99  "$(query "$(q 0.99)")" \
  --argjson err  "$(query "100 * $(rate ${S}_count "$F,http_response_status_code=~\"5..\"") / $(rate ${S}_count "$F")")" \
  --argjson cli  "$(query "1000 * $(rate ${C}_sum 'k8s_namespace_name="perf-lab"') / $(rate ${C}_count 'k8s_namespace_name="perf-lab"')")" \
  '{scenario: $scenario, window: $window,
    server: {rps: $rps, mean_ms: $mean, p50_ms: $p50, p95_ms: $p95, p99_ms: $p99, error_pct: $err},
    decomposition: {server_A_ms: $mean["order-api"], client_A_to_B_ms: $cli["order-api"],
                    internal_A_ms: ($mean["order-api"] - $cli["order-api"]), server_B_ms: $mean["pricing-engine"]}}' \
  | tee "results/$scenario.json"
