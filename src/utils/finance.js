import { supabase } from "./supabase";

export const moneyText = (n) =>
  Number(n || 0)
    .toLocaleString("uz-UZ")
    .replace(/[,\u00a0]/g, " ") + " so‘m";
export const localDay = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const total = (rows) =>
  rows.reduce((n, r) => n + Number(r.amount || 0), 0);
export const invoiceTotal = (s, i) =>
  i.amount + total(s.adjustments.filter((a) => a.invoiceId === i.id));
export const paid = (s, id) =>
  total(s.allocations.filter((a) => a.invoiceId === id));
export const balance = (s, id) =>
  total(s.movements.filter((m) => m.accountId === id));
export const credit = (s, p) =>
  p.archived
    ? 0
    : p.amount -
      total(s.allocations.filter((a) => a.paymentId === p.id)) +
      total(
        s.movements.filter(
          (m) =>
            m.paymentId === p.id && ["refund", "reversal"].includes(m.kind),
        ),
      );
export function summary(s, month) {
  const ms = s.movements.filter((m) => m.date.startsWith(month)),
    invoices = s.invoices.filter((i) => i.month === month);
  const accrued =
    total(invoices.filter((i) => !i.opening)) +
    total(s.adjustments.filter((a) => a.invoiceId && a.date.startsWith(month)));
  const expenses =
      total(s.expenses.filter((e) => e.date.startsWith(month))) +
      total(
        s.adjustments.filter((a) => a.expenseId && a.date.startsWith(month)),
      ),
    payroll = total(
      s.payrolls.filter((p) => p.month === month && p.status === "approved"),
    );
  const cashDifference = total(ms.filter((m) => m.kind === "cash_difference"));
  return {
    income: total(ms.filter((m) => m.kind === "payment")),
    outgoing: -total(
      ms.filter((m) =>
        ["expense", "salary", "advance", "refund", "reversal"].includes(m.kind),
      ),
    ),
    balance: total(s.movements),
    debt: s.invoices.reduce(
      (n, i) => n + Math.max(0, invoiceTotal(s, i) - paid(s, i.id)),
      0,
    ),
    accrued,
    expenses,
    payroll,
    cashDifference,
    result: accrued - expenses - payroll + cashDifference,
  };
}
export async function financeApi(path, options = {}) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Admin yoki Teacher shaxsiy hisobiga kiring.");
  const response = await fetch("/api/finance" + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + session.access_token,
      ...options.headers,
    },
    cache: "no-store",
  });
  const body = await response
    .json()
    .catch(() => ({ error: "Server javobi noto‘g‘ri." }));
  if (!response.ok) {
    const e = new Error(body.error || "Moliya xizmatiga ulanib bo‘lmadi.");
    e.status = response.status;
    throw e;
  }
  return body;
}
export function exportCsv(name, rows) {
  const csv = rows
    .map((r) =>
      r.map((v) => '"' + String(v ?? "").replace(/"/g, '""') + '"').join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printReceipt(payment, name) {
  const win = window.open("", "_blank", "width=640,height=760");
  if (!win) return;
  const doc = win.document;
  doc.title = "To‘lov tasdig‘i";
  const main = doc.createElement("main");
  main.style.cssText =
    "font:16px system-ui;max-width:520px;margin:40px auto;padding:24px;color:#111";
  const title = doc.createElement("h1");
  title.textContent = "To‘lov tasdig‘i";
  main.append(title);
  for (const [label, value] of [
    ["O‘quvchi", name],
    ["Sana", payment.date],
    ["Summa", moneyText(payment.amount)],
    [
      "Usul",
      payment.method === "cash"
        ? "Naqd"
        : payment.method === "card"
          ? "Karta"
          : "Bank",
    ],
    ["Operatsiya raqami", payment.id],
    ["Izoh", payment.note || "—"],
  ]) {
    const p = doc.createElement("p");
    p.textContent = label + ": " + value;
    main.append(p);
  }
  const foot = doc.createElement("p");
  foot.textContent = "Ichki hisob hujjati. Fiskal chek emas.";
  main.append(foot);
  doc.body.append(main);
  win.print();
}

export const expenseTotal = (s, e) =>
  e.amount + total(s.adjustments.filter((a) => a.expenseId === e.id));
