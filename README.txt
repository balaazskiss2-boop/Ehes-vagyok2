ÉHES VAGYOK – induló PWA projekt

FONTOS
- Ez egy induló alkalmazásváz, nem kész, telepített app.
- A rendeléslista és az állapotváltás Firebase Firestore adatbázissal működhet.
- A jelenlegi Firestore szabályok DEMÓHOZ nyitottak; így személyes adatokkal/nyilvános használatra NEM biztonságos. Éles használat előtt Firebase Authentication és korlátozott jogosultság kell.
- A valódi iPhone push értesítésekhez külön Firebase Cloud Messaging beállítás, HTTPS tárhely, webes push tanúsítvány/VAPID és eszközönkénti engedélykérés kell. Ez a kezdőcsomag még nem küld push értesítést.

BEÁLLÍTÁS RÖVIDEN
1. Nyisd meg a https://console.firebase.google.com oldalt a Google-fiókoddal.
2. Hozz létre egy projektet: Ehes-vagyok.
3. Add hozzá a Web appot (</> ikon), majd másold a kapott konfigurációt a firebase-config.js fájlba.
4. Firestore Database > Create database. Éles használat előtt állíts be hitelesítést és csak a két felhasználóra korlátozott szabályokat.
5. Töltsd fel a fájlokat HTTPS tárhelyre (pl. Firebase Hosting).
6. Mindkét iPhone-on nyisd meg a tárhely címét Safariban > Megosztás > Főképernyőhöz adás.

NE KÜLDJ EL SENKINEK:
Google-jelszót, belépési kódot, privát kulcsot vagy teljes fiókhozzáférést.

A következő fejlesztési lépés:
- Firebase Authentication (külön apa és rendelő fiók)
- biztonságos Firestore-szabályok
- Firebase Cloud Messaging web push értesítések
- saját szerepkörválasztás helyett biztonságos bejelentkezés
