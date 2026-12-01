# FinTrack Kubernetes Deployment (Minikube / k3s)

This directory contains raw Kubernetes manifests (`infra/k8s/`) and a parameterized Helm chart (`infra/helm/fintrack/`).

- Only `frontend` (`/`) and `gateway` (`/api`, `/socket.io`, `/health`) are exposed via `Ingress`.
- `auth-service`, `transaction-service`, `notification-service`, `mongodb`, `rabbitmq`, and `redis` remain internal `ClusterIP` services.

## Local Run with Minikube

```bash
minikube start --cpus=4 --memory=4096
minikube addons enable ingress
minikube addons enable metrics-server

# Load locally built images into Minikube without pulling from GHCR
eval $(minikube docker-env)
docker compose build

kubectl apply -f infra/k8s/00-namespace.yaml
kubectl apply -f infra/k8s/01-configmap.yaml
kubectl apply -f infra/k8s/02-secrets.example.yaml
kubectl apply -f infra/k8s/03-infra.yaml
kubectl apply -f infra/k8s/04-services.yaml
kubectl apply -f infra/k8s/05-ingress.yaml

kubectl get pods -n fintrack
```

Add `127.0.0.1 fintrack.local` to `/etc/hosts` and run `minikube tunnel`, then open `http://fintrack.local`.

## Deploying with Helm

```bash
helm upgrade --install fintrack ./infra/helm/fintrack \
  --namespace fintrack \
  --create-namespace \
  --set secrets.jwtAccessSecret="replace-with-strong-secret" \
  --set secrets.jwtRefreshSecret="replace-with-strong-secret"
```
