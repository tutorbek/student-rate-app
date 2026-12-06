import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  execute,
  invoiceAmount,
  invoicePaid,
  paymentCredit,
  accountBalance,
  report,
  teacherView,
  lessonDates,
  calculateInvoice,
  calculatePayroll,
  date,
  money,
} from "../../server/finance/domain.js";
import { migrateLegacy } from "../../server/finance/migration.js";
import { fixture } from "./fixtures.mjs";
test("money/date inputs reject non-integers, invalid dates and invalid amounts", () => {
  for (const v of [
    NaN,
    Infinity,
    -1,
    0,
    1.2,
    "",
    null,
    Number.MAX_SAFE_INTEGER,
  ])
    assert.throws(() => money(v));
  assert.equal(money(0, true), 0);
  for (const v of ["2026-02-30", "nope", "2026-99-01"])
    assert.throws(() => date(v));
});
test("monthly invoice uses scheduled lessons; mid-month, freeze and zero-fee grants", () => {
  const f = fixture();
  assert.equal(f.invoice.amount, 390000);
  const e = {
    ...f.enrollment,
    start: "2026-09-15",
    freezes: [{ start: "2026-09-20", end: "2026-09-25" }],
  };
  const dates = lessonDates("2026-09", e.days);
  const active = dates.filter(
    (d) => d >= e.start && !(d >= "2026-09-20" && d <= "2026-09-25"),
  );
  assert.equal(
    calculateInvoice(e, "2026-09", f.state.tariffs).amount,
    Math.round((390000 * active.length) / dates.length),
  );
  const grant = [
    ...f.state.tariffs,
    { id: "grant", amount: 0, start: "2026-09-01", enrollmentId: e.id },
  ];
  assert.equal(calculateInvoice(e, "2026-09", grant).amount, 0);
  assert.throws(() => calculateInvoice({ ...e, days: [] }, "2026-09", grant));
});
test("tariff priority and effective-date changes are frozen in invoices", () => {
  const f = fixture();
  f.run("tariff", {
    enrollmentId: f.enrollment.id,
    amount: 260000,
    start: "2026-10-01",
    note: "Individual",
  });
  const [next] = f.run("issue", { month: "2026-10" });
  assert.equal(next.amount, 260000);
  assert.equal(f.state.invoices[0].amount, 390000);
  assert.deepEqual(f.run("issue", { month: "2026-10" }), []);
});
test("partial payment, advance, cash date and billing month stay distinct", () => {
  const f = fixture();
  const [oct] = f.run("issue", { month: "2026-10" });
  const p = f.run("payment", {
    enrollmentId: f.enrollment.id,
    amount: 500000,
    accountId: f.account.id,
    method: "cash",
    date: "2026-09-28",
    allocations: [
      { invoiceId: f.invoice.id, amount: 200000 },
      { invoiceId: oct.id, amount: 300000 },
    ],
  });
  assert.equal(paymentCredit(f.state, p.id), 0);
  assert.equal(invoicePaid(f.state, f.invoice.id), 200000);
  assert.equal(report(f.state, "2026-09").income, 500000);
  assert.equal(report(f.state, "2026-10").income, 0);
  assert.equal(report(f.state, "2026-10").accrued, 390000);
});
test("failed multi-allocation is atomic and cannot allocate another student’s money", () => {
  const f = fixture();
  const before = structuredClone(f.state);
  assert.throws(() =>
    f.run("payment", {
      enrollmentId: f.enrollment.id,
      amount: 400000,
      accountId: f.account.id,
      method: "cash",
      date: "2026-09-28",
      allocations: [
        { invoiceId: f.invoice.id, amount: 200000 },
        { invoiceId: f.invoice.id, amount: 300000 },
      ],
    }),
  );
  assert.deepEqual(f.state, before);
});
test("refund requires allocation reversal and retains the original payment", () => {
  const f = fixture(),
    p = f.run("payment", {
      enrollmentId: f.enrollment.id,
      amount: 390000,
      accountId: f.account.id,
      method: "cash",
      date: "2026-09-28",
      allocations: [{ invoiceId: f.invoice.id, amount: 390000 }],
    });
  assert.throws(() =>
    f.run("refund", {
      paymentId: p.id,
      accountId: f.account.id,
      amount: 100000,
      date: "2026-10-01",
      note: "Refund",
    }),
  );
  const a = f.state.allocations[0];
  f.run("unallocate", { allocationId: a.id, date: "2026-10-01", note: "Xato" });
  assert.throws(() =>
    f.run("unallocate", {
      allocationId: a.id,
      date: "2026-10-01",
      note: "Yana",
    }),
  );
  f.run("refund", {
    paymentId: p.id,
    accountId: f.account.id,
    amount: 100000,
    date: "2026-10-01",
    note: "Refund",
  });
  assert.equal(paymentCredit(f.state, p.id), 290000);
  assert.equal(accountBalance(f.state, f.account.id), 290000);
  assert.equal(f.state.payments.length, 1);
  assert.equal(report(f.state, "2026-10").refunds, 100000);
});
test("late adjustment changes the open period result without rewriting the past", () => {
  const f = fixture();
  f.run("adjust", {
    invoiceId: f.invoice.id,
    amount: -90000,
    date: "2026-10-01",
    note: "Chegirma",
  });
  assert.equal(invoiceAmount(f.state, f.invoice), 300000);
  assert.equal(report(f.state, "2026-09").accrued, 390000);
  assert.equal(report(f.state, "2026-10").accrued, -90000);
});
test("transfers and owner contributions do not become tuition revenue", () => {
  const f = fixture(),
    bank = f.run("account", { name: "Bank", type: "bank" });
  f.run("capital", {
    accountId: f.account.id,
    kind: "opening",
    amount: 1000000,
    date: "2026-09-01",
    note: "Qoldiq",
  });
  f.run("transfer", {
    from: f.account.id,
    to: bank.id,
    amount: 300000,
    date: "2026-09-10",
    note: "Bankka",
  });
  assert.equal(accountBalance(f.state, f.account.id), 700000);
  assert.equal(accountBalance(f.state, bank.id), 300000);
  assert.equal(report(f.state, "2026-09").income, 0);
  assert.throws(() =>
    f.run("transfer", {
      from: bank.id,
      to: bank.id,
      amount: 1,
      date: "2026-09-10",
      note: "Xato",
    }),
  );
});
test("expenses separate accrual from payment and reject overpayment", () => {
  const f = fixture();
  f.run("capital", {
    accountId: f.account.id,
    kind: "owner_in",
    amount: 1000000,
    date: "2026-09-01",
    note: "Mablag‘",
  });
  const e = f.run("expense", {
    category: "Ijara",
    payee: "Bino",
    amount: 500000,
    date: "2026-09-01",
    note: "Sentabr",
  });
  f.run("expense_pay", {
    expenseId: e.id,
    accountId: f.account.id,
    amount: 200000,
    date: "2026-10-01",
    note: "Qisman",
  });
  assert.equal(report(f.state, "2026-09").expenseAccrued, 500000);
  assert.equal(report(f.state, "2026-09").paidExpenses, 0);
  assert.equal(report(f.state, "2026-10").paidExpenses, 200000);
  assert.throws(() =>
    f.run("expense_pay", {
      expenseId: e.id,
      accountId: f.account.id,
      amount: 400000,
      date: "2026-10-01",
      note: "Xato",
    }),
  );
});
test("percent payroll excludes advance months and catches later receipts once", () => {
  const f = fixture();
  f.run("contract", {
    teacherId: f.teacher.id,
    model: "percent",
    rate: 50,
    start: "2026-09-01",
    note: "Shart",
  });
  const [oct] = f.run("issue", { month: "2026-10" });
  f.run("payment", {
    enrollmentId: f.enrollment.id,
    amount: 490000,
    accountId: f.account.id,
    method: "cash",
    date: "2026-09-28",
    allocations: [
      { invoiceId: f.invoice.id, amount: 100000 },
      { invoiceId: oct.id, amount: 390000 },
    ],
  });
  const sept = f.run("payroll", {
    teacherId: f.teacher.id,
    month: "2026-09",
    note: "Hisob",
  });
  assert.equal(sept.amount, 50000);
  f.run("approve", { payrollId: sept.id });
  const octPay = f.run("payroll", {
    teacherId: f.teacher.id,
    month: "2026-10",
    note: "Hisob",
  });
  assert.equal(octPay.amount, 195000);
  f.run("approve", { payrollId: octPay.id });
  f.run("payment", {
    enrollmentId: f.enrollment.id,
    amount: 200000,
    accountId: f.account.id,
    method: "cash",
    date: "2026-11-01",
    allocations: [{ invoiceId: f.invoice.id, amount: 200000 }],
  });
  assert.equal(
    calculatePayroll(f.state, f.teacher.id, "2026-11").amount,
    100000,
  );
});
test("fixed and lesson payroll are based on contract dates and confirmed unique lessons", () => {
  const f = fixture();
  f.run("contract", {
    teacherId: f.teacher.id,
    model: "fixed",
    rate: 3000000,
    start: "2026-09-16",
    end: "2026-09-30",
    note: "Yarim oy",
  });
  assert.equal(
    calculatePayroll(f.state, f.teacher.id, "2026-09").amount,
    1500000,
  );
  f.run("contract", {
    teacherId: f.teacher.id,
    model: "lesson",
    rate: 100000,
    start: "2026-10-01",
    note: "Darsbay",
  });
  f.run("lesson", {
    enrollmentId: f.enrollment.id,
    date: "2026-10-02",
    note: "O‘tildi",
  });
  assert.throws(() =>
    f.run("lesson", {
      enrollmentId: f.enrollment.id,
      date: "2026-10-02",
      note: "Takror",
    }),
  );
  assert.equal(
    calculatePayroll(f.state, f.teacher.id, "2026-10").amount,
    100000,
  );
});
test("salary approval consumes advances once and refuses stale calculation", () => {
  const f = fixture();
  f.run("capital", {
    accountId: f.account.id,
    kind: "opening",
    amount: 2000000,
    date: "2026-09-01",
    note: "Qoldiq",
  });
  f.run("contract", {
    teacherId: f.teacher.id,
    model: "fixed",
    rate: 1000000,
    start: "2026-09-01",
    note: "Oylik",
  });
  f.run("advance", {
    teacherId: f.teacher.id,
    accountId: f.account.id,
    amount: 200000,
    date: "2026-09-10",
    note: "Avans",
  });
  const p = f.run("payroll", {
    teacherId: f.teacher.id,
    month: "2026-09",
    note: "Hisob",
  });
  const approved = f.run("approve", { payrollId: p.id });
  assert.equal(approved.advanceUsed, 200000);
  f.run("salary", {
    payrollId: p.id,
    accountId: f.account.id,
    amount: 800000,
    date: "2026-09-30",
    note: "Maosh",
  });
  assert.throws(() =>
    f.run("salary", {
      payrollId: p.id,
      accountId: f.account.id,
      amount: 1,
      date: "2026-09-30",
      note: "Ortiqcha",
    }),
  );
  assert.equal(report(f.state, "2026-09").salaryDue, 0);
  assert.equal(report(f.state, "2026-09").payrollAccrued, 1000000);
});
test("teacher is scoped to own records and requests cannot move funds", () => {
  const f = fixture(),
    other = f.run("teacher", { name: "Boshqa", legacyId: "teacher2" });
  f.run("contract", {
    teacherId: other.id,
    model: "fixed",
    rate: 9999999,
    start: "2026-09-01",
    note: "Private",
  });
  const teacher = {
    role: "teacher",
    userId: randomUUID(),
    teacherId: f.teacher.id,
  };
  assert.throws(() =>
    execute(f.state, teacher, {
      type: "account",
      payload: { name: "X", type: "cash" },
    }),
  );
  const { state } = execute(f.state, teacher, {
    type: "request",
    payload: {
      teacherId: other.id,
      type: "advance",
      amount: 100000,
      note: "Avans",
    },
  });
  assert.equal(state.requests[0].teacherId, f.teacher.id);
  assert.equal(state.movements.length, 0);
  const visible = teacherView(state, f.teacher.id);
  assert.equal(visible.teachers.length, 1);
  assert.equal(visible.contracts.length, 0);
  assert.equal(visible.audit.length, 0);
  assert.equal(visible.accounts.length, 0);
});
test("closing requires reconciliation and locks writes until an audited reopen", () => {
  const f = fixture();
  f.run("capital", {
    accountId: f.account.id,
    kind: "opening",
    amount: 100,
    date: "2026-09-01",
    note: "Qoldiq",
  });
  assert.throws(() => f.run("close", { month: "2026-09", note: "Yopish" }));
  f.run("reconcile", {
    accountId: f.account.id,
    amount: 100,
    date: "2026-09-30",
    note: "Mos",
  });
  f.run("close", { month: "2026-09", note: "Yopish" });
  assert.throws(() =>
    f.run("expense", {
      amount: 1,
      date: "2026-09-01",
      category: "X",
      payee: "X",
      note: "X",
    }),
  );
  f.run("reopen", { month: "2026-09", note: "Tekshiruv" });
  f.run("expense", {
    amount: 1,
    date: "2026-09-01",
    category: "X",
    payee: "X",
    note: "X",
  });
  assert.equal(f.state.audit.at(-2).action, "reopen");
});
test("legacy migration does not invent old debt or current cash and is repeatable", () => {
  const rows = [
    {
      teacher_id: "teacher1",
      data: {
        groups: [{ id: "g1", name: "G", schedule: { days: ["mon"] } }],
        students: [{ id: "s1", name: "S", groupId: "g1" }],
        payments: [
          { id: "p1", studentId: "s1", amount: 100000, date: "2026-09-01" },
        ],
      },
    },
  ];
  const missing = migrateLegacy(rows, { cutover: "2026-10-01" });
  assert.equal(missing.missing.length, 1);
  const r = migrateLegacy(rows, { cutover: "2026-10-01", defaultFee: 400000 });
  assert.equal(r.state.invoices.length, 0);
  assert.equal(r.state.movements.length, 0);
  assert.equal(paymentCredit(r.state, r.state.payments[0].id), 0);
  const again = migrateLegacy(
    rows,
    { cutover: "2026-10-01", defaultFee: 400000 },
    r.state,
  );
  assert.deepEqual(again.counts, {
    teachers: 0,
    enrollments: 0,
    archivedPayments: 0,
  });
});

test("post-payroll refund is recovered next period without changing paid salary", () => {
  const f = fixture();
  f.run("contract", {
    teacherId: f.teacher.id,
    model: "percent",
    rate: 50,
    start: "2026-09-01",
    note: "Foiz",
  });
  const payment = f.run("payment", {
    enrollmentId: f.enrollment.id,
    accountId: f.account.id,
    amount: 390000,
    method: "cash",
    date: "2026-09-20",
    allocations: [{ invoiceId: f.invoice.id, amount: 390000 }],
  });
  const sept = f.run("payroll", {
    teacherId: f.teacher.id,
    month: "2026-09",
    note: "Hisob",
  });
  f.run("approve", { payrollId: sept.id });
  f.run("unallocate", {
    allocationId: f.state.allocations[0].id,
    date: "2026-10-01",
    note: "Qaytarish",
  });
  const oct = f.run("payroll", {
    teacherId: f.teacher.id,
    month: "2026-10",
    note: "Qaytarish tuzatishi",
  });
  assert.equal(oct.amount, -195000);
  const approved = f.run("approve", { payrollId: oct.id });
  assert.equal(approved.advanceUsed, 0);
  f.run("allocate", {
    paymentId: payment.id,
    date: "2026-11-01",
    allocations: [{ invoiceId: f.invoice.id, amount: 390000 }],
  });
  const nov = f.run("payroll", {
    teacherId: f.teacher.id,
    month: "2026-11",
    note: "Keyingi hisob",
  });
  const next = f.run("approve", { payrollId: nov.id });
  assert.equal(next.recoveryUsed, 195000);
  assert.equal(next.amount, 195000);
  assert.equal(f.state.payrolls[0].amount, 195000);
});
test("transfer retains student identity, disjoint dates and original invoice snapshots", () => {
  const f = fixture(),
    other = f.run("teacher", { name: "Yangi", legacyId: "teacher2" });
  const moved = f.run("transfer_enrollment", {
    enrollmentId: f.enrollment.id,
    teacherId: other.id,
    groupId: "g2",
    groupName: "Yangi",
    start: "2026-10-15",
    days: ["tue", "thu"],
    note: "Ko‘chdi",
  });
  assert.equal(moved.studentId, f.enrollment.studentId);
  assert.equal(f.state.enrollments[0].end, "2026-10-14");
  assert.equal(f.state.invoices[0].teacherId, f.teacher.id);
  assert.equal(moved.teacherId, other.id);
});

test("previous month closes against its own reconciled balance after later cash movement", () => {
  const f = fixture();
  f.run("capital", {
    accountId: f.account.id,
    kind: "opening",
    amount: 100000,
    date: "2026-09-01",
    note: "Qoldiq",
  });
  f.run("capital", {
    accountId: f.account.id,
    kind: "owner_in",
    amount: 200000,
    date: "2026-10-01",
    note: "Keyingi oy",
  });
  const r = f.run("reconcile", {
    accountId: f.account.id,
    amount: 100000,
    date: "2026-09-30",
    note: "Sentabr qoldig‘i",
  });
  assert.equal(r.expected, 100000);
  f.run("close", { month: "2026-09", note: "Yopildi" });
  assert.equal(accountBalance(f.state, f.account.id), 300000);
});

test("expense payments can be reversed and corrected without erasing prior accrual", () => {
  const f = fixture();
  f.run("capital", {
    accountId: f.account.id,
    kind: "opening",
    amount: 1000000,
    date: "2026-09-01",
    note: "Qoldiq",
  });
  const e = f.run("expense", {
    category: "Ijara",
    payee: "Bino",
    amount: 500000,
    date: "2026-09-01",
    note: "Ijara",
  });
  const payment = f.run("expense_pay", {
    expenseId: e.id,
    accountId: f.account.id,
    amount: 500000,
    date: "2026-09-20",
    note: "To‘lov",
  });
  assert.throws(() =>
    f.run("expense_adjust", {
      expenseId: e.id,
      amount: -100000,
      date: "2026-10-01",
      note: "Tuzatish",
    }),
  );
  f.run("movement_reverse", {
    movementId: payment.id,
    date: "2026-10-01",
    note: "Xato hisob",
  });
  f.run("expense_adjust", {
    expenseId: e.id,
    amount: -100000,
    date: "2026-10-01",
    note: "Tarif xatosi",
  });
  assert.equal(report(f.state, "2026-09").expenseAccrued, 500000);
  assert.equal(report(f.state, "2026-10").expenseAccrued, -100000);
  assert.equal(report(f.state, "2026-10").accrued, 0);
  assert.throws(() =>
    f.run("movement_reverse", {
      movementId: payment.id,
      date: "2026-10-01",
      note: "Yana",
    }),
  );
  assert.equal(accountBalance(f.state, f.account.id), 1000000);
});
test("backdated outflow cannot consume a later deposit", () => {
  const f = fixture();
  f.run("capital", {
    accountId: f.account.id,
    kind: "opening",
    amount: 100,
    date: "2026-10-01",
    note: "Qoldiq",
  });
  assert.throws(() =>
    f.run("capital", {
      accountId: f.account.id,
      kind: "owner_out",
      amount: 100,
      date: "2026-09-01",
      note: "Oldin",
    }),
  );
});

test("manual-price migration retains students without inventing fees or debt", () => {
  const rows = [
    {
      teacher_id: "teacher1",
      data: {
        groups: [{ id: "g", name: "G", schedule: { days: ["mon"] } }],
        students: [{ id: "s", name: "S", groupId: "g" }],
        payments: [],
      },
    },
    { teacher_id: "main", data: { groups: [{ id: "old" }], students: [] } },
  ];
  const result = migrateLegacy(rows, {
    cutover: "2026-12-01",
    allowUnpriced: true,
  });
  assert.equal(result.counts.teachers, 1);
  assert.equal(result.counts.enrollments, 1);
  assert.equal(result.state.tariffs.length, 0);
  assert.equal(result.state.invoices.length, 0);
  assert.equal(result.missing[0].reason, "missing_tariff");
});
