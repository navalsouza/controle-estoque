#!/bin/sh
set -eu
mkdir -p dist/preview dist/migration
cp preview/index.html preview/app.js dist/preview/
for name in legacy fifo; do cp "migration/$name.js" dist/migration/; done
printf '/ /preview/ 302\n' > dist/_redirects
