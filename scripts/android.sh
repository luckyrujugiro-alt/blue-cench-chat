#!/bin/bash
# Builds the Android app without Android Studio. TC holds aapt2, android.jar (API 34), dx.jar and uber-apk-signer.jar.
# KEY is the signing key file. Keep it: updates of the app must be signed with the same key.
set -e; cd "$(dirname "$0")/../android"; TC=${TC:-/tmp/tc}; OUT=${OUT:-../release}; W=$(mktemp -d); mkdir -p "$OUT"
[ -x "$TC/aapt2" ] || { unzip -p "$TC/apktool.jar" prebuilt/linux/aapt2_64 > "$TC/aapt2"; chmod +x "$TC/aapt2"; }
"$TC/aapt2" compile --dir res -o "$W/res.zip"; "$TC/aapt2" link -o "$W/a.apk" -I "$TC/android.jar" --manifest AndroidManifest.xml -A assets --java "$W/gen" "$W/res.zip"
mkdir "$W/c"; javac -nowarn --release 8 -cp "$TC/android.jar" -d "$W/c" $(find src "$W/gen" -name '*.java') 2>&1 | grep -v "^Picked\|^Note\|warning" || true
java -cp "$TC/dx.jar" com.android.dx.command.Main --dex --min-sdk-version=24 --output="$W/classes.dex" "$W/c" 2>&1 | grep -v "^Picked" || true
(cd "$W" && zip -q a.apk classes.dex); [ -f "$KEY" ] || { echo "KEY is not set"; exit 1; }
java -jar "$TC/signer.jar" -a "$W/a.apk" --ks "$KEY" --ksAlias bluecench --ksPass "$KEYPASS" --ksKeyPass "$KEYPASS" --allowResign -o "$W/out" 2>&1 | grep -iE "VERIFY|error|fail|successfully" || true
cp "$W"/out/*.apk "$OUT/BlueCenchChat.apk"; ls -la "$OUT/BlueCenchChat.apk"
