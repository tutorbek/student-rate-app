import { test, expect } from "@playwright/test";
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
  if (role === "admin")
    await page
      .getByRole("button", { name: "Moliya", exact: true })
      .filter({ visible: true })
      .click();
  await expect(page.locator(".finance-tabs")).toBeVisible();
}
test("Admin records a payment through the real API and reviews cash, salary and expenses", async ({
  page,
}, testInfo) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.locator("input[type=month]").fill("2026-09");
  await expect(
    page.getByRole("cell", { name: "O‘quvchi" }).first(),
  ).toBeVisible();
  // Both projects share a database; record a small partial payment each time.
  await page.getByRole("button", { name: "To‘lov", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator("[name=amount]").fill("10000");
  await dialog.locator("[name=date]").fill("2026-09-20");
  await dialog.getByRole("button", { name: "Tasdiqlash", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("status").filter({ hasText: "Amal serverda saqlandi." }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Moliya bo‘limlari" })
    .getByRole("button", { name: "Kassa", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pul hisoblari" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Moliya bo‘limlari" })
    .getByRole("button", { name: "Xarajatlar", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Xarajat qo‘shish" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Moliya bo‘limlari" })
    .getByRole("button", { name: "Maoshlar", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Maosh shartlari" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Moliya bo‘limlari" })
    .getByRole("button", { name: "Hisobotlar", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Guruhlar kesimi" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("finance.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});
test("failed payment keeps entered values, modal traps focus and Escape restores it", async ({
  page,
}) => {
  await login(page);
  await page.locator("input[type=month]").fill("2026-09");
  await page.getByRole("button", { name: "To‘lov", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=amount]").fill("12345");
  await page.route("**/api/finance/commands", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Sinov: saqlash bajarilmadi." },
    }),
  );
  await dialog.getByRole("button", { name: "Tasdiqlash", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Sinov: saqlash bajarilmadi.",
  );
  await expect(dialog.locator("[name=amount]")).toHaveValue("12345");
  await dialog.locator("input").first().focus();
  await page.keyboard.press("Shift+Tab");
  await expect(
    dialog.getByRole("button", { name: "Tasdiqlash", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "To‘lov", exact: true }),
  ).toBeFocused();
});
test("Teacher sees own finance and can request an advance without cash permissions", async ({
  page,
}) => {
  await login(page, "teacher");
  const nav = page.getByRole("navigation", { name: "Moliya bo‘limlari" });
  await expect(
    nav.getByRole("button", { name: "Kassa", exact: true }),
  ).toHaveCount(0);
  await nav.getByRole("button", { name: "So‘rovlar", exact: true }).click();
  await page.getByRole("button", { name: "So‘rov yuborish" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("[name=amount]").fill("50000");
  await dialog.locator("[name=note]").fill("Avans so‘rovi");
  await dialog.getByRole("button", { name: "Tasdiqlash", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("cell", { name: "Kutilmoqda" }).first(),
  ).toBeVisible();
});
