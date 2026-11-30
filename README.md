# TP3 – Performances d'une chaîne de microservices avec eBPF

k6 → **order-api** (Node.js, `POST /order`) → **pricing-engine** (Go, `GET /price`) sur kind.
Métriques RED collectées uniquement par eBPF (Grafana Beyla), stockées dans Prometheus, affichées dans Grafana.

| Dossier | Contenu |
|---|---|
| `order-api/`, `pricing-engine/` | services (aucun SDK d'observabilité) + tests + Dockerfile |
| `k8s/` | cluster kind, manifests, valeurs Helm kube-prometheus-stack et Beyla, ConfigMap du dashboard |
| `k6/load.js` | charge constante (50 req/s) ou rampe (10 → 150 req/s) |
| `grafana/perf-lab-red.json` | tableau de bord RED (généré par `tools/dashboard.js`) |
| `scenarios/run.sh` | `nominal`, `errors`, `tail`, `saturation` |
| `results/` | résultats k6 et Prometheus de chaque scénario |

## Lancer

```bash
docker build -t pricing-engine:v2 pricing-engine && docker build -t order-api:v1 order-api
kind create cluster --config k8s/kind-config.yaml
kind load docker-image pricing-engine:v2 order-api:v1 --name perf-lab
kubectl apply -f k8s/apps.yaml

helm upgrade --install kps prometheus-community/kube-prometheus-stack -n monitoring --create-namespace -f k8s/kps-values.yaml
helm upgrade --install beyla grafana/beyla --version 1.16.21 -n beyla --create-namespace -f k8s/beyla-values.yaml
kubectl apply -f k8s/dashboard-cm.yaml

scenarios/run.sh nominal     # puis errors, tail, saturation
```

Grafana : http://localhost:30300 (admin / admin) · Prometheus : http://localhost:30090

## Variables d'environnement de pricing-engine

| Variable | Effet |
|---|---|
| `CPU_WORK_MS` | CPU consommé par requête |
| `BASE_LATENCY_MS` | latence de chaque requête |
| `SLOW_RATE`, `SLOW_LATENCY_MS` | part des requêtes lentes et leur latence |
| `ERROR_RATE` | part des requêtes en HTTP 500 |
