import { billingCommand } from "./billing.js";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";

export class FinanceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const fail = (message, status) => {
  throw new FinanceError(message, status);
};
export const money = (value, zero = false) => {
  const n = Number(value);
  if (
    value === "" ||
    value === null ||
    value === undefined ||
    !Number.isSafeInteger(n) ||
    n < (zero ? 0 : 1) ||
    n > 1e12
  )
    fail("Summa butun so‘mda va ruxsat etilgan oraliqda bo‘lishi kerak.");
  return n;
};
export const date = (value) => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value || "") ||
    !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value
  )
    fail("Sana noto‘g‘ri.");
  return value;
};
export const monthKey = (value) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value || "")) fail("Oy noto‘g‘ri.");
  return value;
};
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const text = (v, label = "Izoh") => {
  const s = String(v || "").trim();
  if (!s || s.length > 1000)
    fail(label + " kiritilishi kerak (1000 belgigacha).");
  return s;
};
const get = (rows, id) =>
  rows.find((r) => r.id === id) || fail("Yozuv topilmadi.", 404);
export const collections = [
  "billingplans",
  "billingcycles",
  "teachers",
  "enrollments",
  "tariffs",
  "invoices",
  "adjustments",
  "payments",
  "allocations",
  "accounts",
  "movements",
  "expenses",
  "contracts",
  "lessons",
  "payrolls",
  "requests",
  "periods",
  "reconciliations",
  "audit",
];
export const emptyState = () =>
  Object.fromEntries(collections.map((k) => [k, []]));
const sum = (rows) => rows.reduce((s, r) => s + r.amount, 0);
export const invoiceAmount = (s, i) =>
  i.amount + sum(s.adjustments.filter((a) => a.invoiceId === i.id));
export const invoicePaid = (s, id) =>
  sum(s.allocations.filter((a) => a.invoiceId === id));
export const paymentCredit = (s, id) =>
  get(s.payments, id).archived
    ? 0
    : get(s.payments, id).amount -
      sum(s.allocations.filter((a) => a.paymentId === id)) -
      sum(
        s.movements
          .filter(
            (m) =>
              m.paymentId === id && ["refund", "reversal"].includes(m.kind),
          )
          .map((m) => ({ amount: -m.amount })),
      );
export const accountBalance = (s, id, asOf = "9999-12-31") =>
  sum(s.movements.filter((m) => m.accountId === id && m.date <= asOf));
const open = (s, d) => {
  const p = s.periods.find((p) => p.month === d.slice(0, 7));
  if (p?.closed) fail("Bu davr yopilgan.", 409);
};
const effective = (r, day) => r.start <= day && (!r.end || day <= r.end);
export function lessonDates(month, days) {
  monthKey(month);
  const out = [],
    d = new Date(month + "-01T00:00:00Z");
  const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  while (d.toISOString().slice(0, 7) === month) {
    if (days.includes(names[d.getUTCDay()]))
      out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
export function calculateInvoice(enrollment, month, tariffs) {
  const dates = lessonDates(month, enrollment.days || []);
  if (!dates.length) fail("Guruhning reja darslari belgilanmagan.");
  const active = dates.filter(
    (d) =>
      effective(enrollment, d) &&
      !(enrollment.freezes || []).some((f) => f.start <= d && d <= f.end),
  );
  if (!active.length) return null;
  const parts = active.map((day) => {
    const tariff = tariffs
      .filter(
        (t) =>
          effective(t, day) &&
          (t.enrollmentId === enrollment.id ||
            (!t.enrollmentId && t.groupId === enrollment.groupId) ||
            (!t.enrollmentId && !t.groupId)),
      )
      .sort(
        (a, b) =>
          Number(!!b.enrollmentId) * 2 +
            Number(!!b.groupId) -
            (Number(!!a.enrollmentId) * 2 + Number(!!a.groupId)) ||
          b.start.localeCompare(a.start),
      )[0];
    if (!tariff) fail("Faol davr uchun tarif belgilanmagan.");
    return { day, tariffId: tariff.id, fee: tariff.amount };
  });
  return {
    amount: Math.round(parts.reduce((n, p) => n + p.fee / dates.length, 0)),
    snapshot: {
      plannedDates: dates,
      parts,
      studentName: enrollment.studentName,
      groupName: enrollment.groupName,
      teacherId: enrollment.teacherId,
    },
  };
}
export function report(s, month) {
  const movements = s.movements.filter((m) => m.date.startsWith(month));
  const invoices = s.invoices.filter((i) => i.month === month);
  const expenses = s.expenses.filter((e) => e.date.startsWith(month));
  const payrolls = s.payrolls.filter(
    (p) => p.month === month && p.status === "approved",
  );
  const debt = s.invoices.reduce(
    (n, i) => n + Math.max(0, invoiceAmount(s, i) - invoicePaid(s, i.id)),
    0,
  );
  const credit = s.payments.reduce((n, p) => n + paymentCredit(s, p.id), 0);
  const income = sum(movements.filter((m) => m.kind === "payment"));
  const refunds =
    0 - sum(movements.filter((m) => ["refund", "reversal"].includes(m.kind)));
  const paidExpenses =
    0 -
    sum(
      movements.filter((m) =>
        ["expense", "salary", "advance"].includes(m.kind),
      ),
    );
  const cashDifference = sum(
    movements.filter((m) => m.kind === "cash_difference"),
  );
  const accrued =
    sum(invoices.filter((i) => !i.opening)) +
    sum(s.adjustments.filter((a) => a.invoiceId && a.date.startsWith(month)));
  return {
    income,
    refunds,
    paidExpenses,
    net: sum(movements.filter((m) => m.kind !== "transfer")),
    balance: sum(s.movements),
    debt,
    credit,
    accrued,
    expenseAccrued:
      sum(expenses) +
      sum(s.adjustments.filter((a) => a.expenseId && a.date.startsWith(month))),
    payrollAccrued: sum(payrolls),
    cashDifference,
    result:
      accrued -
      sum(expenses) -
      sum(
        s.adjustments.filter((a) => a.expenseId && a.date.startsWith(month)),
      ) -
      sum(payrolls) +
      cashDifference,
    salaryDue: s.payrolls
      .filter((p) => p.status === "approved")
      .reduce(
        (n, p) =>
          n +
          Math.max(
            0,
            p.amount -
              (p.advanceUsed || 0) -
              (p.recoveryUsed || 0) +
              sum(s.movements.filter((m) => m.payrollId === p.id)),
          ),
        0,
      ),
  };
}
export function teacherView(s, teacherId) {
  const ids = new Set(
    s.enrollments.filter((e) => e.teacherId === teacherId).map((e) => e.id),
  );
  const invoices = s.invoices.filter((i) => i.teacherId === teacherId);
  const invoiceIds = new Set(invoices.map((i) => i.id));
  // No centre accounts, other teachers, payer notes, expenses or audit are sent to teachers.
  return {
    ...emptyState(),
    teachers: s.teachers.filter((t) => t.id === teacherId),
    enrollments: s.enrollments.filter((e) => ids.has(e.id)),
    invoices,
    adjustments: s.adjustments.filter((a) => invoiceIds.has(a.invoiceId)),
    allocations: s.allocations
      .filter((a) => invoiceIds.has(a.invoiceId))
      .map(({ id, invoiceId, amount, date }) => ({
        id,
        invoiceId,
        amount,
        date,
      })),
    contracts: s.contracts.filter((c) => c.teacherId === teacherId),
    payrolls: s.payrolls.filter((p) => p.teacherId === teacherId),
    movements: s.movements
      .filter(
        (m) =>
          m.teacherId === teacherId && ["salary", "advance"].includes(m.kind),
      )
      .map(({ id, teacherId, payrollId, kind, amount, date, note }) => ({
        id,
        teacherId,
        payrollId,
        kind,
        amount,
        date,
        note,
      })),
    requests: s.requests.filter((r) => r.teacherId === teacherId),
  };
}

// Pure command boundary: a failed command never mutates the caller's state.
export function execute(
  state,
  actor,
  command,
  clock = new Date().toISOString(),
  id = randomUUID,
) {
  if (!actor || !["admin", "teacher"].includes(actor.role))
    fail("Ruxsat yo‘q.", 403);
  const s = structuredClone(state),
    p = command.payload || {},
    kind = command.type;
  if (actor.role !== "admin" && !["request", "billing_setup", "billing_mark"].includes(kind))
    fail("Faqat administrator bajarishi mumkin.", 403);
  const make = (data) => ({
    ...data,
    id: id(),
    createdAt: clock,
    createdBy: actor.userId,
  });
  const add = (key, data) => {
    const row = make(data);
    s[key].push(row);
    return row;
  };
  const day = p.date ? date(p.date) : today();
  const reason = () => text(p.note);
  const move = (data) => {
    if (data.date > today())
      fail("Kelajak sanasida haqiqiy pul amali yozilmaydi.");
    open(s, data.date);
    get(s.accounts, data.accountId);
    return add("movements", data);
  };
  const payOut = (data) => {
    money(-data.amount);
    if (accountBalance(s, data.accountId, data.date) < -data.amount)
      fail("Hisobda yetarli mablag‘ yo‘q.");
    return move(data);
  };
  let result;
  switch (kind) {
    case "billing_setup":
    case "billing_mark":
      result = billingCommand(s, actor, kind, p, add, clock);
      break;
    case "teacher": {
      if (p.legacyId && s.teachers.some((t) => t.legacyId === p.legacyId))
        fail("Teacher allaqachon mavjud.");
      result = add("teachers", {
        name: text(p.name, "Ism"),
        legacyId: p.legacyId
          ? text(p.legacyId, "Teacher ID")
          : "teacher_" + id(),
      });
      break;
    }
    case "account":
      result = add("accounts", {
        name: text(p.name, "Hisob nomi"),
        type: ["cash", "bank"].includes(p.type)
          ? p.type
          : fail("Hisob turi noto‘g‘ri."),
      });
      break;
    case "capital": {
      if (!["opening", "owner_in", "owner_out"].includes(p.kind))
        fail("Operatsiya turi noto‘g‘ri.");
      const amount = money(p.amount) * (p.kind === "owner_out" ? -1 : 1);
      if (
        p.kind === "opening" &&
        s.movements.some((m) => m.accountId === p.accountId)
      )
        fail("Boshlang‘ich qoldiq faqat bo‘sh hisobga yoziladi.");
      result = (amount < 0 ? payOut : move)({
        accountId: p.accountId,
        amount,
        date: day,
        kind: p.kind,
        note: reason(),
      });
      break;
    }
    case "enrollment": {
      get(s.teachers, p.teacherId);
      const start = date(p.start),
        end = p.end ? date(p.end) : null;
      if (end && end < start) fail("Tugash sanasi boshlanishdan oldin.");
      const days = [...new Set(p.days || [])];
      if (
        !days.length ||
        days.some(
          (d) => !["mon", "tue", "wed", "thu", "fri", "sat", "sun"].includes(d),
        )
      )
        fail("Dars kunlarini tanlang.");
      if (
        s.enrollments.some(
          (e) =>
            e.studentId === p.studentId &&
            e.groupId === p.groupId &&
            (!e.end || e.end >= start) &&
            (!end || e.start <= end),
        )
      )
        fail("Bu guruh uchun yozilish davrlari kesishadi.");
      result = add("enrollments", {
        studentId: text(p.studentId, "O‘quvchi ID"),
        studentName: text(p.studentName, "O‘quvchi"),
        groupId: text(p.groupId, "Guruh ID"),
        groupName: text(p.groupName, "Guruh"),
        teacherId: p.teacherId,
        start,
        end,
        days,
        freezes: [],
      });
      break;
    }
    case "enrollment_change": {
      const e = get(s.enrollments, p.enrollmentId);
      open(s, day);
      const end = p.end ? date(p.end) : e.end;
      if (end && end < e.start) fail("Tugash sanasi noto‘g‘ri.");
      const freezes = (p.freezes || e.freezes).map((f) => {
        date(f.start);
        date(f.end);
        if (f.end < f.start) fail("Muzlatish davri noto‘g‘ri.");
        return { start: f.start, end: f.end };
      });
      // Issued invoices retain their snapshot. Changes require an explicit adjustment.
      if (p.days) {
        const days = [...new Set(p.days)];
        if (
          !days.length ||
          days.some(
            (d) =>
              !["mon", "tue", "wed", "thu", "fri", "sat", "sun"].includes(d),
          )
        )
          fail("Dars kunlari noto‘g‘ri.");
        e.days = days;
      }
      e.end = end;
      e.freezes = freezes;
      result = e;
      reason();
      break;
    }
    case "transfer_enrollment": {
      const e = get(s.enrollments, p.enrollmentId),
        start = date(p.start);
      open(s, start);
      get(s.teachers, p.teacherId);
      if (e.end || start <= e.start || p.groupId === e.groupId)
        fail("Ko‘chirish davri yoki guruhi noto‘g‘ri.");
      const days = [...new Set(p.days || [])];
      if (
        !days.length ||
        days.some(
          (d) => !["mon", "tue", "wed", "thu", "fri", "sat", "sun"].includes(d),
        )
      )
        fail("Yangi guruh jadvali belgilanmagan.");
      e.end = new Date(Date.parse(start + "T00:00:00Z") - 86400000)
        .toISOString()
        .slice(0, 10);
      result = add("enrollments", {
        studentId: e.studentId,
        studentName: e.studentName,
        groupId: text(p.groupId, "Guruh"),
        groupName: text(p.groupName, "Guruh"),
        teacherId: p.teacherId,
        start,
        end: null,
        days,
        freezes: [],
        transferredFrom: e.id,
      });
      reason();
      break;
    }
    case "tariff": {
      const start = date(p.start);
      open(s, start);
      if (p.scope === "student" && !p.enrollmentId) fail("O‘quvchini tanlang.");
      if (p.scope === "group" && !p.groupId) fail("Guruhni tanlang.");
      if (p.enrollmentId) get(s.enrollments, p.enrollmentId);
      if (p.end && date(p.end) < start) fail("Tarif davri noto‘g‘ri.");
      if (
        s.tariffs.some(
          (t) =>
            t.start === start &&
            t.enrollmentId === (p.enrollmentId || null) &&
            t.groupId === (p.groupId || null),
        )
      )
        fail("Bu sana uchun tarif mavjud.");
      result = add("tariffs", {
        amount: money(p.amount, true),
        start,
        end: p.end || null,
        enrollmentId: p.enrollmentId || null,
        groupId: p.groupId || null,
        note: reason(),
      });
      break;
    }
    case "issue": {
      const month = monthKey(p.month);
      open(s, month + "-01");
      const matches = s.enrollments.filter(
        (e) => !p.enrollmentId || e.id === p.enrollmentId,
      );
      if (!matches.length) fail("Faol yozilish mavjud emas.");
      result = [];
      for (const e of matches) {
        if (
          s.invoices.some(
            (i) => !i.opening && i.enrollmentId === e.id && i.month === month,
          )
        )
          continue;
        const calculated = calculateInvoice(e, month, s.tariffs);
        if (!calculated) continue;
        const start = calculated.snapshot.parts[0].day;
        const due =
          start.slice(8) > "10"
            ? new Date(new Date(start + "T00:00:00Z").getTime() + 3 * 86400000)
                .toISOString()
                .slice(0, 10)
            : month + "-10";
        result.push(
          add("invoices", {
            enrollmentId: e.id,
            studentId: e.studentId,
            teacherId: e.teacherId,
            groupId: e.groupId,
            month,
            dueDate: due,
            ...calculated,
          }),
        );
      }
      break;
    }
    case "opening_debt": {
      open(s, day);
      const e = get(s.enrollments, p.enrollmentId);
      result = add("invoices", {
        enrollmentId: e.id,
        studentId: e.studentId,
        teacherId: e.teacherId,
        groupId: e.groupId,
        month: day.slice(0, 7),
        dueDate: day,
        amount: money(p.amount),
        opening: true,
        snapshot: {
          studentName: e.studentName,
          groupName: e.groupName,
          teacherId: e.teacherId,
          parts: [],
        },
        note: reason(),
      });
      break;
    }
    case "invoice_due": {
      const i = get(s.invoices, p.invoiceId);
      open(s, i.month + "-01");
      i.dueDate = date(p.dueDate);
      reason();
      result = i;
      break;
    }
    case "adjust": {
      const i = get(s.invoices, p.invoiceId);
      const amount =
        money(Math.abs(Number(p.amount)), true) * Math.sign(Number(p.amount));
      if (invoiceAmount(s, i) + amount < invoicePaid(s, i.id))
        fail("Avval to‘lovni taqsimotdan ajrating.");
      open(s, day);
      result = add("adjustments", {
        invoiceId: i.id,
        amount,
        date: day,
        note: reason(),
      });
      break;
    }
    case "payment": {
      const e = get(s.enrollments, p.enrollmentId);
      money(p.amount);
      get(s.accounts, p.accountId);
      open(s, day);
      if (!["cash", "card", "bank"].includes(p.method))
        fail("To‘lov usuli noto‘g‘ri.");
      result = add("payments", {
        studentId: e.studentId,
        amount: money(p.amount),
        date: day,
        method: p.method,
        note: String(p.note || "").slice(0, 1000),
        legacyKey: null,
      });
      move({
        accountId: p.accountId,
        paymentId: result.id,
        amount: result.amount,
        date: day,
        kind: "payment",
        note: result.note,
      });
      if (p.allocations) allocate(s, result, p.allocations, day, add);
      break;
    }
    case "allocate": {
      open(s, day);
      result = get(s.payments, p.paymentId);
      if (result.archived) fail("Eski tarix tahrirlanmaydi.");
      allocate(s, result, p.allocations, day, add);
      break;
    }
    case "unallocate": {
      const a = get(s.allocations, p.allocationId);
      open(s, day);
      if (a.amount <= 0 || s.allocations.some((r) => r.reverses === a.id))
        fail("Taqsimot allaqachon ajratilgan.");
      result = add("allocations", {
        paymentId: a.paymentId,
        invoiceId: a.invoiceId,
        amount: -a.amount,
        date: day,
        reverses: a.id,
        note: reason(),
      });
      break;
    }
    case "refund":
    case "reverse": {
      const payment = get(s.payments, p.paymentId);
      const amount = money(p.amount);
      if (day < payment.date) fail("Qaytarish sanasi to‘lovdan oldin.");
      if (
        kind === "reverse" &&
        s.movements.find(
          (m) => m.paymentId === payment.id && m.kind === "payment",
        )?.accountId !== p.accountId
      )
        fail("Revers asl pul hisobida bajariladi.");
      if (payment.archived) fail("Eski tarix tahrirlanmaydi.");
      if (amount > paymentCredit(s, payment.id))
        fail("Avval qaytariladigan summani hisob taqsimotidan ajrating.");
      result = payOut({
        accountId: p.accountId,
        paymentId: payment.id,
        amount: -amount,
        date: day,
        kind: kind === "refund" ? "refund" : "reversal",
        note: reason(),
      });
      break;
    }
    case "transfer": {
      if (p.from === p.to) fail("Ikki xil hisob tanlang.");
      const amount = money(p.amount),
        transferId = id();
      payOut({
        accountId: p.from,
        amount: -amount,
        date: day,
        kind: "transfer",
        transferId,
        note: reason(),
      });
      result = move({
        accountId: p.to,
        amount,
        date: day,
        kind: "transfer",
        transferId,
        note: p.note,
      });
      break;
    }
    case "expense":
      open(s, day);
      result = add("expenses", {
        amount: money(p.amount),
        date: day,
        category: text(p.category, "Kategoriya"),
        payee: text(p.payee, "Oluvchi"),
        note: reason(),
      });
      break;
    case "expense_pay": {
      const e = get(s.expenses, p.expenseId),
        amount = money(p.amount),
        paid = -sum(s.movements.filter((m) => m.expenseId === e.id));
      const payable =
        e.amount + sum(s.adjustments.filter((a) => a.expenseId === e.id));
      if (amount > payable - paid) fail("Xarajat qoldig‘idan katta summa.");
      result = payOut({
        accountId: p.accountId,
        expenseId: e.id,
        amount: -amount,
        date: day,
        kind: "expense",
        note: reason(),
      });
      break;
    }
    case "expense_adjust": {
      const e = get(s.expenses, p.expenseId);
      open(s, day);
      const amount =
        money(Math.abs(Number(p.amount)), true) * Math.sign(Number(p.amount));
      const payable =
        e.amount +
        sum(s.adjustments.filter((a) => a.expenseId === e.id)) +
        amount;
      const paid = 0 - sum(s.movements.filter((m) => m.expenseId === e.id));
      if (payable < paid) fail("Avval xarajat to‘lovini revers qiling.");
      result = add("adjustments", {
        expenseId: e.id,
        amount,
        date: day,
        note: reason(),
      });
      break;
    }
    case "movement_reverse": {
      const original = get(s.movements, p.movementId);
      open(s, day);
      if (day < original.date) fail("Revers sanasi asl amaldan oldin.");
      if (
        ["payment", "refund", "reversal"].includes(original.kind) ||
        original.reverses
      )
        fail(
          "Bu amal uchun to‘lovning qaytarish yoki revers oqimidan foydalaning.",
        );
      const rows =
        original.kind === "transfer"
          ? s.movements.filter(
              (m) => m.transferId === original.transferId && !m.reverses,
            )
          : [original];
      if (rows.some((row) => s.movements.some((m) => m.reverses === row.id)))
        fail("Amal allaqachon revers qilingan.");
      if (
        original.kind === "advance" &&
        -original.amount > advanceCredit(s, original.teacherId)
      )
        fail(
          "Avans maoshda hisobdan chiqarilgan. Maoshga izohli tuzatish kerak.",
        );
      result = [];
      for (const row of rows) {
        const data = {
          ...row,
          amount: -row.amount,
          date: day,
          reverses: row.id,
          note: reason(),
        };
        delete data.id;
        delete data.createdAt;
        delete data.createdBy;
        result.push((data.amount < 0 ? payOut : move)(data));
      }
      break;
    }
    case "contract": {
      get(s.teachers, p.teacherId);
      const start = date(p.start),
        end = p.end ? date(p.end) : null;
      open(s, start);
      if (end && end < start) fail("Shartnoma davri noto‘g‘ri.");
      if (!["percent", "fixed", "lesson"].includes(p.model))
        fail("Maosh modeli noto‘g‘ri.");
      const rate = money(p.rate, true);
      if (p.model === "percent" && rate > 100) fail("Foiz 0–100 oralig‘ida.");
      if (
        s.contracts.some(
          (c) =>
            c.teacherId === p.teacherId &&
            (!c.end || c.end >= start) &&
            (!end || c.start <= end),
        )
      )
        fail(
          "Shartnoma davrlari kesishadi. Avval eski shartnomaga tugash sanasini kiriting.",
        );
      result = add("contracts", {
        teacherId: p.teacherId,
        model: p.model,
        rate,
        start,
        end,
        note: reason(),
      });
      break;
    }
    case "contract_end": {
      const c = get(s.contracts, p.contractId),
        end = date(p.end);
      open(s, day);
      if (end < c.start) fail("Tugash sanasi noto‘g‘ri.");
      if (
        s.payrolls.some(
          (r) =>
            r.teacherId === c.teacherId &&
            r.status === "approved" &&
            r.month >= end.slice(0, 7),
        )
      )
        fail("Tasdiqlangan maosh davrini o‘zgartirib bo‘lmaydi.");
      c.end = end;
      result = c;
      reason();
      break;
    }
    case "lesson": {
      const e = get(s.enrollments, p.enrollmentId);
      open(s, day);
      if (!effective(e, day)) fail("Dars yozilish davridan tashqarida.");
      if (
        s.lessons.some(
          (l) =>
            l.groupId === e.groupId &&
            l.teacherId === e.teacherId &&
            l.date === day,
        )
      )
        fail("Bu dars tasdiqlangan.");
      result = add("lessons", {
        groupId: e.groupId,
        teacherId: e.teacherId,
        date: day,
        note: reason(),
      });
      break;
    }
    case "payroll": {
      const month = monthKey(p.month);
      open(s, month + "-01");
      get(s.teachers, p.teacherId);
      if (
        s.payrolls.some((r) => r.teacherId === p.teacherId && r.month >= month)
      )
        fail("Bu oy maoshi allaqachon hisoblangan.");
      const calculated = calculatePayroll(s, p.teacherId, month);
      result = add("payrolls", {
        teacherId: p.teacherId,
        month,
        amount: calculated.amount,
        status: "draft",
        snapshot: calculated,
        advanceUsed: 0,
        note: reason(),
      });
      break;
    }
    case "payroll_recalculate": {
      const r = get(s.payrolls, p.payrollId);
      open(s, r.month + "-01");
      if (r.status !== "draft") fail("Faqat qoralama qayta hisoblanadi.");
      const calculated = calculatePayroll(s, r.teacherId, r.month, r.id);
      r.amount = calculated.amount;
      r.snapshot = calculated;
      r.note = reason();
      result = r;
      break;
    }
    case "payroll_adjust": {
      const r = get(s.payrolls, p.payrollId);
      open(s, r.month + "-01");
      if (r.status !== "draft") fail("Faqat qoralama tahrirlanadi.");
      r.amount =
        money(Math.abs(Number(p.amount)), true) * Math.sign(Number(p.amount));
      r.note = reason();
      result = r;
      break;
    }
    case "approve": {
      const r = get(s.payrolls, p.payrollId);
      open(s, r.month + "-01");
      if (r.status !== "draft") fail("Maosh tasdiqlangan.");
      const recalculated = calculatePayroll(s, r.teacherId, r.month, r.id);
      if (!isDeepStrictEqual(recalculated, r.snapshot))
        fail("Hisob manbalari o‘zgargan. Maoshni qayta hisoblang.", 409);
      r.status = "approved";
      r.approvedAt = clock;
      r.recoveryUsed = Math.min(
        Math.max(0, r.amount),
        recoveryCredit(s, r.teacherId),
      );
      r.advanceUsed = Math.min(
        Math.max(0, r.amount - r.recoveryUsed),
        advanceCredit(s, r.teacherId),
      );
      result = r;
      break;
    }
    case "salary": {
      const r = get(s.payrolls, p.payrollId);
      if (r.status !== "approved") fail("Avval maoshni tasdiqlang.");
      const remaining =
        r.amount -
        r.advanceUsed -
        (r.recoveryUsed || 0) +
        sum(s.movements.filter((m) => m.payrollId === r.id));
      const amount = money(p.amount);
      if (amount > remaining) fail("Maosh qoldig‘idan katta summa.");
      result = payOut({
        accountId: p.accountId,
        payrollId: r.id,
        teacherId: r.teacherId,
        amount: -amount,
        date: day,
        kind: "salary",
        note: reason(),
      });
      break;
    }
    case "advance":
      get(s.teachers, p.teacherId);
      result = payOut({
        accountId: p.accountId,
        teacherId: p.teacherId,
        amount: -money(p.amount),
        date: day,
        kind: "advance",
        note: reason(),
      });
      break;
    case "request": {
      const teacherId =
        actor.role === "teacher" ? actor.teacherId : p.teacherId;
      get(s.teachers, teacherId);
      result = add("requests", {
        teacherId,
        type: p.type === "correction" ? "correction" : "advance",
        amount: p.type === "correction" ? 0 : money(p.amount),
        note: reason(),
        status: "pending",
      });
      break;
    }
    case "request_resolve": {
      result = get(s.requests, p.requestId);
      if (result.status !== "pending") fail("So‘rov ko‘rib chiqilgan.");
      if (!["accepted", "rejected"].includes(p.status))
        fail("Holat noto‘g‘ri.");
      result.status = p.status;
      result.response = reason();
      break;
    }
    case "reconcile": {
      open(s, day);
      get(s.accounts, p.accountId);
      if (day > today()) fail("Kelajak sanasida kassa solishtirilmaydi.");
      const expected = accountBalance(s, p.accountId, day);
      result = add("reconciliations", {
        accountId: p.accountId,
        date: day,
        expected,
        actual: money(p.amount, true),
        difference: money(p.amount, true) - expected,
        note: reason(),
      });
      break;
    }
    case "reconcile_adjust": {
      const r = get(s.reconciliations, p.reconciliationId);
      if (!r.difference || s.movements.some((m) => m.reconciliationId === r.id))
        fail("Farq mavjud emas yoki bartaraf qilingan.");
      if (accountBalance(s, r.accountId, r.date) !== r.expected)
        fail("Hisob o‘zgargan. Qayta solishtiring.", 409);
      result = move({
        accountId: r.accountId,
        reconciliationId: r.id,
        amount: r.difference,
        date: day,
        kind: "cash_difference",
        note: reason(),
      });
      break;
    }
    case "close": {
      const month = monthKey(p.month);
      open(s, month + "-01");
      const lastDay = new Date(
        Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
      )
        .toISOString()
        .slice(0, 10);
      if (lastDay > today()) fail("Oy tugamaguncha yopib bo‘lmaydi.");
      if (s.payrolls.some((p) => p.month === month && p.status === "draft"))
        fail("Qoralama maoshlarni tasdiqlang.");
      if (
        s.payments.some(
          (p) => p.date.slice(0, 7) <= month && paymentCredit(s, p.id) > 0,
        )
      )
        fail(
          "Taqsimlanmagan to‘lovlarni keyingi hisobga biriktiring yoki qaytaring.",
        );
      for (const a of s.accounts) {
        const movements = s.movements.filter(
          (m) => m.accountId === a.id && m.date.slice(0, 7) <= month,
        );
        if (!movements.length) continue;
        const last = s.reconciliations
          .filter((r) => r.accountId === a.id && r.date === lastDay)
          .at(-1);
        if (
          !last ||
          last.difference !== 0 ||
          last.expected !== accountBalance(s, a.id, lastDay)
        )
          fail("Hisoblarni solishtiring va farqlarni bartaraf qiling.");
      }
      const row = s.periods.find((r) => r.month === month);
      if (row) {
        row.closed = true;
        row.closedAt = clock;
        row.note = reason();
        result = row;
      } else
        result = add("periods", {
          month,
          closed: true,
          closedAt: clock,
          note: reason(),
        });
      break;
    }
    case "reopen": {
      result = s.periods.find((r) => r.month === monthKey(p.month));
      if (!result?.closed) fail("Davr yopilmagan.");
      result.closed = false;
      result.note = reason();
      break;
    }
    default:
      fail("Noma’lum moliyaviy amal.");
  }
  for (const account of s.accounts) {
    let running = 0;
    const days = [
      ...new Set(
        s.movements
          .filter((m) => m.accountId === account.id)
          .map((m) => m.date),
      ),
    ].sort();
    for (const day of days) {
      running += sum(
        s.movements.filter((m) => m.accountId === account.id && m.date === day),
      );
      if (!Number.isSafeInteger(running) || running < 0)
        fail("Amal hisobning tarixiy qoldig‘ini manfiy qiladi.");
    }
  }
  const changes = [];
  for (const entity of collections.filter((k) => k !== "audit")) {
    const old = new Map(state[entity].map((row) => [row.id, row]));
    for (const row of s[entity]) {
      const before = old.get(row.id);
      if (JSON.stringify(before) !== JSON.stringify(row))
        changes.push({
          entity,
          before: before || null,
          after: structuredClone(row),
        });
    }
  }
  add("audit", {
    action: kind,
    changes,
    sequence: s.audit.length + 1,
    date: day,
    actorId: actor.userId,
    actorName:
      actor.name ||
      (actor.role === "admin"
        ? "Administrator"
        : s.teachers.find((t) => t.id === actor.teacherId)?.name),
    resultIds: (Array.isArray(result) ? result : [result])
      .filter(Boolean)
      .map((r) => r.id),
    note: String(p.note || ""),
  });
  return { state: s, result };
}
function allocate(s, payment, rows, day, add) {
  if (!Array.isArray(rows) || !rows.length)
    throw new FinanceError("Taqsimot kiriting.");
  if (payment.archived) fail("Eski tarix tahrirlanmaydi.");
  if (day < payment.date) fail("Taqsimot sanasi pul kelgan sanadan oldin.");
  for (const row of rows) {
    const i = get(s.invoices, row.invoiceId),
      amount = money(row.amount);
    if (i.studentId !== payment.studentId)
      fail("To‘lov boshqa o‘quvchiga tegishli.");
    if (
      amount > paymentCredit(s, payment.id) ||
      amount > invoiceAmount(s, i) - invoicePaid(s, i.id)
    )
      fail("Taqsimot to‘lov yoki hisob qoldig‘idan katta.");
    add("allocations", {
      paymentId: payment.id,
      invoiceId: i.id,
      amount,
      date: day,
    });
  }
}
export const recoveryCredit = (s, teacherId) =>
  s.payrolls
    .filter((p) => p.teacherId === teacherId && p.status === "approved")
    .reduce((n, p) => n + Math.max(0, -p.amount) - (p.recoveryUsed || 0), 0);
export const advanceCredit = (s, teacherId) =>
  0 -
  sum(
    s.movements.filter(
      (m) => m.teacherId === teacherId && m.kind === "advance",
    ),
  ) -
  s.payrolls
    .filter((p) => p.teacherId === teacherId && p.status === "approved")
    .reduce((n, p) => n + (p.advanceUsed || 0), 0);
export function calculatePayroll(s, teacherId, month, excludeId = null) {
  const first = monthKey(month) + "-01",
    days = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0,
    ).getDate(),
    last = month + "-" + days;
  const contracts = s.contracts.filter(
    (c) =>
      c.teacherId === teacherId &&
      c.start <= last &&
      (!c.end || c.end >= first),
  );
  const processed = new Set(
    s.payrolls
      .filter((p) => p.teacherId === teacherId && p.id !== excludeId)
      .flatMap((p) => p.snapshot.allocationIds || []),
  );
  const allocationIds = [],
    parts = [];
  for (const c of contracts.sort((a, b) => a.id.localeCompare(b.id))) {
    let basis = 0;
    if (c.model === "fixed") {
      for (let n = 1; n <= days; n++)
        if (effective(c, month + "-" + String(n).padStart(2, "0")))
          basis += c.rate / days;
    }
    if (c.model === "lesson")
      basis =
        s.lessons.filter(
          (l) =>
            l.teacherId === teacherId &&
            l.date.startsWith(month) &&
            effective(c, l.date),
        ).length * c.rate;
    parts.push({ contractId: c.id, model: c.model, amount: Math.round(basis) });
  }
  for (const a of [...s.allocations].sort((a, b) => a.id.localeCompare(b.id))) {
    const i = get(s.invoices, a.invoiceId);
    if (
      i.opening ||
      i.teacherId !== teacherId ||
      i.month > month ||
      a.date.slice(0, 7) > month ||
      processed.has(a.id)
    )
      continue;
    const serviceParts = i.snapshot.parts || [];
    const weight = serviceParts.reduce((n, p) => n + p.fee, 0);
    let weightedRate = 0,
      eligible = false;
    for (const p of serviceParts) {
      const c = s.contracts.find(
        (c) =>
          c.teacherId === teacherId &&
          c.model === "percent" &&
          effective(c, p.day),
      );
      if (c) {
        weightedRate +=
          (weight ? p.fee / weight : 1 / serviceParts.length) * c.rate;
        eligible = true;
      }
    }
    if (eligible) {
      parts.push({
        allocationId: a.id,
        amount: (a.amount * weightedRate) / 100,
      });
      allocationIds.push(a.id);
    }
  }
  if (!contracts.length && !allocationIds.length)
    fail("Teacher uchun faol maosh shartnomasi yo‘q.");
  const amount = Math.round(parts.reduce((n, p) => n + p.amount, 0));
  return { amount, allocationIds, parts };
}
