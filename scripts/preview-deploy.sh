#!/usr/bin/env bash
# Creates, updates or removes a PR's preview environment in Dokploy: one
# Docker-image application (the image ci pushed as pr-<n>) with a domain, and
# its own Postgres, both on the preview server. Called from preview-image.yml.
#
#   scripts/preview-deploy.sh up   <pr-number> <image-tag>
#   scripts/preview-deploy.sh down <pr-number>
#
# Environment (all required for `up`, the first four for `down`):
#   DOKPLOY_URL                  https://<dokploy host>, no trailing slash
#   DOKPLOY_API_KEY              API key (Dokploy > Settings > Profile)
#   DOKPLOY_ENVIRONMENT_ID       the environment the previews live in
#   DOKPLOY_PREVIEW_SERVER_ID    the remote server previews run on
#   PREVIEW_DOMAIN               e.g. beta.juggle.ch; a PR is pr-<n>.<domain>
#   PREVIEW_DB_PASSWORD          password for every preview database
#   GHCR_USER, GHCR_TOKEN        read:packages credentials to pull the image
#
# Applications are looked up by name (pr-<n>) in project.all, so a re-run
# updates what exists instead of creating a second copy.
set -euo pipefail

cmd=${1:?usage: preview-deploy.sh up|down <pr> [image]}
pr=${2:?pr number}
app="pr-$pr"
db="pr-$pr-db"

api() { # api METHOD PROCEDURE [json-body | query]
  local method=$1 proc=$2 arg=${3:-}
  if [ "$method" = GET ]; then
    curl -fsS -H "x-api-key: $DOKPLOY_API_KEY" "$DOKPLOY_URL/api/$proc?$arg"
  else
    curl -fsS -X POST -H "x-api-key: $DOKPLOY_API_KEY" -H 'Content-Type: application/json' \
      -d "$arg" "$DOKPLOY_URL/api/$proc"
  fi
}

# find KIND NAME prints the id of the application/postgres with that name in
# the environment, or nothing.
find_id() {
  api GET project.all | jq -r --arg env "$DOKPLOY_ENVIRONMENT_ID" --arg kind "$1" --arg name "$2" '
    [.[].environments[] | select(.environmentId == $env) | .[$kind][]? | select(.name == $name)]
    | first | (.applicationId // .postgresId // empty)'
}

down() {
  local id
  if id=$(find_id applications "$app") && [ -n "$id" ]; then
    api POST application.delete "$(jq -n --arg id "$id" '{applicationId: $id}')" > /dev/null
  fi
  if id=$(find_id postgres "$db") && [ -n "$id" ]; then
    api POST postgres.remove "$(jq -n --arg id "$id" '{postgresId: $id}')" > /dev/null
  fi
  echo "removed preview $app"
}

up() {
  local tag=${1:?image tag} host="$app.$PREVIEW_DOMAIN" image="ghcr.io/${GITHUB_REPOSITORY:?}:$1"

  local pg
  pg=$(find_id postgres "$db")
  if [ -z "$pg" ]; then
    api POST postgres.create "$(jq -n --arg n "$db" --arg pw "$PREVIEW_DB_PASSWORD" \
      --arg env "$DOKPLOY_ENVIRONMENT_ID" --arg srv "$DOKPLOY_PREVIEW_SERVER_ID" \
      '{name: $n, appName: $n, databaseName: "juggle", databaseUser: "juggle",
        databasePassword: $pw, environmentId: $env, serverId: $srv}')" > /dev/null
    pg=$(find_id postgres "$db")
    [ -n "$pg" ] || { echo "postgres $db not found after create" >&2; exit 1; }
    api POST postgres.deploy "$(jq -n --arg id "$pg" '{postgresId: $id}')" > /dev/null
  fi
  # The container hostname on the preview server's network is the database's
  # appName; read it back in case Dokploy changed it.
  local dbhost
  dbhost=$(api GET postgres.one "postgresId=$pg" | jq -r '.appName')
  local dsn="postgres://juggle:$PREVIEW_DB_PASSWORD@$dbhost:5432/juggle?sslmode=disable"

  local id created=0
  id=$(find_id applications "$app")
  if [ -z "$id" ]; then
    api POST application.create "$(jq -n --arg n "$app" --arg env "$DOKPLOY_ENVIRONMENT_ID" \
      --arg srv "$DOKPLOY_PREVIEW_SERVER_ID" \
      '{name: $n, appName: $n, environmentId: $env, serverId: $srv}')" > /dev/null
    id=$(find_id applications "$app")
    [ -n "$id" ] || { echo "application $app not found after create" >&2; exit 1; }
    created=1
  fi

  api POST application.saveDockerProvider "$(jq -n --arg id "$id" --arg img "$image" \
    --arg u "$GHCR_USER" --arg p "$GHCR_TOKEN" \
    '{applicationId: $id, dockerImage: $img, username: $u, password: $p, registryUrl: "ghcr.io"}')" > /dev/null
  api POST application.saveEnvironment "$(jq -n --arg id "$id" --arg dsn "$dsn" \
    '{applicationId: $id, env: ("DATABASE_URL=" + $dsn), buildArgs: null, buildSecrets: null, createEnvFile: true}')" > /dev/null
  if [ "$created" = 1 ]; then
    api POST domain.create "$(jq -n --arg id "$id" --arg h "$host" \
      '{applicationId: $id, host: $h, port: 8080, https: true, certificateType: "letsencrypt"}')" > /dev/null
  fi
  # A new push to the same pr-<n> tag needs a pull, which a redeploy does.
  api POST application.redeploy "$(jq -n --arg id "$id" '{applicationId: $id}')" > /dev/null
  [ -z "${GITHUB_OUTPUT:-}" ] || echo "url=https://$host" >> "$GITHUB_OUTPUT"
  echo "preview: https://$host"
}

case $cmd in
  up) up "${3:?image tag}" ;;
  down) down ;;
  *) echo "usage: preview-deploy.sh up|down <pr> [image]" >&2; exit 2 ;;
esac
