#!/usr/bin/env bash
set -euo pipefail
export KUBECONFIG="$RUNNER_TEMP/cluster-config"
umask 077
printf '%s' "$KUBE" | base64 -d > "$KUBECONFIG"
k() { kubectl -n "$KUBE_NAMESPACE" "$@"; }
declare -A previous
changed=()
rollback() {
  trap - ERR
  for component in "${changed[@]}"; do
    k set image "deployment/$component" "$component=${previous[$component]}" || continue
    k rollout status "deployment/$component" --timeout=180s || true
  done
  exit 1
}
trap rollback ERR
for component in backend frontend; do
  old=$(k get deployment "$component" -o json | jq -er --arg name "$component" '.spec.template.spec.containers[] | select(.name==$name) | .image')
  previous[$component]=$old
  image="$REGISTRY/$IMAGE_PREFIX-$component:$GITHUB_SHA"
  if [[ $image != "$old" ]]; then
    k set image "deployment/$component" "$component=$image"
    changed=("$component" "${changed[@]}")
  fi
  k rollout status "deployment/$component" --timeout=240s
done
curl -fsS --max-time 20 --retry 4 "$VITE_API_URL/health" | jq -e '.status == "ok"'
for page in / /ride/ /companion/ /about; do
  curl -fsSL --max-time 20 --retry 4 "${VITE_API_URL%/api/v1}$page" -o /dev/null
done
