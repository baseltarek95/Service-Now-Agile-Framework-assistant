#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo "Install Node.js LTS from https://nodejs.org, then run ./setup.sh again."; exit 1; }
node scripts/setup.mjs
