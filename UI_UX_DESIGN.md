# Epchil Robot — UI/UX dizayn hujjati

Tayyorlangan sana: **2026-12-06**. Loyiha: **Rated Student App**, `package.json` versiyasi **2.0.0**.

## 1. Hujjatning maqsadi va dalil chegarasi

Ushbu hujjat loyihaning amaldagi interfeysi, foydalanuvchi oqimlari, vizual asoslari, komponentlari, moslashuvchanligi va UX kamchiliklarini bir joyda tavsiflaydi. U keyingi dizayn topshirig‘i uchun boshlang‘ich ma’lumot va tekshiruv mezoni sifatida ishlatilishi mumkin.

Hujjat **kod tahlili** asosida tuzildi. Brauzerda ekranlar ochilmadi, skrinshotlar olinmadi, qurilmalarda vizual yoki foydalanish sinovi bajarilmadi. Rang kontrasti, haqiqiy element o‘lchamlari, CSS kaskadining yakuniy natijasi va ekran o‘quvchi bilan ishlash o‘lchanmagan.

Matndagi uch turdagi ma’lumotni farqlash kerak:

- **Amaldagi holat** — kodda mavjud xatti-harakat yoki stil ta’rifi.
- **Xavf yoki nomuvofiqlik** — koddan kelib chiqadigan muammo; zarur joyda brauzerda tasdiqlash talab qilinadi.
- **Tavsiya** — hali amalga oshirilmagan taklif. Tavsiyalar mavjud funksiyalar deb talqin qilinmasin.

Faqat ushbu Markdown hujjat yaratildi. Ilova kodi, dizayn, API, baza va tashqi xizmatlar o‘zgartirilmadi. Maxfiy kalitlar, amaldagi parollar va o‘quvchilarning shaxsiy ma’lumotlari hujjatga kiritilmadi.

## 2. Mahsulot va auditoriya

Mahsulot o‘quv markazidagi guruhlar, o‘quvchilar, ballar, davomat, to‘lovlar va lidlar bilan ishlashga xizmat qiladi. Interfeys uchta ish muhitiga bo‘lingan.

| Auditoriya | Asosiy vazifasi | Birinchi darajali UX ehtiyoji |
|---|---|---|
| Administrator | Markaz holati, lidlar, kassa va davomat nazorati | Ma’lumotni tez solishtirish, to‘lov va qabul amallarini xatosiz bajarish |
| O‘qituvchi | Dars, guruh, o‘quvchi, ball va davomat bilan ishlash | Dars vaqtida kam bosish, tezkor baholash, saqlash holatini tushunish |
| O‘quvchi | Profil, reyting, dars jadvali, davomat, sovg‘a va avatar | Shaxsiy natijani tez topish, oddiy navigatsiya va tushunarli balans |
| Tizimga kirmagan tashrifchi | Mahsulot bilan tanishish va kirish | Qisqa tushuntirish, ishlaydigan kirish yo‘li, til tanlash |

Ish muhitlari: oddiy brauzer, mobil brauzer va Telegram Mini App. Kodda standalone rejim uchun safe-area moslashuvi bor; bu o‘z-o‘zidan to‘liq PWA imkoniyatlari tasdiqlanganini anglatmaydi.

## 3. Majburiy dizayn chegaralari

Manba: [AGENTS.md](AGENTS.md). Quyidagilar mavjud koddan qat’i nazar bajarilishi kerak bo‘lgan loyiha talablari.

1. Pulsatsiyalanuvchi yoki miltillovchi LIVE indikatorlari taqiqlangan. Statuslar statik bo‘lishi kerak.
2. Ilova interfeysida standart emojilar ishlatilmaydi. Funksional ikonalar SVG bo‘lishi kerak.
3. Gradient fon, matn va tugmalar; neon, glow, yorqin soya; glassmorphism va blur panellar ishlatilmaydi.
4. Dekorativ kirish, chiqish, hover ko‘tarilishi, kattalashish, sakrash va skroll effektlari taqiqlangan.
5. Faqat rang yoki fon almashinuvi uchun 150 ms dan oshmagan transition ruxsat etilgan.
6. Spinner faqat haqiqiy yuklanish paytida ishlatilishi mumkin. `prefers-reduced-motion` hurmat qilinadi.
7. Neytral asos va bitta asosiy urg‘u rangi tanlanadi; sahifada ortiqcha ranglar jamlanmaydi.
8. Radius, soya va ikonalar funksiyaga xizmat qilishi kerak. Pill shakli va bir xil kartalarni barcha joyga tatbiq etish talab emas.
9. Matn qisqa, aniq va vazifaga bog‘liq bo‘lishi kerak.

Bu hujjatda mavjud effektni qayd etish unga ruxsat berish degani emas. Talabga zid misollar 15-bo‘limda ajratilgan.

## 4. Interfeys arxitekturasi

Kirish zanjiri: `index.html → src/main.jsx → src/App.jsx`. `main.jsx` ichida `StrictMode` va umumiy `ErrorBoundary` bor.

`App.jsx` quyidagilarni boshqaradi: kirish holati, rol, faol ekran, tanlangan guruh, mavzu, til, umumiy ma’lumotlar, saqlash holati va ko‘p amal callback’lari. Modullar ma’lumot va callback’larni props orqali oladi.

React Router ishlatilmaydi. Asosiy ekran `activeTab`, guruh ichki ekrani `selectedGroupId`, kirishdan oldingi ekran `authView` orqali tanlanadi. O‘quvchi portalida mustaqil ichki `activeTab` mavjud.

### 4.1. Ekranlar xaritasi

| Muhit | Yuqori darajadagi ekranlar | Ichki ekran va oynalar |
|---|---|---|
| Ochiq qism | Landing, Login | Til menyusi, FAQ, narx kalkulyatori |
| Admin | Dashboard, Lidlar, Kassa, Davomat | Lid formasi, qabul qilish, to‘lov, to‘lovni o‘chirish, telefon tahriri |
| O‘qituvchi | Dars jadvali, Guruhlar, Davomat, Reyting, Moliya, Sozlamalar | Guruh tafsiloti, o‘quvchi formasi, ball berish, profil, qo‘shimcha dars |
| O‘quvchi | Profil tanlash; Asosiy, Reyting, Sovg‘a, Profil | PIN, guruh ulash/ajratish, avatar tanlash/xarid, ustoz profili, sertifikat |

### 4.2. Navigatsiyaning amaldagi qoidalari

- Admin va o‘qituvchi kompyuterda yon panel, mobil qurilmada yuqori header va pastki menyudan foydalanadi.
- Menyu elementlari `Sidebar.jsx`dagi rolga mos ro‘yxatdan olinadi.
- O‘qituvchi uchun standart ekran — dars jadvali; admin uchun — Dashboard.
- Guruh tanlash `groups` ekranida guruh tafsilotini ochadi. Ichki ortga tugmasi ro‘yxatga qaytaradi.
- Guruhlar bo‘limidan chiqishda tanlangan guruh tozalanadi.
- O‘quvchining kompyuter navigatsiyasida Asosiy, Reyting va Sovg‘a mavjud; profil avatar orqali ochiladi. Mobil menyuda Profil ham alohida band.
- Profil tanlanmagan bo‘lsa, portal kontenti o‘rniga profil tanlash ko‘rsatiladi.
- Avatar tanlash ochilganda o‘quvchi portalining yuqori/pastki navigatsiyasi yashiriladi.
- URL orqali login uchun `?auth=login` va `#login` taniladi. Ichki bo‘limlar va guruhlar uchun URL marshrutlari yo‘q.
- Brauzer Back/Forward tugmalarini ichki ekranlar tarixi bilan bog‘lovchi mexanizm topilmadi.

### 4.3. Qayta ochilganda tiklanadigan holat

Faol asosiy bo‘lim `sessionStorage` va `localStorage`da, tanlangan guruh `localStorage`da saqlanadi. O‘quvchi portali `rsa_student_portal_tab` kalitidan foydalanadi. Mavzu, landing tili, guruhlar va tanlangan profil uchun ham lokal qiymatlar bor.

Komponentning faqat `useState`da saqlangan filtri, qoralamasi yoki ochiq oynasi komponent yopilganda yo‘qolishi mumkin. Barcha ekranlarda forma holati saqlanadi deb hisoblash mumkin emas.

## 5. Vizual yo‘nalish va stil qatlamlari

Amalda uchta vizual qatlam ko‘rinadi:

| Qatlam | Koddagi yo‘nalish | E’tibor talab qiladigan jihat |
|---|---|---|
| Landing/Login | Katta, zich sarlavhalar; oq/qora/ko‘k asos; alohida shriftlar | Ishchi panellardan farq qiladigan tipografika va bezaklar |
| Admin/O‘qituvchi | Neytral fon, ko‘k asosiy amallar, ro‘yxat/jadval, modal | Global CSS va komponent ichki stillari birga ishlaydi |
| O‘quvchi portali | Profil va avatarlar, reyting podiumi, kartalar, pastki menyu | Ko‘proq rang, gradient va harakat ta’riflari mavjud |

Stillar markazlashgan yagona komponent tizimiga to‘liq yig‘ilmagan. `src/index.css`, modul CSS fayllari, JSX ichidagi `<style>` bloklari va inline stillar birgalikda ishlaydi. Shu sababli token ta’rifini o‘zgartirish barcha ekranlarga bir xil ta’sir qiladi deb bo‘lmaydi.

`src/App.css` mavjud, lekin tekshirilgan importlarda unga ulanish topilmadi. Undagi stilni faol ekran dalili sifatida ishlatish kerak emas.

## 6. Ranglar, tipografika va o‘lchamlar

### 6.1. Global rang tokenlari

Quyidagi qiymatlar `src/index.css`da ta’riflangan; ular barcha elementlarning yakuniy rangi degani emas.

| Vazifa | Light | Dark |
|---|---|---|
| Asosiy fon | `#F5F5F7` | `#202124` |
| Ikkinchi fon | `#FAFAFC` | `#18191B` |
| Karta | `#FFFFFF` | `#292A2D` |
| Asosiy matn | `#000000` | `#FFFFFF` |
| Ikkinchi matn | `#6E6E73` | `#9AA0A6` |
| Uchinchi matn | `#86868B` | `#80868B` |
| Karta chegarasi | `#E5E5EA` | `#363739` |
| Asosiy urg‘u | `#0171E3` | `#0171E3` |
| Urg‘uning hover rangi | `#0155AB` | `#0155AB` |

Qo‘shimcha tokenlar: yashil `#34C759`, to‘q sariq `#FF9500`, qizil `#FF3B30`, binafsha `#AF52DE`, sariq `#FFCC00`, volt `#D8F10A`. Token borligi ularning hammasini bitta sahifada ishlatishga asos bo‘lmaydi.

Landing o‘z `--w`, `--k`, `--b` tokenlariga ega: oq, `#0A0A0A` va `#0B3BFF`. Student CSS’da boshqa nomlangan tokenlar ham umumiy ko‘k ranglarga bog‘langan. Nomlar bilan haqiqiy ranglar har doim mos emas.

### 6.2. Tipografika

- Asosiy stack: Apple tizim shriftlari, SF Pro, Plus Jakarta Sans, Outfit, Segoe UI, Roboto va sans-serif fallback.
- Global CSS Google Fonts’dan Outfit va Plus Jakarta Sans’ni yuklashni ta’riflaydi.
- Landing: sarlavhalar uchun Archivo, matn uchun Manrope; Outfit ham import qilingan.
- Global sahifa sarlavhasi `.page-title` uchun 1.85rem, ostki matn 0.92rem ta’riflangan.
- Global tugma 0.88rem/600, forma label’i 0.82rem/600, input 0.92rem.
- 900px va undan tor ekranlarda input/select/textarea uchun 16px majburiy qoida bor; maqsad iOS avtomatik zoom’ini kamaytirish.
- Landing sarlavhalarida juda zich `line-height: .9` va manfiy harf oralig‘i bor. Tarjima va tor ekranlarda satr bo‘linishi tekshirilishi kerak.

Shriftlar yuklanmasligi va tizim shriftiga tushish holatida layout alohida tekshirilmagan.

### 6.3. Radius, masofa va zichlik

Global radiuslar: 8, 12, 16, 22px va 9999px. 9999px pill shakli uchun mavjud, ammo uni barcha boshqaruvlarga qo‘llash loyiha talabi emas.

Global kontent kengligi 1280px gacha, desktop padding’i 32px/28px. Standart tugma padding’i 9px/18px, input 10px/14px. Forma guruhlari oralig‘i 18px, label bilan input oralig‘i 6px.

Desktop’da `body { zoom: 0.9 }` bor. Bu deklarativ font va element o‘lchamlarining ko‘rinishiga ta’sir qiladi; qulay bosish maydoni va matn kattaligi brauzerda o‘lchanishi kerak.

## 7. Landing va Login tajribasi

### 7.1. Landing

Sahifa quyidagi oqimda qurilgan: header → hero → auditoriya → eski/yangi usul taqqoslanishi → ishlash bosqichlari → to‘lovlar taqdimoti → modullar → narx → FAQ → bog‘lanish va footer.

Header bo‘limlarga skroll, til tanlash va kirish yo‘lini beradi. Narx kalkulyatori o‘qituvchilar sonini 1–500 oralig‘ida boshqaradi. FAQ `<details>` orqali ochiladi. Login CTA’lari React ichidagi kirish ekraniga o‘tadi.

Landing’dagi maketlar va marketing matni funksiyaning production’da mavjudligini isbotlamaydi. Masalan, onlayn to‘lov haqidagi taqdimot real payment gateway ishlashi tasdiqlangan deb talqin qilinmasin.

Klik hodisalarini mavjud `dataLayer` va `window.posthog`ga uzatish kodi bor. Bu analitika xizmati ulanganligi yoki ma’lumotlar kelayotganini tasdiqlamaydi.

### 7.2. Login

Bitta parol maydoni, parolni ko‘rsatish/yashirish, til menyusi, kirish tugmasi, bosh sahifaga qaytish va yordam havolasi mavjud. Yuklanishda forma boshqaruvlari cheklanadi. Xato matni forma ichida ko‘rsatiladi.

**Muhim UX nuqsoni:** Google tugmasi haqiqiy OAuth’ni boshlamaydi. `handleGoogleLogin` faqat `showToast`ni chaqiradi, `App.jsx`dagi `showToast` esa bo‘sh funksiya. Natijada ishlaydigan kirish usuliga o‘xshash tugma amaliy javob bermasligi mumkin.

Kirishdan oldingi sahifalar light mavzuga majburlanadi. Umumiy dastlabki til `en`; `uz`, `ru`, `en` tanlovi landing/login’da bor. Ishchi modullarning barcha matnlari shu tarjima tizimiga ulanmagan.

## 8. Admin paneli

| Ekran | Ma’lumot va asosiy amallar | UX’da tekshiriladigan nuqta |
|---|---|---|
| Dashboard | O‘qituvchi va markaz statistikasi, ko‘rsatkichlar, yangilash | Ko‘rsatkich davri va hisoblash mezoni aniqmi |
| Lidlar | Holat tablari, qidiruv, filtrlar, lid kartasi, yaratish/tahrirlash, qabul | Xatoda modal ochiq qolishi va ma’lumotni saqlashi |
| Kassa | Oy tanlash, qarzdorlik, to‘lov statusi, tarix, summa, usul, CSV | To‘lov tegishli oy bilan to‘langan sana farqi |
| Davomat | O‘qituvchi/guruh kesimida davomat va statistikalar | Davr, tanlangan filtr va hisoblash formulasi |

To‘lov holatlari: to‘lanmagan, qisman, to‘langan; ortiqcha to‘lov ham hisoblanadi. Pul va Like bir xil hisob emas. Pul maydonlari, qarzdorlik va reyting bir-biridan aniq ajratilishi kerak.

Lid holatlari: yangi, aloqada, sinov darsida, qabul qilingan, bekor qilingan. Telefon va Telegram amallari tashqi ilovaga olib chiqadi; ular avtomatik yuborish bilan teng emas.

**Navigatsiya nuqsoni:** Lidlar ichidagi guruhga o‘tish tugmalari `groups` tabini tanlaydi, ammo admin render xaritasida bu ekran yo‘q. Standart Dashboard chiqadi. Bu mavjud tugma maqsadi bilan natijasi mos kelmasligidir.

## 9. O‘qituvchi paneli

### 9.1. Dars jadvali

Haftalik darslar, guruh, vaqt va xona ko‘rsatiladi. Guruhga o‘tish, jadval tahriri va qo‘shimcha dars yaratish/tahrirlash/o‘chirish mavjud. Qo‘shimcha dars butun guruhga yoki tanlangan o‘quvchilarga beriladi.

Oddiy jadvalni saqlashda kun va vaqt borligi tekshiriladi, ammo shu UI yo‘lida yakun vaqti boshlanishdan keyinligi va xona to‘qnashuvi tekshirilmaydi. Yordamchi conflict funksiyasi mavjudligi barcha formalarda undan foydalanilganini anglatmaydi.

### 9.2. Guruhlar va guruh tafsiloti

Ro‘yxat guruh tanlash, yaratish, tahrirlash va o‘chirishga xizmat qiladi. Guruh tafsilotida o‘quvchilar, ball berish, o‘quvchi profili, o‘quvchini ko‘chirish, telefonlar va PIN reset amallari bor.

Ball berish oynasi miqdor, izoh va tezkor sabablarni birlashtiradi. Musbat va manfiy ball kiritiladi. Standart sabablar ham o‘z sonli qiymatiga ega. Tezkor baholarni sozlash alohida Sozlamalar ekranida.

### 9.3. Davomat

Davomat belgilash va jurnal ko‘rinishlari mavjud. Jurnalda oy, matritsa/taqvim, qidiruv va saralash ishlatiladi. Kelgan, kelmagan, kechikkan, sababli holatlari alohida boshqaruvlar bilan beriladi.

Belgilar avval qoralama bo‘lib turadi. Ichki sana/guruh/tab almashishida saqlanmagan o‘zgarishlar uchun tekshiruv bor. Asosiy Sidebar’dan chiqish yoki brauzerni yopish shu qoralama himoyasiga to‘liq ulanmagan.

Davomat foizi: `(kelgan + kechikkan × 0.5) / (kelgan + kelmagan + kechikkan) × 100`. Sababli holat hisob maxrajiga kirmaydi. Reytingga o‘xshash davomat bahosi bilan haqiqiy foiz bir xil ko‘rsatkich emas.

### 9.4. Reyting va tarix

Ichki bo‘limlar: reyting, Like tarixi, oylik sovg‘alar. Guruh, kategoriya, o‘quvchi va davr filtrlari mavjud. Ball teng bo‘lsa `1, 2, 2, 4` tartibida o‘rin beriladi; nol/manfiy ballga o‘rin berilmaydi.

Tarix 20 tadan kengayib boradi. Operatsiyani o‘chirish ball yig‘indisiga ta’sir qiladi. Guruhga mansublik joriy o‘quvchi guruhidan olinishi tarixiy yozuvning qaysi guruhda yuz berganini tushunishga ta’sir qilishi mumkin.

### 9.5. Moliya

Bu ekran haqiqiy kassa jurnali emas, maosh kalkulyatori. O‘quvchilar soni, narx, foiz, avans va qolgan maosh bilan ishlaydi. Guruh/o‘quvchi kesimini ko‘rsatadi. Saqlangan parametrlar qurilmaga bog‘liq.

Tavsiya: ekran nomi, yordam matni va natija blokida kalkulyatsiya bilan haqiqiy tushum farqi ochiq yozilsin.

### 9.6. Sozlamalar

Profil va rasm, ta’lim/tavsif, yutuqlar, sertifikatlar, ijtimoiy havolalar, tezkor sabablar, mavzu tanlash, eksport/import, savat, snapshot va chiqish amallari jamlangan.

Xavfli amallar uchun tasdiqlash oynalari mavjud. Biroq JSON eksport faqat guruhlar, o‘quvchilar, ball operatsiyalari, sabablar va davomatni oladi. Uni “barcha ma’lumotlarning to‘liq zaxirasi” deb taqdim etish noto‘g‘ri bo‘ladi.

## 10. O‘quvchi portali

### 10.1. Profil tanlash va PIN

Guruhga kirgach o‘quvchi ism orqali o‘z profilini topadi. Boshlang‘ich bo‘sh qidiruv barcha ismni darhol ko‘rsatmaydi. Profil tanlanganda PIN kiritish yoki yangi PIN yaratish oqimi ochiladi. Yangi PIN to‘rtta raqam va takroriy tasdiq bilan kiritiladi.

Tanlangan profil keyingi ochilishda lokal xotiradan tiklanadi. Kodda boshqa bog‘langan guruhda ismga mos profilni avtomatik tanlash ham bor. Shu sababli PIN oynasi barcha tiklash yo‘llarida qayta ko‘rsatiladi deb bo‘lmaydi.

PIN va qurilmaga bog‘lashni interfeysda mutlaq xavfsizlik kafolati sifatida ifodalamaslik kerak; haqiqiy ruxsat modeli alohida tekshiruv mavzusidir.

### 10.2. Asosiy

Shaxsiy salomlashuv, profil ma’lumoti, yaqin qo‘shimcha dars, ustoz kartasi, guruh jadvali va oylik davomat ko‘rsatiladi. Ustoz profili to‘ldirilmagan bo‘lsa, showcase yashiriladi. Sertifikat kattalashtirib ko‘riladigan oynaga ega.

Bu ekran “keyingi darsim qachon?”, “davomatim qanday?” va “men qaysi profildaman?” savollariga tez javob berishi kerak.

### 10.3. Reyting

Joriy guruh va bir kategoriya bo‘yicha Top-10 ko‘rinishlari mavjud. Davrlar: bugun, oy, oldingi oy va barcha vaqt. Portal hozir boshlang‘ich davr sifatida oyni uzatadi.

Podium birinchi uch o‘rinni ajratadi; qolganlar ro‘yxatda. Teng ballga bir xil o‘rin beriladi. Top-10dan tashqaridagi faol o‘quvchining o‘rni uchun ham alohida ko‘rsatish mantiqi mavjud.

Asosiy ekran/profildagi jami ball va oylik reyting turli davrlarni ishlatishi mumkin. Har bir ko‘rsatkich yonida davri yozilishi UX aniqligi uchun muhim.

### 10.4. Sovg‘a

Joriy oy, qolgan kunlar, kategoriya sovg‘asi, yetakchi, o‘quvchi o‘rni va yetakchigacha ball farqi ko‘rsatiladi. Bu avatar xaridi bilan bir xil jarayon emas. `shop` ichki nomi foydalanuvchiga oylik sovg‘a ko‘rinishini beradi.

### 10.5. Profil va avatar

Profil ichida guruhlar, guruh ulash/ajratish, profil almashtirish, PIN, mavzu, avatar va chiqish mavjud. Avatar katalogida 69 rasm, ulardan dastlabki 10 tasi bepul, qolganlari 5–50 Like.

Xarid tasdiqlash oynasi narx va balansni ko‘rsatadi. Xarid manfiy ball operatsiyasi bo‘lgani uchun reyting balli ham kamayadi. Tasdiqlash matnida bu ta’sirni yashirmaslik kerak.

Rasm yuklash uchun brauzerda kichraytirish funksiyalari bor. Galereya va ayrim profil rasmlari lokal/CDN manbalardan foydalanadi; tashqi rasm ishlamagan holat alohida vizual sinov talab qiladi.

## 11. Umumiy komponentlar va muloqot qoidalari

| Komponent yoki pattern | Amaldagi vazifa | Kutiladigan sifat mezoni — tavsiya |
|---|---|---|
| Asosiy tugma | Ko‘k fonli muhim amal | Har bir vazifa blokida asosiy amal aniq ajralsin |
| Ikkinchi tugma | Neytral yordamchi amal | Asosiy amal bilan teng vizual vaznga ega bo‘lmasin |
| Xavfli tugma | O‘chirish/reset | Nima va qaysi ma’lumot o‘chishi aniq yozilsin |
| Qidiruv va filtr | Ro‘yxatni toraytirish | Faol filtr va tozalash yo‘li ko‘rinsin |
| Tab | Bir vazifaning ichki ko‘rinishlari | Faol holat faqat rangga tayanmasin |
| Modal/sheet | Forma, tafsilot, tasdiqlash | Sarlavha, yopish, fokus va saqlash holati izchil bo‘lsin |
| Time24Input | 24 soatlik vaqt kiritish va tanlash | Klaviatura bilan ham boshqarilsin; yaroqsiz vaqt tushuntirilsin |
| Jadval/matritsa | Zich hisob va davomat | Ustunlar, filtr va gorizontal ko‘rish tushunarli bo‘lsin |
| Avatar | Profilni tanish | Ismning o‘rnini bosmasin; rasm xatosida zaxira ko‘rinish bo‘lsin |
| Status | To‘lov, davomat, saqlash holati | Statik SVG yoki matn, rang bilan birga nom ishlatilsin |

Bir xil nomli class har doim bir xil komponentni anglatmaydi. Ko‘p stillar modul ichida qayta yozilgan; patternlarni birlashtirishdan oldin qayerda ishlatilishini tekshirish kerak.

## 12. Modal, klaviatura va skroll

Modallar ko‘p joyda `createPortal` orqali `document.body`ga chiqariladi. `useModalDismiss` Escape, fon skrollini qulflash va mobil klaviatura moslashuvini birlashtiradi. Fon bosilganda yopish ko‘p modalning o‘z JSX’ida yozilgan; hookning o‘zi barcha backdrop kliklarini boshqarmaydi.

`scrollLock.js` hisoblagich orqali bir nechta ochiq oynaning scroll-lock holatini saqlaydi. `useKeyboardAware` `visualViewport`ni kuzatib, `--kb-height` va tegishli class’larni yangilaydi; inputga fokus tushganda kechiktirilgan smooth skroll chaqiradi.

Global modal asoslari: markazlashgan qatlam, odatda 500px gacha kenglik; tasdiqlash oynalari 440px gacha. Balandlik viewport bilan chegaralanadi. Ayrim modullar bu qiymatlarni o‘z stillari bilan almashtiradi.

Global `MutationObserver` modal mavjudligini aniqlaydi va mobil pastki menyuni moslashtirish uchun class qo‘yadi. Juda katta `z-index` qiymatlari ishlatilgan; bu tartibli qatlamlar tizimi bor degani emas.

**Ochiq masalalar:** universal focus trap, oynani ochgan elementga fokusni qaytarish, fonni `inert` qilish va ichma-ich modalda faqat eng yuqori oynaning Escape’ga javob berishi umumiy hookda ta’minlanmagan. Bularni brauzer va klaviaturada tekshirish kerak.

## 13. Yuklanish, saqlash va xatolar

| Holat | Amaldagi ko‘rinish/mantiq | UX xavfi |
|---|---|---|
| Dastlabki yuklash | To‘liq ekran spinner | Matn aralash tilda: `Hozir, Шесть секунд`; va’da qilingan vaqt haqiqiy muddat emas |
| Ulanish xatosi | To‘liq ekran xabari va qayta urinish | Barcha ekranlarda lokal nusxaga qaytish bir xil emas |
| Login xatosi | Forma ichidagi matn | Screen reader uchun jonli e’lon tekshirilmagan |
| Oddiy saqlash | `saving/saved/offline` holatlari | Holat mavjudligi uning har ekranda foydalanuvchiga ko‘rinishini kafolatlamaydi |
| O‘qituvchi o‘zgarishi | Lokal yangilanish, so‘ng 1.5 s debounce bilan bulutga yozish | Lokal muvaffaqiyat bilan bulut tasdig‘i chalkashishi mumkin |
| Umumiy render xatosi | ErrorBoundary va qayta yuklash tugmasi | Lokal buzilgan qiymatni qayta yuklashning o‘zi tuzatmasligi mumkin |
| Bildirishnoma | `showToast` bo‘sh callback | Uni chaqirgan muvaffaqiyat/xato xabarlari ko‘rinmaydi |

Lid yaratish/tahrirlash va konversiyada callback’ning `false` natijasi modalni yopishdan oldin tekshirilmaydi. Avatar xaridida ham quyi saqlash natijasini tekshirish yetarli emas. Natijada foydalanuvchi saqlanmagan amalni bajarildi deb tushunishi mumkin.

Tavsiya: “qurilmada saqlandi”, “serverga yuborilmoqda”, “serverda saqlandi” va “qayta urinish kerak” holatlarini ajratish; xatoda forma va kiritilgan qiymatlarni saqlash.

## 14. Responsive, mobil va Telegram moslashuvi

| Chegara/qoida | Koddagi maqsad |
|---|---|
| 901px va yuqori | Admin/o‘qituvchi yon paneli; desktop body zoom 0.9 |
| 900px va past | Yon panel yashiriladi, mobil header/pastki menyu chiqadi; inputlar 16px |
| Student 680/480/390px | Header balandligi 52/50/48px tokenlariga moslashadi; asosiy qiymat 56px |
| 768px atrofidagi qoidalar | Modulga qarab karta, jadval va landing layout almashishi |
| 1024/1200/1536px | Ayrim landing/sticky kompozitsiyalar uchun qo‘shimcha moslashuv |

Bu chegaralar barcha modullar uchun yagona tizim emas. Masalan, landing’da 799px chegarasi ham bor. Breakpointlar ro‘yxati yakuniy responsive sifatini tasdiqlamaydi.

Safe-area uchun `env(safe-area-inset-*)`, Telegram metrikalari va `100dvh` ishlatiladi. Fixed header ostidagi kontent uchun skroll ofsetlari bor. Klaviatura ochilganda modal o‘lchami moslashtiriladi.

Scrollbargar global ravishda yashirilgan. Bu skroll mavjudligini va jadvalning davom etishini topishni qiyinlashtirishi mumkin. Yashirilgan scrollbar kontent sig‘ayotganini anglatmaydi.

Telegram’da fullscreen, ranglar, safe-area va haptic chaqiruvlari bor. Haptic zarur matn yoki holat tasdig‘ini almashtirmasligi kerak. Telegram ichidagi foydalanuvchi va oddiy brauzer tajribasi bir xil deb tasdiqlanmagan.

## 15. AGENTS.md bilan muvofiqlik

Quyidagi jadval **koddagi dalillar** haqida. Class nomi, komment yoki foydalanilmagan qoida yakuniy ko‘rinishni isbotlamaydi.

| Talab | Dalil | Holat |
|---|---|---|
| Dekorativ sahifa animatsiyasi bo‘lmasin | Global `.page-fade-in` va `.animate-shake` bloklari bo‘sh | Bu ikki nom o‘z-o‘zidan faol animatsiya emas |
| Faqat rang/fon transition’i | `.scale-active` opacity transition qiladi; `.btn` `transition: all` ishlatadi | Ruxsat etilgan qat’iy qoidadan kengroq |
| Gradient bo‘lmasin | Student CSS gradient tokenlari, toj SVG gradientlari, landing gradient/dot ta’riflari | Kodda taqiqlangan uslublar mavjud |
| Blur/glass bo‘lmasin | Global modal overlay va `.glass`; landing navbar/menu blur ta’riflari | Kodda taqiqlangan uslublar mavjud |
| Modal bir zumda ochilsin | Student CSS’da sheet/modal uchun kirish-chiqish animation ta’riflari bor | Faol komponent va kaskad bo‘yicha tekshirish zarur |
| Transition 150ms dan oshmasin | Student CSS’da 180–320ms va landing’da 200ms ta’riflar bor | Koddagi nomuvofiqlik |
| Reduced-motion hurmat qilinsin | Landing va GroupDetail’da lokal media qoidalari bor | Barcha portal/modal/JS skrollni qamrab olishi tasdiqlanmagan |
| Emoji bo‘lmasin | Maxsus SVG ikonalar keng ishlatilgan | Butun UI bo‘yicha yakuniy tozalik auditi bajarilmagan |
| Neytral asos, cheklangan urg‘u | Global palitra bilan birga modulga xos ko‘p rangli ta’riflar bor | Har bir real ekran alohida ko‘rilishi kerak |

Tavsiya: umumiy “hammasiga animation:none” qoidasiga tayanishdan oldin faol effektlarni manbasida aniqlash, keraksiz deklaratsiyalarni olib tashlash va funksional spinnerni alohida saqlash. Bu hujjat yozilganda bunday o‘zgarish bajarilmadi.

## 16. Accessibility va kontent sifati

### Mavjud asoslar

- Ko‘p boshqaruvlar haqiqiy `<button>` va `<input>` elementlari.
- Login parol label’i input bilan `htmlFor` orqali bog‘langan.
- Bir qancha ikonali tugmalarda `aria-label`, til menyusida `aria-expanded` va menu rollari bor.
- Ayrim oynalarda `role="dialog"` va `aria-modal` ishlatilgan.
- Escape va fon skrollini qulflash mexanizmlari mavjud.
- Global button/link `:focus-visible` uchun ko‘k outline ta’riflangan.

### Tekshirish va yaxshilash talab qiladigan jihatlar

- Inputlarning outline va focus shadow’i global `!important` bilan olib tashlangan; chegaraning o‘zgarishi barcha kontrollarda yetarli ko‘rinadimi — tekshirish kerak.
- Ayrim lokal stillar umumiy fokus ko‘rsatkichini ham bekor qiladi.
- Barcha forma label’lari boshqaruv bilan dasturiy bog‘langanligi tekshirilmagan.
- Universal modal focus trap va focus restore yo‘q; dropdown/Time24Input uchun to‘liq klaviatura pattern’i tasdiqlanmagan.
- Rang kontrasti, 200% zoom, 44×44px atrofidagi bosish maydoni va screen reader tartibi o‘lchanmagan. 44px bu audit uchun tavsiya etilgan ichki mezon, amaldagi o‘lcham emas.
- Matnlar aralash tilda; landing/login tarjimalari butun ishchi interfeys tarjima qilinganini anglatmaydi.
- Tooltip uchun `title` atributlari global mouseover’da olib tashlanadi. Ikonali amallar uchun ko‘rinadigan izoh yoki accessible nom alohida ta’minlanishi kerak.
- Status, qarzdorlik, faol tab va ball manfiyligi faqat rang bilan ifodalanmasligi kerak.
- Uzun ism, katta summa, bo‘sh ro‘yxat, nol ball va manfiy balans uchun ko‘rinishlar alohida sinovdan o‘tsin.

## 17. Muammolar ustuvorligi

Quyidagi P1–P3 belgilar hujjatning ichki ustuvorligi; ular bajarilgan o‘zgarish yoki qat’iy ish navbati emas.

| Daraja | Muammo | Foydalanuvchiga ta’sir | Tavsiya etilgan natija |
|---|---|---|---|
| P1 | `showToast` ishlamaydi | Xato yoki amal natijasi yo‘qoladi | Ko‘rinadigan va accessible feedback |
| P1 | Google tugmasi OAuth’ni boshlamaydi | Ishlamaydigan kirish yo‘li | Haqiqiy usul yoki olib tashlangan boshqaruv |
| P1 | CRM xatoda ham modal yopadi | Kiritilgan ma’lumot va qayta urinish konteksti yo‘qoladi | Xatoda forma ochiq va to‘ldirilgan qoladi |
| P1 | Saqlanmagan davomat bilan asosiy bo‘limdan chiqish | Darsdagi belgilar yo‘qolishi mumkin | Barcha chiqish yo‘llari uchun qoralama himoyasi |
| P1 | Qisman eksport “zaxira” sifatida tushunilishi | To‘lov/profil/sovg‘a qaytadi degan noto‘g‘ri kutish | Eksport tarkibi oldindan aniq ko‘rsatiladi |
| P1 | Admin Lidlar → Guruh navigatsiyasi noto‘g‘ri | Kutilmagan Dashboard | Amaldagi mavjud manzilga aniq o‘tish |
| P2 | AGENTS.mdga zid effektlar | Belgilangan dizayn uslubiga zid tajriba | Statik, neytral, cheklangan rangli UI |
| P2 | Modal fokus boshqaruvi tarqoq | Klaviatura va screen reader bilan qiyinchilik | Izchil modal accessibility pattern’i |
| P2 | Moliya kalkulyatori va real tushum chalkashishi | Noto‘g‘ri moliyaviy talqin | Nom va yordam matnida farq aniq |
| P2 | Avatar xaridi reytingni kamaytirishi yetarli anglashilmasligi | Xariddan keyingi kutilmagan o‘rin pasayishi | Tasdiqlashda ta’sir ochiq yoziladi |
| P2 | Aralash til va atamalar | Ayniqsa yosh foydalanuvchi uchun chalkashlik | Bir xil o‘zbekcha terminologiya va to‘liq lokalizatsiya |
| P3 | Takroriy CSS va turli radius/ranglar | Bir xil amal turlicha ko‘rinadi | Umumiy komponent va tokenlar |
| P3 | Yashirilgan scrollbar, global zoom | Kontentni topish va o‘qish qiyinlashishi mumkin | Qurilmalarda o‘lchangan va tasdiqlangan layout |

## 18. Keyingi dizayn ishiga tavsiya etilgan yo‘nalish

Bu bo‘lim **taklif**, yangi dizaynni amalga oshirish topshirig‘i emas.

1. Avval foydalanuvchi ishonchiga ta’sir qiladigan amallar: kirish, feedback, saqlash, davomat qoralamasi, to‘lov va eksport matnlarini hal qilish.
2. Neytral fon, bitta ko‘k urg‘u, izchil matn darajalari va vazifaga mos zichlikni asos qilish.
3. Takrorlanadigan patternlar: tugma, input, select, tab, dialog, status, bo‘sh holat va xato holatini umumiy tizimga yig‘ish.
4. Jadval va hisob ekranlarini kartalarga majburan aylantirmaslik; kompyuterda solishtirish, mobil qurilmada asosiy amal qulayligini saqlash.
5. O‘quvchi uchun bezakni kamaytirib, ism, ball davri, keyingi dars, faol guruh va balansni birinchi o‘ringa chiqarish.
6. Landing va ishchi interfeys bir mahsulot ekanini rang, ikonalar va atamalar orqali bog‘lash; ishchi panelga marketing kompozitsiyasini ko‘chirmaslik.
7. Har bir o‘zgarishda AGENTS.md talablarini saqlash; haqiqiy natijani brauzerda tekshirish.

## 19. Vizual va foydalanish sinovi ssenariylari

Quyidagi sinovlar **hali bajarilmagan**. Ular keyingi UI/UX ishining qabul mezonlari sifatida tavsiya etiladi.

### Qurilmalar va sharoitlar

- 360, 390, 480, 768, 900, 901, 1280 va 1440px kengliklarda asosiy oqimlar.
- Light/dark, tizim shriftiga fallback, uzoq matn, 200% zoom va reduced-motion.
- Mobil Safari/Chrome hamda Telegram Mini App; klaviatura ochiq/yopiq, safe-area va tashqi havoladan qaytish.
- Sekin internet, offline, yozish xatosi, bo‘sh ma’lumot va qayta yuklash.

### Asosiy oqimlar

| Oqim | Qabul mezoni |
|---|---|
| Landing → Login → rol ekrani | Ishlamaydigan kirish tugmasi yo‘q; yuklanish va xato aniq |
| Guruh → ball berish → tarix | O‘quvchi, miqdor va izoh aniq; server xatosi yashirilmaydi |
| Davomat → bo‘limdan chiqish | Saqlanmagan belgilar ogohlantirishsiz yo‘qolmaydi |
| Kassa → to‘lov → tarix | Summa, tegishli oy, sana va usul tasdiqlashda tushunarli |
| Lid → o‘quvchiga aylantirish | Xatoda ma’lumotlar saqlanadi; muvaffaqiyatda haqiqiy guruhga yo‘l bor |
| Profil → avatar xaridi | Narx, balans va reytingga ta’sir aniq; xatoda soxta muvaffaqiyat yo‘q |
| Modal → Escape/yopish | Fokus mantiqiy qaytadi; fon bosilmaydi; pastki menyu to‘sqinlik qilmaydi |
| Import/eksport → tiklash | Qaysi ma’lumotlar kirishi va kirmasligi oldindan ma’lum |
| Klaviatura bilan navigatsiya | Barcha asosiy amallar ko‘rinadigan fokus bilan bajariladi |
| Statik interfeys talabi | Taqiqlangan gradient, blur, glow va dekorativ harakat yo‘q |

## 20. Kod manbalari va hujjatni yangilash

| Mavzu | Asosiy manba |
|---|---|
| Majburiy qoidalar | [AGENTS.md](AGENTS.md) |
| Global token, layout va umumiy stil | [src/index.css](src/index.css) |
| Ekran tanlash, mavzu, kirish va feedback | [src/App.jsx](src/App.jsx), [src/main.jsx](src/main.jsx) |
| Admin/o‘qituvchi navigatsiyasi | [Sidebar.jsx](src/components/layout/Sidebar.jsx) |
| Landing va Login | [LandingPage.jsx](src/components/landing/LandingPage.jsx), [LandingPage.css](src/components/landing/LandingPage.css), [LoginPage.jsx](src/components/auth/LoginPage.jsx) |
| Tarjimalar | [landingTranslations.js](src/constants/landingTranslations.js) |
| Admin ekranlari | [src/components/admin](src/components/admin) |
| O‘qituvchi ekranlari | [src/components/teacher](src/components/teacher) |
| O‘quvchi portali | [StudentPortal.jsx](src/components/student/StudentPortal.jsx), [StudentPortal.css](src/components/student/StudentPortal.css) |
| O‘quvchi ekranlari va ikonalar | [src/components/student](src/components/student) |
| Modal va klaviatura | [useModalDismiss.js](src/hooks/useModalDismiss.js), [useKeyboardAware.js](src/hooks/useKeyboardAware.js), [scrollLock.js](src/utils/scrollLock.js) |
| Umumiy komponentlar | [src/components/common](src/components/common) |
| Hisoblash qoidalari | [db.js](src/utils/db.js), [attendanceUtils.js](src/utils/attendanceUtils.js), [teacherUtils.js](src/utils/teacherUtils.js) |
| Jadval, lidlar va avatar | [scheduleUtils.js](src/utils/scheduleUtils.js), [leadsUtils.js](src/utils/leadsUtils.js), [avatarGallery.js](src/utils/avatarGallery.js) |

Qo‘shimcha qayd: `History.jsx`, `StudentCenterAddresses.jsx` yoki ularning CSS’i fayl sifatida mavjud bo‘lishi ularning amaldagi navigatsiyada ochilishini anglatmaydi. Faol oqimni import va render orqali tekshirish kerak.

Hujjat yangilanganda sana, tekshirilgan ekranlar, usul va dalil chegarasi qayta yozilsin. Brauzer sinovi bajarilsa, ekran o‘lchami, mavzu, rol, holat va skrinshot bilan tasdiqlangan natijalar alohida qo‘shilsin. Tavsiya amalga oshirilmaguncha amaldagi holatga aylantirilmasin.
