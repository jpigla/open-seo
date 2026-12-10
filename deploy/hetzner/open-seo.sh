#!/usr/bin/env bash
set -euo pipefail

pod=open-seo-hetzner
label=io.open-seo.hetzner
app=ghcr.io/every-app/open-seo-standalone@sha256:b24fa325a8b9328ddfba501345e547836ed62d1b2878931813029cca4e0fd33c
storage=docker.io/rustfs/rustfs@sha256:9ca9559533b537d10482fe923288b676ad08f92a7069d9a17327fbae3cab688b
web=docker.io/library/nginx@sha256:caf4e1e032a20f9c3c5e28fc7f25ffd768ad8677b4975c54193075997b3a97e3
state=/srv/apps/open-seo/data
port=18446

cleanup() {
  local status=0 owner pod_id members service name container_id grace
  podman pod exists "$pod" || status=$?
  case "$status" in
    0) ;;
    1) return 0 ;;
    *) return "$status" ;;
  esac
  read -r owner pod_id <<< "$(podman pod inspect --format \
    '{{index .Labels "io.open-seo.hetzner"}} {{.ID}}' "$pod")"
  if [[ "$owner" != 1 || -z "$pod_id" ]]; then
    echo "Refusing to remove unmanaged pod $pod" >&2
    return 1
  fi
  members=$(podman ps --all --filter "pod=$pod_id" --no-trunc --format '{{.Names}} {{.ID}}')
  # If starting a container failed on a name collision, never stop the
  # container that owns that name outside this pod.
  for service in web crawl init runtime storage; do
    case "$service" in
      runtime) grace=60 ;;
      storage) grace=30 ;;
      *) grace=10 ;;
    esac
    while read -r name container_id; do
      if [[ "$name" == "$pod-$service" && -n "$container_id" ]]; then
        podman stop --ignore --time "$grace" "$container_id" ||
          echo "Could not stop $name cleanly" >&2
      fi
    done <<< "$members"
  done
  podman pod stop --time 10 "$pod_id" ||
    echo 'Could not stop the OpenSEO pod cleanly' >&2
  podman pod rm "$pod_id"
}

if [[ ${1:-} == cleanup ]]; then
  cleanup
  exit
fi
if [[ ${1:-} != run ]]; then
  echo "Usage: $0 run|cleanup (managed by systemd)" >&2
  exit 2
fi

if [[ ! ${STORAGE_ACCESS_KEY:-} =~ ^[a-zA-Z0-9]{16,64}$ ||
      ! ${STORAGE_SECRET_KEY:-} =~ ^[a-fA-F0-9]{64}$ ]]; then
  echo 'Set STORAGE_ACCESS_KEY (16–64 alphanumerics) and STORAGE_SECRET_KEY (64 hex characters).' >&2
  exit 2
fi
[[ $(getconf PAGESIZE) == 4096 ]] || { echo 'celld requires a 4 KiB page size' >&2; exit 2; }
mode=${OPENSEO_DEPLOY_MODE:-password}
network=(--network slirp4netns:allow_host_loopback=false)
if [[ "$mode" == everyapp ]]; then
  if [[ ! ${OPENSEO_IMAGE:-} =~ ^([^[:space:]]+@)?sha256:[a-f0-9]{64}$ ||
        ! ${OPENSEO_APP_IP:-} =~ ^[0-9]+(\.[0-9]+){3}$ ||
        ! ${GATEWAY_URL:-} =~ ^https://[a-z0-9][a-z0-9.-]+$ ||
        ! -s config/everyapp/provider-token || ! -s config/everyapp/identity-public.pem ]]; then
    echo 'EveryApp requires OPENSEO_IMAGE by digest or image ID, OPENSEO_APP_IP, GATEWAY_URL and config/everyapp files.' >&2
    exit 2
  fi
  app=$OPENSEO_IMAGE
  network=(--network "ard-app-openseo:ip=$OPENSEO_APP_IP" --network ard-openseo-egress)
elif [[ "$mode" != password ]]; then
  echo "Unsupported deployment mode" >&2
  exit 2
fi
# Pull out of band so normal restarts do not depend on registry availability.
for image in "$app" "$storage" "$web"; do
  podman image exists "$image" || { echo "Missing local image: $image" >&2; exit 2; }
done

umask 077
mkdir -p "$state"/{storage,runtime,config,web-config}
export RUSTFS_ACCESS_KEY=$STORAGE_ACCESS_KEY RUSTFS_SECRET_KEY=$STORAGE_SECRET_KEY
export AWS_ACCESS_KEY_ID=$STORAGE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$STORAGE_SECRET_KEY
export AUTH_MODE=$mode BETTER_AUTH_URL="http://localhost:$port"
runtime_flags=()
crawl_flags=(-v "$state/config/secrets.json:/config/secrets.json:ro")
everyapp_settings=()
if [[ "$mode" == everyapp ]]; then
  export GATEWAY_URL BETTER_AUTH_URL="https://openseo.${GATEWAY_URL#https://}"
  runtime_flags=(--env OPENSEO_RUNTIME_LISTEN=127.0.0.1:8080)
  crawl_flags=(--env OPENSEO_CRAWL_LISTEN=127.0.0.1 --env OPENSEO_CRAWL_SECRET_FILE=/crawl-secret
    -v "$state/config/crawl-secret:/crawl-secret:ro")
  everyapp_settings=(--env GATEWAY_URL -v "$PWD/config/everyapp:/everyapp:ro,U")
fi

podman pod create --name "$pod" --label "$label=1" \
  "${network[@]}" --cpus=2 \
  --add-host runtime:127.0.0.1 --add-host crawl-gateway:127.0.0.1 \
  --publish "127.0.0.1:$port:80" >/dev/null

common=(--pod "$pod" --pull=never --security-opt=no-new-privileges
  --log-driver=journald --pids-limit=256)
s3=(--env AWS_ACCESS_KEY_ID --env AWS_SECRET_ACCESS_KEY --env AWS_REGION=us-east-1
  --env S3_ENDPOINT=http://127.0.0.1:9000 --env CELLD_BUCKET=openseo)

# Pass secret names rather than their values to Podman.
podman run -d --name "$pod-storage" "${common[@]}" --memory=1g \
  --env RUSTFS_ACCESS_KEY --env RUSTFS_SECRET_KEY \
  --env RUSTFS_ADDRESS=127.0.0.1:9000 --env RUSTFS_CONSOLE_ENABLE=false \
  -v "$state/storage:/data:U" "$storage" >/dev/null
storage_healthy() {
  timeout -k 2 5 podman exec "$pod-storage" curl -fsS --max-time 2 http://127.0.0.1:9000/health >/dev/null 2>&1
}

for ((attempt=1; ; attempt++)); do
  if storage_healthy; then
    break
  fi
  (( attempt < 30 )) || { echo 'RustFS did not become ready' >&2; exit 1; }
  sleep 2
done

podman run -d --name "$pod-runtime" "${common[@]}" "${s3[@]}" ${runtime_flags[@]+"${runtime_flags[@]}"} --memory=2g \
  --env CELLD_MAX_RSS_MB=1536 --env CELLD_MAX_RESIDENT_CELLS=64 \
  --env CELLD_V8_HEAP_LIMIT_MB=256 --env CELLD_MAX_REQUEST_BODY_BYTES=33554432 \
  --env RUST_LOG=warn,cell_console=info \
  -v "$state/runtime:/data:U" -v "$state/config:/config:ro,U" "$app" >/dev/null

optional_settings=(OPENROUTER_MODEL CRAWLER_ACCESS_SECRET OPENSEO_PUBLIC_REPORTS OPENSEO_PUBLIC_REPORT_GENERATION)
if [[ "$mode" == password ]]; then
  optional_settings+=(DATAFORSEO_API_KEY TREG_API_TOKEN CONTEXT_API_KEY OPENROUTER_API_KEY
    OPENROUTER_BASE_URL GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_MAPS_API_KEY)
fi
providers=()
for key in "${optional_settings[@]}"; do providers+=(--env "$key"); done
podman run -d --name "$pod-init" "${common[@]}" "${s3[@]}" "${providers[@]}" --memory=768m \
  --env AUTH_MODE --env BETTER_AUTH_URL ${everyapp_settings[@]+"${everyapp_settings[@]}"} \
  -v "$state/config:/config:U" -v "$state/web-config:/web-config:U" \
  "$app" sh /opt/standalone/init.sh >/dev/null
if ! init_status=$(timeout -k 5 360 podman wait "$pod-init") || [[ "$init_status" != 0 ]]; then
  echo "OpenSEO init failed. See podman logs $pod-init or the journal." >&2
  exit 1
fi

# Require a closed first-account endpoint before opening the web frontend.
# The REST check also avoids replaying the operator command on restarts.
signup_status() {
  timeout -k 2 8 podman exec "$pod-runtime" node -e '
    fetch("http://127.0.0.1:8080/api/sign-up-status", {
      redirect: "error", signal: AbortSignal.timeout(5000)
    }).then(async (response) => {
      if (!response.ok) throw new Error("account status HTTP " + response.status);
      const { firstAccount } = await response.json();
      if (typeof firstAccount !== "boolean") throw new Error("invalid account status");
      console.log(firstAccount ? "open" : "closed");
    }).catch((error) => { console.error(error.message); process.exitCode = 1; });
  '
}
if [[ "$mode" == password ]]; then
  case "$(signup_status)" in
    open)
      if [[ -z ${OPENSEO_BOOTSTRAP_EMAIL:-} || ! -s config/bootstrap-password ]]; then
        echo 'Set OPENSEO_BOOTSTRAP_EMAIL and config/bootstrap-password before first start.' >&2
        exit 1
      fi
      timeout -k 5 30 podman exec -i "$pod-runtime" node /opt/standalone/admin.mjs \
        create-user "$OPENSEO_BOOTSTRAP_EMAIL" 'OpenSEO Admin' < config/bootstrap-password
      [[ $(signup_status) == closed ]] || { echo 'First-account registration is still open' >&2; exit 1; }
      ;;
    closed) ;;
    *) echo 'Could not verify first-account status; not starting nginx.' >&2; exit 1 ;;
  esac
fi

podman run -d --name "$pod-crawl" "${common[@]}" "${crawl_flags[@]}" --memory=384m \
  "$app" node /opt/standalone/crawl-gateway.mjs >/dev/null
podman run -d --name "$pod-web" "${common[@]}" --memory=256m \
  -v "$state/web-config:/etc/nginx/conf.d:ro" "$web" >/dev/null

healthy() {
  local code
  code=$(curl -sS --noproxy '*' --max-time 5 -o /dev/null -w '%{http_code}' \
    "http://localhost:$port/api/health") || return 1
  if [[ "$mode" == everyapp ]]; then
    [[ "$code" == 401 ]] || return 1
    code=$(timeout -k 2 5 podman exec "$pod-runtime" curl -sS --max-time 2 -o /dev/null -w '%{http_code}' \
      http://127.0.0.1:8080/_openseo/ready) && [[ "$code" == 204 ]] || return 1
  else
    [[ "$code" == 200 ]] || return 1
  fi
  storage_healthy || return 1
  # The private crawl gateway intentionally answers 404 without a secret.
  # Probe liveness without invoking any outbound crawl.
  code=$(timeout -k 2 5 podman exec "$pod-crawl" curl -sS --max-time 2 -o /dev/null -w '%{http_code}' \
    http://127.0.0.1:8090/) && [[ "$code" == 404 ]]
}

for ((attempt=1; ; attempt++)); do
  if healthy; then break; fi
  (( attempt < 12 )) || { echo 'OpenSEO did not become ready through nginx' >&2; exit 1; }
  sleep 2
done
systemd-notify --ready

failures=0
while :; do
  sleep 20
  if healthy; then
    failures=0
  else
    failures=$((failures+1))
    (( failures < 3 )) || { echo 'OpenSEO failed three consecutive health checks' >&2; exit 1; }
  fi
done
