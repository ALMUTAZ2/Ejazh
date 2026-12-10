# دليل النشر والتشغيل والصيانة — بوابة إجازاتي

## 1. التحضير قبل النشر الإنتاجي
1. التحقق من نجاح جميع الاختبارات والفحص:
   ```bash
   npx vitest run
   npx eslint firestore.rules
   npm run lint
   npm run build
   ```
2. عدم حفظ أي مفاتيح سرية أو ملفات Service Account داخل الكود أو مستودع Git.
3. التحقق من تفعيل مزود **Email/Password** و **Google** في Firebase Console -> Authentication.

## 2. نشر قواعد الأمان والفهارس والواجهات
```bash
# نشر قواعد الأمان والفهارس إلى Firebase
firebase deploy --only firestore:rules,firestore:indexes

# (اختياري على خطة Blaze) نشر الدوال السحابية في مجلد functions
firebase deploy --only functions
```

## 3. النسخ الاحتياطي (Backup) واستعادة البيانات
- يُنصح بتفعيل **Firestore Scheduled Backups** من Google Cloud Console يومياً مع الاحتفاظ لمدة 30 يوماً، أو التصدير الدوري إلى Cloud Storage Bucket:
  ```bash
  gcloud firestore export gs://<BACKUP_BUCKET>/ejazati-$(date +%F) --database="ai-studio-57a52108-d9e2-42c7-93c3-d2654a58645a"
  ```

## 4. تجديد السنة الميلادية (1 يناير)
- لا يتم تجديد الأرصدة عشوائياً؛ يقوم مسؤول النظام في بداية السنة الميلادية بالدخول إلى **إعدادات النظام -> سياسة الإجازات والسنة**، مراجعة خيار الترحيل، ثم تنفيذ إجراء **«إنشاء أرصدة العام الجديد»** الموثق في سجل التدقيق.

## 5. مراقبة الأخطاء والأمان
- جميع أخطاء قاعدة البيانات تلتقط عبر `handleFirestoreError` و `ErrorBoundary` مع سياق العملية والصلاحية.
- يُنصح بمراجعة **سجل التدقيق (Audit Log)** وملف `firestore.rules` دورياً قبل التوسع لبقية إدارات الشركة السعودية للطاقة.
