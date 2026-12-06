# Admin va Teacher moliya tizimi

## Natija va chegaralar

Mavjud React/Vite ilovasi saqlanadi. Adminning Moliya bo‘limi to‘lov, hisob, kassa, xarajat, maosh, hisobot va davr yopilishini boshqaradi. Teacher faqat o‘z guruhi hisoblari va shaxsiy maoshini ko‘radi; avans yoki tuzatish so‘raydi. Gamifikatsiya alohida yordamchi modul bo‘lib qoladi. Teacher kalkulyatori taxminiy hisob sifatida saqlangan.

Bitta markaz, UZS, Asia/Tashkent. Payment gateway, filiallar, soliq va fiskal chek integratsiyasi kiritilmagan. To‘lov tasdig‘i ichki hujjatdir.

Supabase connector ushbu loyihani qamramagani uchun jonli ulanish PostgreSQL orqali, rasmiy Supabase CA sertifikati bilan tekshiriladi. Migratsiya oldidan public jadvallar va ularning ruxsatlaridan himoyalangan lokal zaxira olinadi. Lokal PostgreSQL/PGlite testlari alohida, jonli ulanish va rollar sinovi esa deploy jarayonida bajariladi.

## Ishga tushirish

Node 24+ va `npm ci` ishlating. `server/certs/supabase-ca.crt` rasmiy Supabase Root 2021 CA sertifikati; TLS server nomi va sertifikat zanjiri tekshiriladi. Sertifikatni yangilash manbasi: https://supabase.com/docs/guides/platform/ssl-enforcement . Backend `.env` uchun `.env.example` ni asos qiling. `.env` cheklangan `epchil_finance_backend` ulanishini oladi; `.env.admin` faqat migratsiya va Auth provisioning uchun yuqori huquqli, gitga kirmaydigan lokal konfiguratsiyadir. `DATABASE_URL` moliya sxemasining egasi yoki kerakli huquqlarga ega, faqat serverda ishlatiladigan PostgreSQL ulanishi bo‘lishi kerak. `FINANCE_SUPABASE_ANON_KEY` yoki `SUPABASE_ANON_KEY` orqali haqiqiy Auth sessiyasi tekshiriladi. `FINANCE_SUPABASE_URL` hosting integratsiyasi boshqaradigan URL ustidan aniq loyiha manzilini tanlash imkonini beradi. Kalitlar VITE o‘zgaruvchilariga yozilmaydi. `STUDENT_SESSION_SECRET` kamida 32 belgili tasodifiy qiymat bo‘lsin. `PGSSL=disable` faqat lokal bazaga mos.

1. Mavjud `appdata`, `group_passwords`, `snapshots`, ularning ustunlari va amaldagi ruxsatlarini tekshiring. Mavjud bazadan to‘liq zaxira oling. Oldingi kodda server maxfiy kalitlari bo‘lgan: yangi moliyani production’da yoqishdan oldin ularni almashtirib, faqat server muhitiga joylashtiring. Auth foydalanuvchilarining UUID/email xaritasini tayyorlang.
2. Avval nusxa/staging bazada `npm run finance:admin -- schema` bajaring. Bu finance sxemasini yaratadi va eski jadvallarga browserning to‘g‘ridan-to‘g‘ri kirishini yopadi. Frontend va backend shu o‘zgarish bilan bir vaqtda chiqarilishi kerak; eski clientlar yangi ruxsat modelida ishlamaydi.
3. Ko‘chirishni ko‘ring: `npm run finance:admin -- migrate --cutover 2027-01-01`. Tarif yoki jadval yetishmasa, hisobotdagi yozuvlarni tuzating. Narxlar Admin tomonidan keyin qo‘lda belgilanadigan holatda `--allow-unpriced` bilan o‘quvchilar tarifsiz ulanadi; hisob va qarz yaratilmaydi. `main` eski arxiv qatori va bo‘sh Teacher profillari faol moliyaga ko‘chirilmaydi. Markazning standart tarifi Admin tomonidan tasdiqlangan bo‘lsa `--default-fee 400000` kabi aniq qiymat bering; bu sukut qiymati emas.
4. Hisobot tekshirilgach shu buyruqqa `--apply` qo‘shing. Bitta ko‘chirish sanasidan foydalaning. Qayta bajarish dublikat yaratmaydi.
5. Supabase Auth ichida xodimlarning shaxsiy hisoblarini yarating. Mavjud Auth foydalanuvchisini biriktiring: `npm run finance:admin -- member --user AUTH_UUID --role admin`. Teacher ID xaritasi: `npm run finance:admin -- teachers`. Teacher uchun `member --user AUTH_UUID --role teacher --teacher FINANCE_TEACHER_UUID` bajaring. Skript email yubormaydi va parol yaratmaydi. Kirishni bekor qilish: `npm run finance:admin -- deactivate --user AUTH_UUID`; keyingi API so‘rovi rad etiladi.
6. `npm run dev` yoki Vercel orqali frontend/API ni ishga tushiring. Admin / Teacher kirishida email va parol ishlatiladi. Eski umumiy xodim parollari bekor qilingan. Student guruh paroli bilan qayta kiradi.
7. Moliya → Kassa orqali hisoblar va tekshirilgan boshlang‘ich qoldiqlarni kiriting. Eski qarz bo‘lsa Sozlamalar → Boshlang‘ich qarz orqali sabab bilan kiriting. Eski oldindan to‘lovni yangi tizimda boshlang‘ich sana bilan alohida qayd eting; shu summani boshlang‘ich kassa qoldig‘iga ikkinchi marta qo‘shmang.
8. Teacher maosh shartlarini kiriting, oylik hisoblarni chiqaring, bir nazorat oyining summalarini eski hisob bilan solishtiring. Shundan so‘ng ishlab turgan bazaga xuddi shu tartibda o‘ting.

Mahalliy skript production’ga o‘z-o‘zidan ulanmaydi. `schema`, `migrate --apply`, `member` va `restore` ko‘rsatilgan `DATABASE_URL` bazasini o‘zgartiradi. `.env` va backup fayllarini gitga qo‘shmang.

## Hisob qoidalari

- Har bir guruhga yozilishning boshlanish/tugash/muzlatish davri bor. Bir xil guruhdagi kesishuvchi yozilish rad etiladi. Guruh ko‘chirishda o‘quvchi identifikatori saqlanadi va oldingi davr yangi davrdan bir kun oldin tugaydi.
- Tarif ustuvorligi: o‘quvchi → guruh → markaz. Tarif amal qilish sanasi bilan yuritiladi. Nol tarif grantdir.
- Hisob: oylik tarifning shu oydagi reja darslariga nisbati. Faol davrdagi darslar olinadi. Oddiy kelmaslik qarzni kamaytirmaydi. Jadval yoki tarif yo‘q bo‘lsa hisob chiqarilmaydi.
- Chiqarilgan hisob tarif/darslar/o‘quvchi/guruh/Teacher nusxasini saqlaydi. Jadval, guruh yoki tarifni keyin o‘zgartirish eski summani almashtirmaydi. Muzlatish yoki ko‘chirish eski hisobga ta’sir qilsa Admin izohli tuzatish kiritadi.
- Standart muddat oyning 10-kuni; undan keyingi qabulda boshlanish sanasidan uch kun. To‘lov sanasi va hisob oyi mustaqildir.
- Qisman va oldindan to‘lov, bir to‘lovni bir nechta hisobga taqsimlash qo‘llanadi. Qoldiq kredit kassa kirimiga ikkinchi marta yozilmaydi. Taqsimlash ro‘yxatida eski qarz oldin taklif qilinadi.
- Qaytarishdan oldin kerakli taqsimot ajratiladi. Revers asl pul hisobida bajariladi. To‘lovlar o‘chirilmaydi. Xarajat va maosh pul amallari ham revers bilan tuzatiladi; hisobdan chiqarilgan avans uchun maoshga tuzatish kerak. Audit o‘zgarishdan oldingi va keyingi qiymatlarni saqlaydi. Kassadan qoldiqdan ortiq pul chiqarilmaydi.
- Naqd kassa va bank alohida. Ichki o‘tkazma, boshlang‘ich qoldiq va egasi mablag‘i kurs daromadi emas. Xarajat majburiyati va uning haqiqiy to‘lovi alohida.
- Maosh: tushumdan foiz, belgilangan oylik yoki tasdiqlangan darsbay model. Bir Teacher’ning shartnoma davrlari kesishmaydi. Belgilangan oylik qisman faol oyda kalendar kunlariga taqsimlanadi.
- Foizli maosh to‘lovning asl dars davridagi shartlar bo‘yicha hisoblanadi. Kelajak dars oyiga oldindan to‘lov oldinroq maoshga kirmaydi. Kech tushgan pul keyingi hisobga bir marta kiradi.
- Manba o‘zgargan qoralama maosh tasdiqlanmaydi: qayta hisoblash talab qilinadi. Bonus/ushlanma qoralamaning yakuniy summasi va sababi bilan yoziladi. Tasdiqlangan maosh o‘zgartirilmaydi.
- Avans bir marta hisobdan chiqariladi. Keyingi davrdagi to‘lovni qaytarish manfiy maosh tuzatishini yaratishi mumkin; bu oldingi to‘langan maoshni o‘zgartirmaydi va keyingi ijobiy maoshdan qoplanadi.
- Oy yopilishi tugagan oy uchun, oyning oxirgi kuniga tegishli qoldiq bilan bajariladi. Oy yopilishida qoralama maoshlar, taqsimlanmagan pullar va kassa solishtirishlari tekshiriladi. Oldindan to‘lov uchun kelajak hisobi yaratilib taqsimlanadi. Farq qayd etilgach hisob qayta solishtiriladi. Yopiq davrda pul/hisob amallari bloklanadi; Admin sabab bilan qayta ochishi mumkin.
- Summalar butun so‘m; yakuniy hisob eng yaqin so‘mga yaxlitlanadi. Kiritish oralig‘i bitta summa uchun 0–1 000 000 000 000 so‘m; to‘lovlarda musbat summa talab qilinadi.

## Migratsiya va zaxira

Legacy Teacher/guruh/o‘quvchi ID’lari xaritalanadi. Eski to‘lovlar manba ID, sana, oy va izohi bilan o‘zgartirilmaydigan tarix sifatida ko‘chadi. Ular bugungi kassa qoldig‘i yoki yangi oldindan to‘lov deb hisoblanmaydi. Tarixiy tarif noma’lum bo‘lgani uchun eski qarz avtomatik o‘ylab topilmaydi. Teacher kalkulyatoridagi avans haqiqiy pul to‘lovi deb olinmaydi. Boshlang‘ich qarzdan tushgan pul foizli maoshga avtomatik qo‘shilmaydi: tarixiy shartlar aniq bo‘lsa Admin izohli maosh tuzatishi kiritadi.

To‘liq moliyaviy zaxira: `npm run finance:admin -- export --file /absolute/path/finance-backup.json`. U jadvallar, audit, membership, revision va idempotency yozuvlarini oladi; mavjud fayl ustiga yozmaydi. Oddiy Teacher eksport/import/snapshot yangi moliyaga ta’sir qilmaydi.

Tiklash: aynan shu sxema versiyasidagi bo‘sh moliyaviy bazada `npm run finance:admin -- restore --file /absolute/path/finance-backup.json`. Auth user UUID’lari oldindan mavjud bo‘lishi kerak. To‘ldirilgan moliyaviy baza ustiga tiklash rad etiladi. Tiklash bitta tranzaksiyada bajariladi.

Telegram backup ishlatilsa `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` , `CRON_SECRET` va webhook ishlatilsa `TELEGRAM_WEBHOOK_SECRET` sozlanadi. Mavjud kunlik backup moliya zaxirasini ham oladi; `/api/run-backup` Bearer CRON_SECRET talab qiladi. Production’da lokal JSON zaxirani alohida xavfsiz saqlash va tiklash sinovi ham bajarilsin.

Orqaga qaytishda avval pul yozishni to‘xtating, yangi jurnaldan zaxira oling va qoldiqlarni solishtiring. Eski snapshotni ishlayotgan moliya ustiga tiklamang.

## Texnik interfeys

`finance` sxemasi browserga ochilmagan. Har domenning yozuvlari alohida jadvalda saqlanadi; `appdata` JSON’iga moliya yozilmaydi. Backend PostgreSQL tranzaksiyasi va bitta markaz revision qatorining lock’i parallel buyruqlarni tartiblaydi.

- `GET /api/finance/session`: haqiqiy sessiyaning serverdagi roli va Teacher xaritasi.
- `GET /api/finance/state`: rolga mos snapshot, revision va asOf. Teacher uchun boshqa Teacher, markaz hisobi, xarajat va audit qaytarilmaydi.
- `POST /api/finance/commands`: `{key: UUID, revision: integer, type: string, payload: object}`. Bir xil key/actor/payload qayta yuborilsa oldingi natija qaytadi. Boshqa payload yoki eskirgan revision 409 qaytaradi. Xatoda butun tranzaksiya qaytariladi.
- `GET /api/finance/reports/YYYY-MM`: Admin uchun pul va hisoblangan natijalar.
- `/api/education/*`: eski o‘quv jarayonlari uchun sessiya bilan cheklangan adapter. Student faqat muddati cheklangan, imzolangan guruh sessiyasi bilan guruh proyeksiyasini oladi; `payments`, tariflar va Teacher parollari berilmaydi.

Student PIN ko‘rinishi mavjud portal bilan moslik uchun saqlangan; bu ish Student identifikatsiyasini to‘liq qayta loyihalash hisoblanmaydi. Yangi haqiqiy moliya faqat xodim sessiyasi orqali ochiladi.

## Tekshirish

- `npm run test:finance`: hisoblash, SQL, atomarlik, idempotency, revision, API ruxsatlari, zaxira/tiklash.
- `node --test tests/*.mjs`: mavjud o‘quv jarayonlari regressiyasi. Guruh paroli testi production o‘rniga lokal SQL bazasidan foydalanadi.
- `npm run test:finance:ui`: desktop va mobil Chromium’da haqiqiy React/API/SQL oqimi. Faqat Supabase Auth javobi test muhitida almashtiriladi.
- `npm run build` va `npm run lint`.

Brauzer sinovlari haqiqiy Safari yoki Telegram qurilma testi o‘rnini bosmaydi. Production ulanish, deploy va haqiqiy ma’lumotlar bilan yakuniy solishtirish alohida bajariladi.
