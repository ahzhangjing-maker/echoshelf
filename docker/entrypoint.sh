#!/bin/sh
set -eu

if [ "${ECHOSHELF_CORS_PROXY:-1}" != "0" ]; then
  node /app/cors-proxy.mjs &
fi

exec nginx -g 'daemon off;'
