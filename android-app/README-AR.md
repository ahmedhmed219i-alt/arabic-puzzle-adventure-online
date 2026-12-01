# Arabic Puzzle Adventure – Android APK

هذه حزمة تحويل اللعبة إلى تطبيق Android باستخدام Capacitor. ملفات اللعبة الفردية والأسئلة والأصول موجودة محليًا داخل `www`، لذلك تعمل اللعبة الفردية بدون إنترنت بعد تثبيت التطبيق. اللعب الجماعي يتصل بسيرفر Cloudflare عبر HTTPS/WSS ويحتاج إنترنت.

## إنشاء APK على GitHub Codespaces أو جهاز عليه Android Studio

المتطلبات: Node.js 20+، Java JDK 17، Android SDK (Platform/Build Tools المناسبة) وAndroid Studio عند البناء محليًا.

```bash
npm install
npx cap add android
npx cap sync android
```

ثم افتح مجلد Android في Android Studio:

```bash
npx cap open android
```

في Android Studio اختر **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

أو بعد تثبيت Android SDK وتهيئة `ANDROID_HOME` وGradle wrapper:

```bash
cd android
./gradlew assembleDebug
```

مسار APK التجريبي الناتج عادةً:
`android/app/build/outputs/apk/debug/app-debug.apk`

## ملاحظات مهمة

- اللعب الفردي وأسئلة `questions.js` والرسومات مضمّنة داخل التطبيق محليًا. لا يحتاج الإنترنت لتشغيل اللعب الفردي.
- تم ضبط `multiplayer.js` ليتصل دائمًا بعنوان Cloudflare المنشور باستخدام HTTPS وWSS، لأن عنوان `capacitor://localhost` لا يمثل سيرفر اللعبة. الأونلاين يحتاج اتصال إنترنت.
- خط Cairo من Google أزيل من الاعتماد الإجباري حتى لا يؤثر غياب الإنترنت على تشغيل التطبيق؛ سيستخدم المتصفح خطًا عربيًا محليًا مناسبًا.
- هذه الحزمة مشروع جاهز للبناء، وليست ملف APK مبنيًا بالفعل؛ يتطلب إخراج APK وجود Android SDK/Gradle أثناء البناء.
- لتحديث اللعبة لاحقًا: حدّث ملفات `www` ثم نفّذ `npx cap sync android` قبل إعادة البناء.
