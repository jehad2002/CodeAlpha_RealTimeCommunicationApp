# دليل التشغيل والتسليم — CodeAlpha

## المتطلبات
- Node.js 22 LTS
- Docker Desktop مع Docker Compose (أو PostgreSQL مثبت مسبقاً)
- Git وVS Code
- متصفح حديث. لمشروع Relay يفضل Chrome أو Edge على سطح المكتب.

## Windows / PowerShell
افتح مجلد المشروع الذي يحتوي على package.json في VS Code، ثم افتح Terminal:

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

انسخ القيمة العشوائية الناتجة واستبدل بها JWT_SECRET داخل ملف .env. بالنسبة لمشروع Relay، أنشئ قيمة ثانية مستقلة لـ CHAT_ENCRYPTION_KEY، وفعّل السطر في .env. لا ترفع هذا الملف على GitHub.

شغّل قاعدة البيانات وثبّت المكتبات:
```powershell
docker compose up -d --wait
npm ci
npm run db:generate
npm run db:push
npm run dev
```

افتح http://localhost:5173

إذا كان PostgreSQL مثبتاً عندك بدلاً من Docker، أنشئ قاعدة بيانات فارغة وعدل DATABASE_URL في .env بدلاً من أمر Docker. كل مشروع مستقل، ويستخدم الواجهة على 5173 والخادم على 4000 افتراضياً؛ شغّل مشروعاً واحداً في كل مرة.

## اختبار المشروع
```powershell
npm run build
npm test
```

يفضل استخدام قاعدة بيانات منفصلة للاختبارات. التفاصيل التقنية، خصائص المشروع، سيناريو العرض، وتعليمات النشر موجودة في README.md.

## تسليم التدريب
1. شغّل المشروع وتدرّب على شرحه.
2. أنشئ مستودع GitHub مطابقاً للاسم المذكور في README.
3. ارفع الملفات البرمجية بعد التأكد من أن .env وnode_modules وdist غير مشمولة بالرفع.
4. صوّر فيديو يوضح الواجهة، ربطها بالخادم، قاعدة البيانات، والوظائف الأساسية.
5. استخدم بيانات تجريبية فقط، لا كلمات مرور أو معلومات شخصية في الفيديو.
6. أرسل رابط GitHub والفيديو عبر القنوات التي حددها CodeAlpha.

ملحوظة: هذا المشروع مصدر برمجي لتشغيله وتطويره محلياً، وليس موقعاً منشوراً على الإنترنت تلقائياً.
