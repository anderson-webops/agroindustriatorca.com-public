#!/usr/bin/env bash
set -euo pipefail

test "${GITHUB_ACTIONS:-}" = true
test "$(uname -s)" = Linux
container=${TORCA_FIXTURE_CONTAINER:?Pass the unique synthetic CI container name}
[[ "$container" =~ ^torca-artifact-fixture-[0-9]+-[0-9]+$ ]]
root=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
cd -- "$root"
settings=$(node --input-type=module -e '
import { validateArtifactMongoUri } from "./scripts/artifact-fixtures.mjs";
const uri = validateArtifactMongoUri(process.env.TORCA_ARTIFACT_MONGODB_URI);
const credentials = [uri.username, uri.password];
uri.port = "27017";
uri.pathname = "/admin";
uri.searchParams.delete("replicaSet");
uri.searchParams.set("serverSelectionTimeoutMS", "1000");
uri.searchParams.set("connectTimeoutMS", "1000");
process.stdout.write([...credentials, uri.toString()].join("\n"));
')
readarray -t fixture_settings <<< "$settings"
if docker container inspect "$container" >/dev/null 2>&1; then
  echo "The requested CI fixture already exists; reconcile it before retrying." >&2
  exit 1
fi

created=false
cleanup() {
  if [[ "$created" == true ]]; then
    docker logs --tail 40 "$container" >&2 || true
    docker container rm --force "$container" >/dev/null
  fi
}
trap cleanup EXIT

docker run --detach --name "$container" \
  --label torca.scope=synthetic-ci-fixture \
  --publish 127.0.0.1:27018:27017 \
  --tmpfs /fixture:rw,noexec,nosuid,size=64k \
  --env "MONGO_INITDB_ROOT_USERNAME=${fixture_settings[0]}" \
  --env "MONGO_INITDB_ROOT_PASSWORD=${fixture_settings[1]}" \
  --entrypoint /bin/bash \
  mongo:9.0.4@sha256:dc28ed5a9d0fc616903c3f463bb1e53b92b49f441721b91926e87d90bf957ce8 \
  -c 'set -euo pipefail; umask 077; head -c 756 /dev/urandom | base64 > /fixture/keyfile; chown mongodb:mongodb /fixture/keyfile; exec /usr/local/bin/docker-entrypoint.sh mongod --replSet fixture --bind_ip_all --keyFile /fixture/keyfile' \
  >/dev/null
created=true

mongo() {
  docker exec "$container" mongosh --quiet \
    "${fixture_settings[2]}" \
    --eval "$1"
}

ready=false
for attempt in {1..60}; do
  if mongo 'try { rs.status(); } catch (error) { if (error.code !== 94) throw error; rs.initiate({ _id: "fixture", members: [{ _id: 0, host: "127.0.0.1:27017" }] }); } if (!db.hello().isWritablePrimary) quit(1);' >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  echo "The synthetic database did not become primary after $attempt readiness polls." >&2
  exit 1
fi
mongo '
db.adminCommand({ setFeatureCompatibilityVersion: "8.0", confirm: true });
const state = rs.status();
const compatibility = db.adminCommand({ getParameter: 1, featureCompatibilityVersion: 1 });
if (state.set !== "fixture" || !db.hello().isWritablePrimary || compatibility.featureCompatibilityVersion.version !== "8.0") quit(1);
print("Authenticated synthetic MongoDB 9 fixture is ready at the reviewed FCV 8.0.");
'
created=false
trap - EXIT
