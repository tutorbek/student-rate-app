# Sodda to‘lov hisobi

## Foydalanuvchi oqimi

Moliya faqat o‘quvchi, guruh, to‘lov sanasi va **Berdi / Bermadi** holatini ko‘rsatadi. Dastlab to‘lov sanasi kelgan, bermaganlar chiqadi. Barchasi va Sana belgilanmagan filtrlari, qidiruv va guruh tanlash mavjud. Admin barcha, Teacher o‘z o‘quvchilarini belgilaydi. Xato belgi tasdiq orqali qaytariladi.

Student portalida faqat o‘z sanasi, holati va keyingi to‘lov sanasi ko‘rinadi. Avvalgi to‘lanmagan davrlar ham ko‘rsatiladi. Kassa, maosh va moliyaviy statistika ekranlari olib tashlangan. SMS eslatmalarni admin oldindan ko‘rib, qo‘lda yuboradi. Avtomatik eslatmalar yo‘q.

## 12 darslik qoida

- Birinchi dars sinov; ikkinchi jadvaldagi darsdan 12 darslik to‘lov boshlanadi (2–13-darslar). Keyingi to‘lov 14-darsda.
- Har bir o‘quvchi/guruh uchun alohida hisob yuritiladi. Davomat va kech to‘lash sanalarni siljitmaydi. Qo‘shimcha darslar hozircha hisoblanmaydi.
- Har bir davr alohida saqlanadi: keyingi davr avvalgi Bermadi holatini o‘chirmaydi. Berdi aynan tanlangan davrni belgilaydi.
- Mavjud o‘quvchiga **Keyingi to‘lov sanasidan**, yangi o‘quvchiga **Birinchi sinov darsidan** tanlanadi. Sana bir marta kiritiladi va guruhning dars kuniga mos kelishi kerak. Sozlanmagan o‘quvchi avtomatik qarzdor hisoblanmaydi.
- Davrning 12 dars sanasi saqlanadi. Keyingi davr joriy guruh jadvali asosida boshlanadi; jadval o‘chirilsa yangi davr tuzilmaydi. Bayramlar va bekor qilingan alohida darslar uchun istisnolar hozircha yo‘q.
- Sana va hisoblash hududi Asia/Tashkent. Summa kiritish talab qilinmaydi.

## Baza va chiqarish

Node 24+, `npm ci`, backend uchun `.env.example` asosidagi konfiguratsiya kerak. `DATABASE_URL` faqat serverda ishlatiladi. Backendning cheklangan `epchil_finance_backend` roli saqlanadi; `.env.admin` migratsiya uchun yuqori huquqli ulanishdir va gitga kirmaydi. PostgreSQL TLS sertifikati `server/config.js` orqali tekshiriladi. `STUDENT_SESSION_SECRET` kamida 32 belgidan iborat bo‘lsin.

Mavjud bazada frontend/backendni chiqarishdan oldin **20261206175010_simple_billing.sql** migratsiyasini odatdagi Supabase migratsiya jarayonida qo‘llang. CLI orqali qo‘lda provisioning ishlatiladigan o‘rnatishda `npm run finance:admin -- billing-schema` shu migratsiyani bir marta qo‘llaydi. U faqat yangi private jadvallar va backend ruxsatlarini qo‘shadi. Eski to‘lovlar, hisoblar va pul yozuvlari o‘zgarmaydi; ulardan Berdi/Bermadi taxmin qilinmaydi.

Yangi bazada barcha `supabase/migrations` fayllari ketma-ket qo‘llanishi kerak: ledger, backend access, legacy bot protection, simple billing, payment SMS. Eski `schema` CLI amali faqat boshlang‘ich ledgerni yaratadi va yolg‘iz o‘zi yetarli emas. Teacher xaritalari va Auth a’zoligi avvalgi provisioning usulida yaratiladi (`migrate`, `teachers`, `member`). Teacher `legacyId` qiymati `public.appdata.teacher_id` bilan mos kelishi kerak.

Migratsiyadan keyin Admin yoki Teacher **Moliya → Sana belgilanmagan** orqali boshlanish sanalarini belgilaydi. Jadval bo‘lmasa, avval guruh sozlamalarida dars kunlarini kiriting. Yangi kod migratsiyasiz ishlayotgan bazaga chiqarilmasin.

## Server interfeyslari va ruxsatlar

- `GET /api/finance/session`: Supabase Auth sessiyasining serverdagi roli va Teacher xaritasi.
- `GET /api/finance/billing`: `{actor, revision, state: {rows, teachers}}`. Teacher faqat o‘z ro‘yxatini oladi. Yetishmagan boshlangan davrlar markaz revision lock‘i ostidagi tranzaksiyada yaratiladi.
- `POST /api/finance/commands`: `{key: UUID, revision: integer, type, payload}`. `billing_setup` uchun `{studentKey, mode: "trial" | "next", start}`; `billing_mark` uchun `{cycleId, paid: boolean}`. O‘quvchi va guruh server ro‘yxatidan olinadi. Belgilash auditga oldingi/keyingi holat bilan yoziladi. Takroriy bir xil kalit oldingi natijani qaytaradi; eskirgan revision 409 beradi.
- `POST /api/education/student-billing-session`: `{token: groupSession, studentId, pin}`. Server PINni tekshirib, o‘quvchi va guruhga bog‘langan imzolangan sessiya beradi. PIN almashtirilsa yoki bekor qilinsa sessiya yaroqsiz bo‘ladi. Noto‘g‘ri PIN uchun 15 daqiqada 5 urinish cheklovi server jarayoni doirasida ishlaydi.
- `POST /api/education/student-billing`: `{token: personalSession}`. Faqat `{rows: [{id, configured, dueDate, nextDueDate, paid}]}` qaytariladi; boshqa o‘quvchi ma’lumoti va xodimning to‘liq snapshoti berilmaydi.

Guruh proyeksiyasi PIN o‘rniga `hasPin` qaytaradi; profil PIN tekshiruvi serverda bajariladi. Browserga private `finance.billingplans` va `finance.billingcycles` jadvallarining bevosita ruxsati yo‘q. RLS va backend siyosatlari migratsiyada berilgan.

Eski `/state`, `/reports` va ledger buyruqlari tarix/texnik moslik uchun saqlangan. Ularning oylik, summa, kassa va maosh hisoblari yangi ikkilik to‘lov holatini o‘zgartirmaydi.

## Tekshirish va zaxira

`npm run test:finance` hisoblash, tranzaksiyalar, rollar, PIN sessiyalari va eski backup bilan moslikni tekshiradi. `npm run test:finance:ui` haqiqiy test API orqali desktop va mobile ekranlarda Admin, Teacher va Student oqimlarini tekshiradi. `npm run lint` va `npm run build` bajariladi.

Backup v3 to‘lov va SMS jurnallarini ham oladi. V1/V2 arxivlar bo‘sh SMS jurnali bilan, V1 esa bo‘sh yangi to‘lov jadvallari bilan tiklanadi; ulardan to‘lov holati yaratilmaydi. Tiklash faqat bo‘sh bazaga bajariladi. Jonli bazaning zaxirasini odatdagi tartibda saqlang.


## Eskiz orqali to‘lov SMSlari

Faqat Admin → Moliya → SMS yuborish orqali ochiladi. **3 kun ichida**, **Bugun**, **Kechikkan** ro‘yxatlaridan tanlang, raqam va aniq matnni ko‘ring, so‘ng **Tasdiqlash va yuborish**ni bosing. Ota-onaning to‘g‘ri raqami birinchi tanlov; u yo‘q yoki yaroqsiz bo‘lsa o‘quvchiniki ishlatiladi. Raqam bo‘lmasa sabab ko‘rsatiladi. Summalar va yangi statistikalar yo‘q.

Yaqinlashayotgan keyingi davr hali bazada yaratilmagan bo‘lsa ham jadvaldan aniqlanadi. Har bir o‘quvchi/guruh uchun eng eski to‘lanmagan davr ustun turadi; bir nechta qarz bitta xabarga birlashtiriladi. Matnlar `Epchil:` bilan boshlanadi. Oddiy apostrof ishlatiladi; GSM-7 kengaytmalari va Unicode UTF-16 uzunligiga qarab qismlar soni tasdiqlashdan oldin ko‘rsatiladi. Bir o‘quvchi/guruh/raqamga Toshkent sanasi bo‘yicha bir kunda qayta urinish bloklanadi. Bir ota-onaning turli farzandlari alohida o‘quvchi hisoblanadi.

### Faollashtirish

1. [Eskiz](https://eskiz.uz/uz/sms) hisobini markazning yuridik shaxsi nomidan oching, shartnoma, balans va provayder talab qilgan uchta xizmat xabari shablonini faollashtiring. Shlyuz login/paroli Eskiz kabinetining SMS-shlyuz bo‘limidan olinadi. API: [Eskiz qo‘llanmasi](https://documenter.getpostman.com/view/663428/TVK5eMco?version=latest).
2. `20261206183824_payment_sms.sql` migratsiyasini odatdagi tartibda qo‘llang. Qo‘lda provisioning uchun `npm run finance:admin -- sms-schema` uni bir marta qo‘llaydi. `sms_batches` va `sms_messages` private jadvallari RLS va cheklangan backend ruxsatlari bilan yaratiladi. Migratsiya jonli bazaga avtomatik qo‘llanmaydi.
3. Faqat backend muhitiga `ESKIZ_EMAIL`, `ESKIZ_PASSWORD`, `ESKIZ_FROM` yozing. `ESKIZ_FROM` hisobingizda ruxsat berilgan umumiy raqam yoki tasdiqlangan yuboruvchi nomi bo‘lishi kerak. SMS matnidagi “Epchil” yozuvi avtomatik alfa-nom ochmaydi.
4. Shablonlar provayderda tasdiqlangach `SMS_TEMPLATES_APPROVED=true`; jonli yuborishni yoqish uchun `SMS_ENABLED=true` belgilang va backendni qayta ishga tushiring. Ikkalasi ham sukut bo‘yicha false. Sozlanmagan paytda ro‘yxat va preview ishlaydi, tasdiqlab yuborish bloklanadi. `VITE_*` ichiga SMS maxfiy ma’lumotlarini qo‘ymang.
5. Ishga tushirishda avval markaz administratorining o‘z raqamida alohida tasdiqlangan sinov bajaring. Avtomatik sinovlar faqat soxta provayderdan foydalanadi; hech qaysi test jonli SMS yubormaydi.

### API va yuborish jurnali

Barcha `/api/finance/sms/*` endpointlari haqiqiy Supabase Auth sessiyasi va faol **admin** a’zoligini talab qiladi, javoblar `Cache-Control: no-store` bilan beriladi. Teacher va Student SMS raqamlari yoki jurnaliga kira olmaydi.

- `GET /candidates?category=upcoming|today|overdue`: tayyor matn, raqam, qismlar, o‘zgarish fingerprinti va yuborilmaslik sababi. Phone ma’lumotlari odatdagi billing/Student snapshotiga qo‘shilmaydi.
- `POST /preview`: `{key: UUID, category, selections: [{studentKey, fingerprint}]}`. 1–100 o‘quvchi; client matni yoki raqamiga ishonilmaydi. Bir xil kalit qayta yuborilsa mavjud preview qaytadi.
- `POST /batches/:id/send`: `{confirmed:true}`. Bir so‘rovda eng ko‘pi 5 ta draft claim qilinadi; sana, telefon, matn, Berdi/Bermadi va shu kundagi urinish yana tekshiriladi. O‘zgargan/yopilgan yozuvlar skip qilinadi. Har bir tarmoq so‘rovi kutiladi; cron, fire-and-forget yoki sahifa qayta ochilganda o‘z-o‘zidan yuborish yo‘q.
- `GET /batches/:id`, `GET /history`: aniq natijalar va oxirgi 20 ro‘yxat. Brauzer yopilsa tugamagan draftlar tarixdan ko‘rib tasdiqlanib davom ettiriladi. To‘xtatish tugmasi keyingi paketlarni boshlamaydi; boshlangan so‘rov tugaydi.
- `POST /batches/:id/status`: hali yakunlanmagan 5 ta provayder ID holatini yangilaydi. Bir nechta xabar bo‘lsa qayta tekshiring. Ochiq webhook endpointi yo‘q.

Jurnal o‘quvchi/guruh, qabul qiluvchi, aniq matn, davr, sana, yuborgan admin, provayder ID va holat tarixini saqlaydi. Tranzaksiya lock‘i va partial unique index parallel/takroriy yuborishga to‘sqinlik qiladi. Provayder tarmoq so‘rovi paytida DB lock ushlab turilmaydi; to‘lov holati claim oldidan tekshiriladi. Claimdan keyin amalga oshirilgan to‘lov boshlangan SMSni qaytarib ololmaydi.

Eskiz `waiting` javobi **Qabul qilindi**, faqat `DELIVERED` holati **Yetkazildi** bo‘ladi. Timeout/5xx yoki tushunarsiz javob **Natija noma’lum**; avtomatik qayta urinish yo‘q. 60 soniyadan ortiq `sending` yozuvlar ham noma’lum deb saqlanadi. Faqat aniq 401 javobi tokenni yangilab bir marta qayta bajariladi. Status olishdagi xato yangi SMS yubormaydi. Vercel API vaqti 60 soniyaga sozlangan, provayder so‘rovlari 5 soniyada timeout bo‘ladi.

Eskiz tokeni server xotirasida saqlanadi; parol, token va xom provayder xatolari browserga yoki jurnallarga chiqarilmaydi. Provayder kalitlari backupga kirmaydi; SMS jurnali backup v3 tarkibida saqlanadi.
