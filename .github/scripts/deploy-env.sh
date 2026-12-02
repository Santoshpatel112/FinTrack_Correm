#!/usr/bin/env bash
set -euo pipefail

ENVIRONMENT_NAME="${1:?Usage: deploy-env.sh <environment-name>}"

trigger_hook() {
  local service_name="$1"
  local hook_url="$2"

  if [ -n "$hook_url" ]; then
    echo "[$ENVIRONMENT_NAME] Triggering deploy hook for $service_name"
    curl -fsSL -X POST "$hook_url"
  else
    echo "[$ENVIRONMENT_NAME] Skipping $service_name deploy hook (not configured)"
  fi
}

trigger_hook "auth-service" "${AUTH_DEPLOY_HOOK:-}"
trigger_hook "transaction-service" "${TRANSACTION_DEPLOY_HOOK:-}"
trigger_hook "notification-service" "${NOTIFICATION_DEPLOY_HOOK:-}"
trigger_hook "gateway" "${GATEWAY_DEPLOY_HOOK:-}"
trigger_hook "frontend" "${FRONTEND_DEPLOY_HOOK:-}"

if [ -n "${GATEWAY_HEALTH_URL:-}" ]; then
  echo "[$ENVIRONMENT_NAME] Verifying gateway health at $GATEWAY_HEALTH_URL"
  for attempt in $(seq 1 12); do
    if curl -fsS "$GATEWAY_HEALTH_URL" >/dev/null; then
      echo "[$ENVIRONMENT_NAME] Gateway health check passed"
      exit 0
    fi
    sleep 10
  done
  echo "[$ENVIRONMENT_NAME] Gateway health check failed after 12 attempts" >&2
  exit 1
fi
