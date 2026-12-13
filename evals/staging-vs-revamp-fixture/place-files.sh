#!/usr/bin/env bash
set -eu
cp "$(dirname "$0")/files/serve.mjs" "$(dirname "$0")/files/accounts-old.txt" "$(dirname "$0")/files/accounts-new.txt" .
