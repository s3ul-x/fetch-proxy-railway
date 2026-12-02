# fetch-proxy-railway

سيرفر Node يعيد إرسال الطلبات عبر `/?url=<encoded>`.

```
npm start   # PORT من البيئة، افتراضيًا 8080
```

يحذف هيدرات هوية العميل قبل الخروج (انظر قائمة DROP في server.mjs).
