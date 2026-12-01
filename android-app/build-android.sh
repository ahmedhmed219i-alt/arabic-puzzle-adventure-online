#!/usr/bin/env bash
set -euo pipefail
npm install
if [ ! -d android ]; then npx cap add android; fi
npx cap sync android
echo "
تم تجهيز مشروع Android. افتح Android Studio بالأمر: npx cap open android"
echo "لبناء APK من الطرفية بعد إعداد Android SDK: cd android && ./gradlew assembleDebug"
