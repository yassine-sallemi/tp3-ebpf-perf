#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
scenario=${1:?usage: scenarios/run.sh nominal|errors|tail|saturation}
NS=perf-lab
DEP=deploy/pricing-engine
constant=(-e PROFILE=constant -e RATE=50 -e DURATION=3m)

case $scenario in
  nominal)    env=(CPU_WORK_MS=1 BASE_LATENCY_MS=15 SLOW_RATE=0 ERROR_RATE=0); limit=0; k6args=("${constant[@]}") ;;
  errors)     env=(CPU_WORK_MS=1 BASE_LATENCY_MS=15 SLOW_RATE=0 ERROR_RATE=0.10); limit=0; k6args=("${constant[@]}") ;;
  tail)       env=(CPU_WORK_MS=1 BASE_LATENCY_MS=15 SLOW_RATE=0.05 SLOW_LATENCY_MS=600 ERROR_RATE=0); limit=0; k6args=("${constant[@]}") ;;
  saturation) env=(CPU_WORK_MS=${SAT_CPU_MS:-1} BASE_LATENCY_MS=15 SLOW_RATE=0 ERROR_RATE=0); limit=100m; k6args=(-e PROFILE=ramp -e RAMP=5m) ;;
  *) echo "unknown scenario $scenario"; exit 1 ;;
esac

kubectl -n $NS set env $DEP "${env[@]}" >/dev/null
if [[ $limit == 0 ]]; then
  kubectl -n $NS patch $DEP --type=json -p='[{"op":"remove","path":"/spec/template/spec/containers/0/resources/limits"}]' >/dev/null 2>&1 || true
else
  kubectl -n $NS set resources $DEP --limits=cpu=$limit >/dev/null
fi
kubectl -n $NS rollout status $DEP --timeout=120s >/dev/null
sleep 20

mkdir -p results
start=$(date +%s)
k6 run --quiet "${k6args[@]}" --summary-export "results/$scenario-k6.json" k6/load.js 2>&1 | tee "results/$scenario-k6.txt" || true
end=$(date +%s)
echo "$start $end" > "results/$scenario.window"
sleep 10
tools/results.sh "$scenario" "$start" "$end"
