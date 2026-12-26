#!/bin/sh
# Creates the namespace the workers use, once the server answers.
set -eu

attempt=1
until temporal operator namespace describe -n default --address "$TEMPORAL_ADDRESS" > /dev/null 2>&1 \
  || temporal operator namespace create -n default --retention 72h --address "$TEMPORAL_ADDRESS"; do
  [ "$attempt" -lt 30 ] || { echo "Temporal did not accept the namespace" >&2; exit 1; }
  attempt=$((attempt + 1))
  sleep 3
done
