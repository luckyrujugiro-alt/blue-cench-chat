#!/bin/bash
# Builds the Windows and Linux apps. Needs: npm i -g @electron/packager (or EP=path to it). Output goes to $OUT.
set -e; cd "$(dirname "$0")/.."; ROOT=$PWD; OUT=${OUT:-$ROOT/release}; EP=${EP:-npx @electron/packager}; V=45.8.2; S=$(mktemp -d); mkdir -p "$OUT"
cp -r server migrations dist desktop apps package.json package-lock.json "$S/"; mkdir -p "$S/client"; cp client/icon-512.png "$S/client/"; rm -f "$S/desktop/btbridge.c"
(cd "$S" && npm ci --omit=dev --no-audit --no-fund --silent && node -e "const p=require('./package.json');p.main='desktop/main.mjs';p.productName='Blue Cench';delete p.devDependencies;delete p.scripts;require('fs').writeFileSync('package.json',JSON.stringify(p))")
find "$S/node_modules" \( -name '*.map' -o -name '*.md' -o -name '*.d.ts' -o -name '*.d.cts' -o -name '*.d.mts' \) -delete
for P in ${PLATFORMS:-linux win32}; do
  $EP "$S" "Blue Cench" --platform=$P --arch=x64 --electron-version=$V --out="$OUT" --overwrite --no-prune --no-asar --icon="$ROOT/desktop/icon" --executable-name="$([ $P = win32 ] && echo 'Blue Cench' || echo blue-cench)" --win32metadata.CompanyName="Blue Cench" --win32metadata.FileDescription="Blue Cench"
  A="$OUT/Blue Cench-$P-x64"; rm -f "$A/resources/app/desktop/bin/$([ $P = win32 ] && echo btbridge || echo btbridge.exe)"; find "$A/locales" -name '*.pak' ! -name 'en-US.pak' ! -name 'fr.pak' ! -name 'sw.pak' -delete
done
