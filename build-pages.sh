#!/bin/sh
set -eu
mkdir -p dist/preview dist/pilot dist/migration dist/homologacao dist/interface
cp interface/index.html interface/app.js interface/style.css interface/catalog.js interface/product-images.js interface/product-images-extra.js interface/scanner.js interface/qr-teste.svg interface/photo-client.js interface/photo-drive.js interface/photo-sync.js dist/interface/
python3 interface/extract-image-library.py interface/product-images-pack.zip dist/interface/product-images
mkdir -p dist/interface/product-images/sabores-v1
cp interface/sabores-v1/*.jpg dist/interface/product-images/sabores-v1/
cp homologacao/index.html homologacao/app.js homologacao/sync.js homologacao/drive.js dist/homologacao/
cp server/staging-fixture.js dist/homologacao/fixture.js
cp preview/index.html preview/app.js dist/preview/
cp pilot/index.html pilot/app.js pilot/config.js dist/pilot/
for name in legacy fifo sync drive cloud-session google-auth; do cp "migration/$name.js" dist/migration/; done
mkdir -p dist/production
cp production/index.html production/setup.js production/stock.html production/stock.js production/purchase-nfe.js production/purchase-pdf.js production/purchase-pdf-reader.js production/purchase-pdf-reader.html production/purchase-ocr-reader.js production/purchase-ocr-reader.html production/dashboard.js production/shopping.js production/history.js production/notifications.js production/exports.js production/preferences.js production/push-client.js production/drive-backup.js production/drive-controller.js production/recovery-format.js dist/production/
cp production/manifest.webmanifest production/pwa.js production/pwa-sw.js dist/production/
python3 production/build-pwa-icons.py dist/production
printf '/ /preview/ 302\n' > dist/_redirects
