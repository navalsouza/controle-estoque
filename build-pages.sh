#!/bin/sh
set -eu
mkdir -p dist/preview dist/pilot dist/migration
cp preview/index.html preview/app.js dist/preview/
cp pilot/index.html pilot/app.js pilot/config.js dist/pilot/
for name in legacy fifo sync drive cloud-session google-auth; do cp "migration/$name.js" dist/migration/; done
printf '/ /preview/ 302\n' > dist/_redirects
