# 🏆 Setup Leaderboard حقيقي (Firebase RTDB)

**اختياري** — لو سبته فاضي، الموقع هيستخدم القائمة اليدوية (زي دلوقتي).

## الخطوات (٣ دقايق)

### 1. أنشئ مشروع Firebase
1. افتح https://console.firebase.google.com
2. **Add project** → اسم (مثلاً `cs26-map`) → **Continue**
3. عطّل Google Analytics (مش محتاجه) → **Create project**

### 2. فعّل Realtime Database
1. من القائمة الجانبية → **Build → Realtime Database → Create Database**
2. **Location:** اختار الأقرب (مثلاً `europe-west1` أو `us-central1`)
3. **Security rules:** اختار **Start in locked mode** → **Enable**
4. هيوصلك على تبويب **Rules** — استبدل كل اللي فيه بالقواعد دي:

```json
{
  "rules": {
    "leaderboard": {
      ".read": true,
      ".indexOn": ["score"],
      "$deviceId": {
        ".write": "!data.exists() || newData.child('score').val() > data.child('score').val()",
        ".validate": "newData.hasChildren(['name','score','deviceId','ts']) && newData.child('score').isNumber() && newData.child('score').val() >= 0 && newData.child('score').val() <= 10000 && newData.child('name').isString() && newData.child('name').val().length >= 1 && newData.child('name').val().length <= 30 && newData.child('deviceId').isString() && newData.child('deviceId').val().length <= 64 && newData.child('ts').isNumber()"
      }
    }
  }
}