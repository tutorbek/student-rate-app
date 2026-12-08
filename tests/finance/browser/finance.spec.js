import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const admin = "11111111-1111-4111-a111-111111111111",
  teacher = "22222222-2222-4222-a222-222222222222";
async function login(page, role = "admin") {
  const uid = role === "admin" ? admin : teacher;
  const jwt =
    [
      { alg: "HS256", typ: "JWT" },
      {
        sub: uid,
        role: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
    ]
      .map((x) => Buffer.from(JSON.stringify(x)).toString("base64url"))
      .join(".") + ".test";
  await page.addInitScript(() => {
    if (sessionStorage.getItem("finance-test-initialized")) return;
    sessionStorage.setItem("finance-test-initialized", "true");
    localStorage.clear();
    localStorage.setItem("rsa_landing_lang", "uz");
    localStorage.setItem(
      "rsa_theme",
      matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    );
  });
  await page.route(
    "https://unwonvkemmmtdsinhcnn.supabase.co/**",
    async (route) => {
      if (route.request().url().includes("/auth/v1/token"))
        return route.fulfill({
          json: {
            access_token: jwt,
            refresh_token: "test-refresh",
            expires_in: 3600,
            token_type: "bearer",
            user: {
              id: uid,
              email: role + "@example.com",
              aud: "authenticated",
            },
          },
        });
      if (route.request().url().includes("/auth/v1/user"))
        return route.fulfill({
          json: { id: uid, email: role + "@example.com", aud: "authenticated" },
        });
      return route.fulfill({
        status: 500,
        json: { message: "Unexpected direct database request" },
      });
    },
  );
  await page.goto("/?auth=login");
  await page
    .getByRole("button", { name: "Admin / Teacher", exact: true })
    .click();
  await page.locator("#loginEmail").fill(role + "@example.com");
  await page.locator("#loginPassword").fill("test-password");
  await page.locator("form button[type=submit]").click();
  await expect(page.locator(".app-container")).toBeVisible();
  await page
    .getByRole("button", { name: "Moliya", exact: true })
    .filter({ visible: true })
    .click();
  await expect(page.locator(".sf-tabs")).toBeVisible();
}

async function openAll(page) {
  await page.getByRole("button", { name: "Barchasi", exact: true }).click();
}
async function ensureConfigured(page) {
  await openAll(page);
  const setup = page
    .locator("tbody tr")
    .filter({ hasText: "O‘quvchi" })
    .getByRole("button", { name: "Sanani belgilash", exact: true });
  if (await setup.count()) {
    const row = setup.locator("xpath=ancestor::tr");
    if ((await row.innerText()).includes("O‘quvchi")) {
      await setup.click();
      await page.getByRole("dialog").locator("[name=start]").fill("2026-11-13");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Saqlash", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeHidden();
    }
  }
}

test("finance groups filtered billing periods and downloads the current PDF report", async ({ page }, testInfo) => {
  const student = {
    studentId: "s1",
    studentName: "G‘ayrat Karimov",
    teacherId: "teacher-a",
    teacherName: "Aziza",
    groupId: "g2",
    groupName: "Guruh 2",
    days: ["mon"],
    key: '["teacher-a","s1","g2"]',
    configured: true,
  };
  const unpaid = { dueDate: "2025-02-03", nextDueDate: "2025-04-28", paid: false };
  const rows = [
    {
      ...student,
      ...unpaid,
      id: "different-teacher",
      teacherId: "teacher-b",
      teacherName: "Botir",
      studentName: "Hasan Salimov",
      key: '["teacher-b","s1","g2"]',
    },
    { ...student, ...unpaid, id: "unpaid-cycle" },
    {
      ...student,
      id: "paid-cycle",
      dueDate: "2024-11-11",
      nextDueDate: "2025-02-03",
      paid: true,
      paidAt: "2024-11-12T21:25:00.000Z",
    },
    {
      ...student,
      id: "unset",
      studentId: "s2",
      studentName: "Ўктам Қодиров",
      key: '["teacher-a","s2","g2"]',
      configured: false,
    },
    ...Array.from({ length: 52 }, (_, index) => ({
      ...student,
      ...unpaid,
      id: `long-${index}`,
      groupId: "g10",
      groupName: "Guruh 10",
      studentId: `long-${index}`,
      studentName: `O‘quvchi ${index + 1}`,
      key: JSON.stringify(["teacher-a", `long-${index}`, "g10"]),
    })),
  ];
  await page.route("**/api/finance/billing", (route) => route.fulfill({
    json: { actor: { role: "admin" }, state: { rows }, revision: 1 },
  }));
  await login(page);
  await expect(page.getByText("Jami 54 nafar o‘quvchi")).toBeVisible();
  await expect(page.getByText("Ўктам Қодиров")).toHaveCount(0);
  await openAll(page);
  await expect(page.getByText("Jami 55 nafar o‘quvchi")).toBeVisible();
  await expect(page.locator(".sf-group h2")).toHaveText(["Guruh 2", "Guruh 2", "Guruh 10"]);
  const azizaGroup = page.getByRole("table", { name: "Guruh 2 (Aziza)" });
  await expect(azizaGroup.locator("tbody tr")).toHaveCount(3);
  await expect(azizaGroup.getByText("Belgilangan sana 13.11.2024")).toBeVisible();

  const pdfButton = page.getByRole("button", { name: "PDF yuklab olish" });
  async function downloadReport(name) {
    const [file] = await Promise.all([page.waitForEvent("download"), pdfButton.click()]);
    expect(file.suggestedFilename()).toMatch(/^Moliya-\d{4}-\d{2}-\d{2}\.pdf$/);
    const path = testInfo.outputPath(name);
    await file.saveAs(path);
    expect((await readFile(path)).subarray(0, 5).toString()).toBe("%PDF-");
  }
  await downloadReport("moliya-barchasi.pdf");

  await page.getByRole("combobox", { name: "O‘qituvchi" }).click();
  await page.getByRole("option", { name: "Aziza", exact: true }).click();
  await expect(page.getByText("Jami 54 nafar o‘quvchi")).toBeVisible();
  await page.getByRole("combobox", { name: "Guruh" }).click();
  await page.getByRole("option", { name: "Guruh 2", exact: true }).click();
  await expect(page.getByText("Jami 2 nafar o‘quvchi")).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Qidiruv" });
  await search.fill("Karimov");
  await expect(page.getByText("Jami 1 nafar o‘quvchi")).toBeVisible();
  await expect(azizaGroup.locator("tbody tr")).toHaveCount(2);
  await downloadReport("moliya-filtrlangan.pdf");
  await search.fill("Mavjud emas");
  await expect(page.getByText("Jami 0 nafar o‘quvchi")).toBeVisible();
  await expect(pdfButton).toBeDisabled();
});

test("Admin sets a date and marks individual 12-lesson periods without statistics", async ({
  page,
}, testInfo) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await ensureConfigured(page);
  const row = page.locator("tbody tr").filter({ hasText: "O‘quvchi" }).first();
  if (await row.getByRole("button", { name: "Belgini qaytarish" }).count()) {
    await row.getByRole("button", { name: "Belgini qaytarish" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Qaytarish", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await row.getByRole("button", { name: "Berdi", exact: true }).click();
  await expect(
    row.getByRole("cell", { name: "Berdi", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".sf-tabs")).toBeVisible();
  await openAll(page);
  const persisted = page
    .locator("tbody tr")
    .filter({ hasText: "O‘quvchi" })
    .first();
  await expect(
    persisted.getByRole("cell", { name: "Berdi", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".finance-kpis")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Kassa", exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: testInfo.outputPath("simple-finance.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("failed setup keeps the date, native dialog traps focus and Escape closes it", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("button", { name: "Sana belgilanmagan" }).click();
  const setup = page
    .getByRole("button", { name: "Sanani belgilash", exact: true })
    .first();
  await setup.click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=start]").fill("2026-11-13");
  await page.route("**/api/finance/commands", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Sinov: saqlash bajarilmadi." },
    }),
  );
  await dialog.getByRole("button", { name: "Saqlash", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Sinov: saqlash bajarilmadi.",
  );
  await expect(dialog.locator("[name=start]")).toHaveValue("2026-11-13");
  await dialog.locator("select").focus();
  await page.keyboard.press("Shift+Tab");
  // Native modal focus cannot escape to the underlying page.
  expect(
    await dialog.evaluate(
      (d) =>
        d.contains(document.activeElement) ||
        document.activeElement === document.body,
    ),
  ).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
test("Teacher marks and reverses own payments through the real API", async ({
  page,
}) => {
  await login(page, "teacher");
  await expect(
    page.getByRole("button", { name: "SMS yuborish", exact: true }),
  ).toHaveCount(0);
  await ensureConfigured(page);
  const row = page.locator("tbody tr").filter({ hasText: "O‘quvchi" }).first();
  if (await row.getByRole("button", { name: "Berdi", exact: true }).count()) {
    await row.getByRole("button", { name: "Berdi", exact: true }).click();
    await expect(
      row.getByRole("cell", { name: "Berdi", exact: true }),
    ).toBeVisible();
  }
  await row.getByRole("button", { name: "Belgini qaytarish" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Qaytarish", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(
    row.getByRole("cell", { name: "Bermadi", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("O‘qituvchi", { exact: true })).toHaveCount(0);
});
test("Student portal displays only personal payment status", async ({
  page,
  request,
}, testInfo) => {
  const loginResponse = await request.post("/api/education/student-login", {
    data: { password: "group" },
  });
  const session = await loginResponse.json();
  await page.addInitScript(
    ({ session }) => {
      localStorage.clear();
      localStorage.setItem("rsa_landing_lang", "uz");
      localStorage.setItem("rsa_role", "student");
      localStorage.setItem("rsa_authenticated", "true");
      localStorage.setItem("rsa_teacher_id", session.teacherId);
      localStorage.setItem(
        "rsa_student_groups",
        JSON.stringify([
          {
            teacherId: session.teacherId,
            groupId: session.groupId,
            groupName: session.groupName,
          },
        ]),
      );
      localStorage.setItem(
        "rsa_group_sessions",
        JSON.stringify({
          [session.teacherId + ":" + session.groupId]: session,
        }),
      );
      localStorage.setItem("rsa_student_group_id", String(session.groupId));
      localStorage.setItem("rsa_pinned_student_" + session.groupId, "s1");
      localStorage.setItem("rsa_pinned_student_pin_" + session.groupId, "1234");
      localStorage.setItem("rsa_pinned_student_id", "s1");
      localStorage.setItem("rsa_student_portal_tab", "main");
    },
    { session },
  );
  await page.goto("/");
  const payment = page.getByRole("region", { name: "Mening to‘lovim" });
  await expect(payment).toBeVisible();
  await expect(
    payment.getByText("Keyingi to‘lov", { exact: true }),
  ).toBeVisible();
  await expect(
    payment.getByRole("button", { name: "Berdi", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("student-payment.png"),
    fullPage: true,
  });
});

test("Admin previews and explicitly sends payment SMS, then checks delivery", async ({
  page,
}, testInfo) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await page.getByRole("button", { name: "SMS yuborish", exact: true }).click();
  const panel = page.getByRole("region", { name: "SMS eslatmalar" });
  await panel.getByRole("button", { name: "Kechikkan", exact: true }).click();
  const name = "SMS " + testInfo.project.name;
  await panel.getByRole("checkbox", { name: new RegExp(name) }).check();
  await panel.getByRole("button", { name: /SMSni ko‘rish/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("SMSni tasdiqlash");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(name, { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Epchil:/)).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("sms-preview.png"),
    fullPage: true,
  });
  await dialog
    .getByRole("button", { name: "Tasdiqlash va yuborish", exact: true })
    .click();
  await expect(dialog.getByText(/Qabul qilindi/)).toBeVisible();
  await dialog
    .getByRole("button", { name: "Yetkazilishni tekshirish" })
    .click();
  await expect(dialog.getByText(/Yetkazildi/)).toBeVisible();
  await dialog.getByRole("button", { name: "Yopish", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    panel.getByRole("checkbox", { name: new RegExp(name) }),
  ).toBeDisabled();
  await panel
    .getByRole("button", { name: "Yuborish tarixi", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Natijalarni ko‘rish" }).first(),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("sms-history.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});

test("Unconfigured SMS shows the preview but disables actual confirmation", async ({
  page,
}, testInfo) => {
  await login(page);
  await page.route(
    "**/api/finance/sms/candidates?category=*",
    async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: { ...body, ready: false, reason: "Eskiz hisobi sozlanmagan." },
      });
    },
  );
  await page.route("**/api/finance/sms/preview", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({
      response,
      json: { ...body, ready: false, setupReason: "Eskiz hisobi sozlanmagan." },
    });
  });
  await page.getByRole("button", { name: "SMS yuborish", exact: true }).click();
  const panel = page.getByRole("region", { name: "SMS eslatmalar" });
  await panel.getByRole("button", { name: "Kechikkan", exact: true }).click();
  // Another draft can be previewed even when actual sending is disabled.
  await panel
    .getByRole("checkbox", {
      name: new RegExp("SMS disabled " + testInfo.project.name),
    })
    .check();
  await panel.getByRole("button", { name: /SMSni ko‘rish/ }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Tasdiqlash va yuborish" }),
  ).toBeDisabled();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Yopish", exact: true })
    .click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Eskiz hisobi sozlanmagan." }),
  ).toBeVisible();
});

test('Finance filters, long names and dialogs fit narrow and tablet screens', async ({ page }, testInfo) => {
  await page.route('**/api/finance/billing', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.state.rows = body.state.rows.map(row => ({ ...row, studentName: 'AbdurahmonAbdullayev'.repeat(4), groupName: 'Robototexnika va dasturlash — kechki guruh' }));
    await route.fulfill({response, json: body});
  });
  await login(page);
  await openAll(page);
  for (const width of [320, 768]) {
    await page.setViewportSize({width, height: 640});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const table = page.locator('.sf-table-wrap');
    expect(await table.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
    await page.getByRole('combobox', {name: 'O‘qituvchi', exact: true}).click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
  }
  await page.getByRole('searchbox', {name: 'Qidiruv'}).fill('no matching name');
  await expect(page.getByText('Tanlangan filtrlar bo‘yicha o‘quvchi topilmadi.')).toBeVisible();
  await page.getByRole('button', {name: 'Filtrlarni tozalash'}).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await page.getByRole('button', {name: 'Sana belgilanmagan', exact: true}).click();
  await page.getByRole('button', {name: 'Sanani belgilash', exact: true}).first().click();
  await page.setViewportSize({width: 320, height: 360});
  const dialog = page.getByRole('dialog');
  const save = dialog.getByRole('button', {name: 'Saqlash', exact: true});
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
  await page.screenshot({path: testInfo.outputPath('finance-small-dialog.png')});
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('Long SMS previews scroll without covering confirmation controls', async ({ page }, testInfo) => {
  await login(page);
  await page.route('**/api/finance/sms/preview', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.items = Array.from({length: 30}, (_, i) => ({...body.items[0], id: `preview-${i}`, studentName: `O‘quvchi ${i + 1}`}));
    await route.fulfill({response, json: body});
  });
  await page.getByRole('button', {name: 'SMS yuborish', exact: true}).click();
  await page.getByRole('button', {name: 'Kechikkan', exact: true}).click();
  await page.getByRole('checkbox', {name: /SMS disabled/}).first().check();
  await page.getByRole('button', {name: /SMSni ko‘rish/}).click();
  await page.setViewportSize({width: 320, height: 640});
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', {name: 'Tasdiqlash va yuborish'})).toBeInViewport();
  const content = dialog.locator('.sms-preview-content');
  expect(await content.evaluate(el => el.scrollHeight > el.clientHeight)).toBeTruthy();
  await content.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(content.getByText('O‘quvchi 30', {exact: true})).toBeInViewport();
  await expect(dialog.getByRole('button', {name: 'Yopish', exact: true})).toBeInViewport();
  await expect(page.locator('.mobile-bottom-navbar')).toBeHidden();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
  await page.screenshot({path: testInfo.outputPath('sms-long-preview.png')});
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
