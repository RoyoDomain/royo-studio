#!/bin/bash
# Builds Royo_Studio.apk from the web build. Run from the android folder.
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
(cd .. && node build.mjs)
mkdir -p assets
cp ../out/Royo_Steel_Studio.html assets/index.html
rm -rf build; mkdir -p build/gen build/obj build/dex
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$JAR"
javac -nowarn -encoding utf-8 -source 8 -target 8 -bootclasspath "$JAR" -d build/obj src/com/royo/studio/*.java build/gen/com/royo/studio/R.java
dalvik-exchange --dex --min-sdk-version=26 --output=build/dex/classes.dex build/obj
aapt package -f -M AndroidManifest.xml -S res -A assets -I "$JAR" -0 arsc -F build/base.apk
(cd build/dex && aapt add ../base.apk classes.dex >/dev/null)
zipalign -f -p 4 build/base.apk build/aligned.apk
apksigner sign --ks keys/royo-studio.keystore --ks-key-alias royo --ks-pass "file:keys/password.txt" --out build/Royo_Studio.apk build/aligned.apk
apksigner verify --verbose build/Royo_Studio.apk
ls -l build/Royo_Studio.apk
