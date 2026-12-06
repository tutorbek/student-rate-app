/* eslint-disable react/jsx-key -- Table supplies stable keys for its cell elements. */
import React, { useMemo, useRef, useState } from "react";
import FinanceDialog from "./FinanceDialog";
import TeacherFinanceView from "../teacher/TeacherFinanceView";
import {
  balance,
  expenseTotal,
  credit,
  exportCsv,
  printReceipt,
  financeApi,
  invoiceTotal,
  localDay,
  moneyText,
  paid,
  summary,
  total,
} from "../../utils/finance";
import "./FinanceWorkspace.css";

const actions = {
  teacher: "O‘qituvchi qo‘shildi",
  account: "Hisob ochildi",
  capital: "Mablag‘ kiritildi",
  enrollment: "Yozilish",
  enrollment_change: "Yozilish o‘zgardi",
  tariff: "Tarif",
  issue: "Hisob chiqarildi",
  adjust: "Hisob tuzatildi",
  payment: "To‘lov",
  allocate: "Taqsimot",
  unallocate: "Taqsimot ajratildi",
  refund: "Qaytarish",
  reverse: "Revers",
  transfer: "O‘tkazma",
  expense: "Xarajat",
  expense_pay: "Xarajat to‘landi",
  expense_adjust: "Xarajat tuzatildi",
  movement_reverse: "Pul amali revers qilindi",
  contract: "Maosh sharti",
  contract_end: "Shartnoma tugadi",
  lesson: "Dars tasdiqlandi",
  payroll: "Maosh hisoblandi",
  approve: "Maosh tasdiqlandi",
  salary: "Maosh to‘landi",
  advance: "Avans",
  request: "So‘rov",
  request_resolve: "So‘rovga javob",
  reconcile: "Solishtirish",
  close: "Oy yopildi",
  reopen: "Oy ochildi",
  opening_debt: "Boshlang‘ich qarz",
  payroll_adjust: "Maosh tuzatildi",
  payroll_recalculate: "Maosh qayta hisoblandi",
  reconcile_adjust: "Kassa farqi",
};
const labels = {
  payment: "To‘lov",
  refund: "Qaytarish",
  reversal: "Revers",
  cash_difference: "Kassa farqi",
  expense: "Xarajat to‘lovi",
  salary: "Maosh to‘lovi",
  advance: "Avans",
  transfer: "Ichki o‘tkazma",
  opening: "Boshlang‘ich qoldiq",
  owner_in: "Egadan kirim",
  owner_out: "Egaga chiqim",
};
const field = (name, label, type = "text", value = "", extra = {}) => ({
  name,
  label,
  type,
  value,
  ...extra,
});
const choice = (name, label, options, value, required = true) => ({
  name,
  label,
  options,
  value,
  required,
});
const note = () => field("note", "Sabab / izoh", "textarea");
const amount = (value = "") => field("amount", "Summa, so‘m", "number", value);
const dateField = () => field("date", "Pul / amal sanasi", "date", localDay());
const status = {
  draft: "Qoralama",
  approved: "Tasdiqlangan",
  pending: "Kutilmoqda",
  accepted: "Qabul qilingan",
  rejected: "Rad etilgan",
};
function Table({ heads, rows, empty = "Ma’lumot yo‘q." }) {
  return (
    <div className="finance-table-scroll">
      <table
        className={
          "finance-table" + (heads.length === 2 ? " finance-table-compact" : "")
        }
      >
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((r, i) => (
              <tr key={r.id || i}>
                {r.cells.map((v, j) => (
                  <td key={j}>
                    {React.isValidElement(v)
                      ? React.cloneElement(v, { key: j })
                      : v}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={heads.length}>{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
function Action({ children, onClick, disabled }) {
  return (
    <button
      className="btn btn-secondary btn-sm"
      onClick={onClick}
      disabled={disabled}
      type="button"
    >
      {children}
    </button>
  );
}

export default function FinanceWorkspace({
  finance,
  groups = [],
  students = [],
  allTeachersData = {},
}) {
  const { snapshot, error, loading, refresh } = finance;
  const [tab, setTab] = useState("students"),
    [month, setMonth] = useState(localDay().slice(0, 7)),
    [query, setQuery] = useState(""),
    [teacher, setTeacher] = useState(""),
    [debtOnly, setDebtOnly] = useState(false);
  const [dialog, setDialog] = useState(null),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState(""),
    [message, setMessage] = useState("");
  const attempt = useRef(null);
  const s = snapshot?.state,
    admin = snapshot?.actor.role === "admin";
  const totals = useMemo(() => (s ? summary(s, month) : null), [s, month]);
  const open = (title, type, fields, base = {}, transform = null) => {
    attempt.current = null;
    setFormError("");
    setDialog({ title, type, fields, base, transform });
  };
  const action =
    (title, type, fields, base = {}, transform) =>
    () =>
      open(title, type, fields, base, transform);
  const submit = async (values) => {
    const payload = { ...dialog.base, ...values };
    const transformed = dialog.transform ? dialog.transform(payload) : payload;
    const fingerprint = JSON.stringify(transformed);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { key: crypto.randomUUID(), fingerprint };
    setBusy(true);
    setFormError("");
    try {
      await financeApi("/commands", {
        method: "POST",
        body: JSON.stringify({
          type: dialog.type,
          payload: transformed,
          key: attempt.current.key,
          revision: snapshot.revision,
        }),
      });
      setDialog(null);
      attempt.current = null;
      setMessage("Amal serverda saqlandi.");
      await refresh();
    } catch (e) {
      setFormError(e.message);
      if (e.status === 409) {
        attempt.current = null;
        await refresh().catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  };
  if (!snapshot)
    return (
      <section className="finance-workspace">
        <div className="page-header">
          <h2 className="page-title">Moliya</h2>
        </div>
        {loading ? (
          <p role="status">Hisoblar yuklanmoqda…</p>
        ) : (
          <div className="finance-panel">
            <p role="alert">{error || "Moliya ma’lumotlari mavjud emas."}</p>
            <button
              className="btn btn-secondary"
              onClick={() => refresh().catch(() => {})}
            >
              Qayta urinish
            </button>
          </div>
        )}
      </section>
    );
  const tOptions = s.teachers.map((t) => ({ value: t.id, label: t.name }));
  const sourceStudents = Object.entries(allTeachersData)
    .filter(([id]) => id !== "admin")
    .flatMap(([legacyId, data]) =>
      (data.students || [])
        .filter((student) => !student.deleted)
        .map((student) => ({
          ...student,
          sourceTeacherId: legacyId,
          key: legacyId + ":" + student.id,
        })),
    );
  const sourceGroups = Object.entries(allTeachersData)
    .filter(([id]) => id !== "admin")
    .flatMap(([legacyId, data]) =>
      (data.groups || [])
        .filter((group) => !group.deleted)
        .map((group) => ({
          ...group,
          sourceTeacherId: legacyId,
          key: legacyId + ":" + group.id,
        })),
    );
  const enroll = () =>
    open(
      "O‘quvchini moliyaga yozish",
      "enrollment",
      [
        choice(
          "sourceStudent",
          "O‘quvchi",
          sourceStudents.map((v) => ({ value: v.key, label: v.name })),
        ),
        choice(
          "sourceGroup",
          "Guruh",
          sourceGroups.map((v) => ({ value: v.key, label: v.name })),
        ),
        field("start", "Hisob boshlanishi", "date", localDay()),
        field("end", "Tugash", "date", "", { required: false }),
      ],
      {},
      (v) => {
        const student = sourceStudents.find((x) => x.key === v.sourceStudent),
          group = sourceGroups.find((x) => x.key === v.sourceGroup);
        return {
          ...v,
          studentId: student.key,
          studentName: student.name,
          groupId: group.key,
          groupName: group.name,
          teacherId: s.teachers.find(
            (t) => t.legacyId === group.sourceTeacherId,
          )?.id,
          days: group.schedule?.days || [],
        };
      },
    );
  const remind = async (i) => {
    try {
      await navigator.clipboard.writeText(
        "Assalomu alaykum! " +
          i.snapshot.studentName +
          "ning " +
          i.month +
          " oyi uchun " +
          moneyText(Math.max(0, invoiceTotal(s, i) - paid(s, i.id))) +
          " to‘lovi qolgan. To‘lov muddati: " +
          i.dueDate +
          ".",
      );
      setMessage("Eslatma matni nusxalandi.");
    } catch {
      setMessage("Eslatma matnini nusxalab bo‘lmadi.");
    }
  };
  const transferEnrollment = (e) =>
    open(
      "Boshqa guruhga ko‘chirish",
      "transfer_enrollment",
      [
        choice(
          "sourceGroup",
          "Yangi guruh",
          sourceGroups.map((g) => ({ value: g.key, label: g.name })),
        ),
        field("start", "Yangi guruhdagi birinchi kun", "date", localDay()),
        note(),
      ],
      { enrollmentId: e.id },
      (p) => {
        const g = sourceGroups.find((g) => g.key === p.sourceGroup);
        return {
          ...p,
          groupId: g.key,
          groupName: g.name,
          days: g.schedule?.days || [],
          teacherId: s.teachers.find((t) => t.legacyId === g.sourceTeacherId)
            ?.id,
        };
      },
    );
  const eOptions = s.enrollments.map((e) => ({
    value: e.id,
    label: e.studentName + " · " + e.groupName,
  }));
  const aOptions = s.accounts.map((a) => ({
    value: a.id,
    label: a.name + " · " + moneyText(balance(s, a.id)),
  }));
  const account = () => choice("accountId", "Pul hisobi", aOptions);
  const teacherField = () => choice("teacherId", "O‘qituvchi", tOptions);
  const nameTeacher = (id) => s.teachers.find((t) => t.id === id)?.name || "—";
  const nameAccount = (id) => s.accounts.find((a) => a.id === id)?.name || "—";
  const selectedInvoices = s.invoices.filter(
    (i) =>
      i.month === month &&
      (!teacher || i.teacherId === teacher) &&
      (!debtOnly || invoiceTotal(s, i) > paid(s, i.id)) &&
      (i.snapshot.studentName + " " + i.snapshot.groupName)
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const selectedPayrolls = s.payrolls.filter(
    (p) => p.month === month && (!teacher || p.teacherId === teacher),
  );
  const pay = (i) =>
    open(
      "To‘lovni qabul qilish",
      "payment",
      [
        amount(Math.max(0, invoiceTotal(s, i) - paid(s, i.id))),
        account(),
        choice("method", "To‘lov usuli", [
          { value: "cash", label: "Naqd" },
          { value: "card", label: "Karta" },
          { value: "bank", label: "Bank" },
        ]),
        dateField(),
        { ...note(), required: false },
      ],
      { enrollmentId: i.enrollmentId },
      (p) => ({
        ...p,
        allocations:
          Number(p.amount) > 0
            ? [
                {
                  invoiceId: i.id,
                  amount: Math.min(
                    Number(p.amount),
                    Math.max(0, invoiceTotal(s, i) - paid(s, i.id)),
                  ),
                },
              ].filter((a) => a.amount > 0)
            : [],
      }),
    );
  const tabs = admin
    ? [
        ["students", "To‘lovlar"],
        ["cash", "Kassa"],
        ["expenses", "Xarajatlar"],
        ["salary", "Maoshlar"],
        ["reports", "Hisobotlar"],
        ["settings", "Sozlamalar"],
      ]
    : [
        ["salary", "Maoshim"],
        ["students", "Guruhlar to‘lovi"],
        ["requests", "So‘rovlar"],
        ["calculator", "Kalkulyator"],
      ];
  const actualTab = tabs.some((t) => t[0] === tab) ? tab : tabs[0][0];
  const exportInvoices = () =>
    exportCsv("hisoblar-" + month, [
      ["O‘quvchi", "Guruh", "Oy", "Hisob", "To‘langan", "Qarz"],
      ...selectedInvoices.map((i) => [
        i.snapshot.studentName,
        i.snapshot.groupName,
        i.month,
        invoiceTotal(s, i),
        paid(s, i.id),
        Math.max(0, invoiceTotal(s, i) - paid(s, i.id)),
      ]),
    ]);
  return (
    <section className="finance-workspace" aria-label="Moliya">
      <div className="page-header finance-toolbar">
        <div>
          <h2 className="page-title">{admin ? "Moliya" : "Mening moliyam"}</h2>
          <p className="finance-muted">
            {admin ? "Markaz hisoblari" : "Shaxsiy maosh va guruhlar hisobi"} ·
            UZS
          </p>
        </div>
        <button
          className="btn btn-secondary"
          disabled={loading || busy}
          onClick={() => refresh().catch(() => {})}
        >
          {loading ? "Yangilanmoqda…" : "Yangilash"}
        </button>
      </div>
      {error && (
        <p className="finance-error" role="alert">
          {error} Oxirgi nusxa ko‘rsatilmoqda; yozishdan oldin yangilang.
        </p>
      )}
      {admin && !s.tariffs.length && (
        <p className="finance-notice">
          Tariflar hali belgilanmagan. Sozlamalar → Tarif orqali markaz, guruh
          yoki o‘quvchi uchun narxni kiriting. Hisob chiqarilmaguncha qarzdorlik
          yaratilmaydi.
        </p>
      )}
      {message && (
        <p className="finance-notice" role="status">
          {message}
        </p>
      )}
      <div className="finance-toolbar finance-panel">
        <label className="finance-inline">
          Davr{" "}
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        {admin && (
          <label className="finance-inline">
            O‘qituvchi
            <select
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
            >
              <option value="">Barchasi</option>
              {tOptions.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="finance-muted">
          Oxirgi yangilanish:{" "}
          {new Date(snapshot.asOf).toLocaleString("uz-UZ", {
            timeZone: "Asia/Tashkent",
          })}
        </span>
      </div>
      {admin && (
        <dl className="finance-kpis">
          {[
            ["Pul tushumi", totals.income],
            ["Pul chiqimi", totals.outgoing],
            ["Hisoblardagi qoldiq", totals.balance],
            ["Jami qarzdorlik", totals.debt],
          ].map(([l, v]) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>{moneyText(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      <nav className="finance-tabs" aria-label="Moliya bo‘limlari">
        {tabs.map(([id, label]) => (
          <button
            type="button"
            aria-current={actualTab === id ? "page" : undefined}
            key={id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {actualTab === "students" && (
        <div className="finance-panel">
          <div className="finance-toolbar">
            <label className="finance-inline">
              Qidirish
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="O‘quvchi yoki guruh"
              />
            </label>
            <label className="finance-inline">
              <input
                type="checkbox"
                checked={debtOnly}
                onChange={(e) => setDebtOnly(e.target.checked)}
              />
              Qarzdorlar
            </label>
            <div className="finance-actions">
              <Action onClick={exportInvoices}>CSV</Action>
              {admin && (
                <>
                  <Action
                    onClick={enroll}
                    disabled={!sourceStudents.length || !sourceGroups.length}
                  >
                    O‘quvchini ulash
                  </Action>
                  <Action
                    onClick={action(
                      "Oylik hisoblarni chiqarish",
                      "issue",
                      [field("month", "Hisob oyi", "month", month)],
                      {},
                    )}
                  >
                    Hisob chiqarish
                  </Action>
                  <Action
                    onClick={action("Oldindan to‘lov", "payment", [
                      choice("enrollmentId", "O‘quvchi", eOptions),
                      amount(),
                      account(),
                      choice("method", "Usul", [
                        { value: "cash", label: "Naqd" },
                        { value: "card", label: "Karta" },
                        { value: "bank", label: "Bank" },
                      ]),
                      dateField(),
                      note(),
                    ])}
                    disabled={!eOptions.length || !aOptions.length}
                  >
                    Oldindan to‘lov
                  </Action>
                </>
              )}
            </div>
          </div>
          <Table
            heads={[
              "O‘quvchi / guruh",
              "Oy / muddat",
              "Hisob",
              "To‘langan",
              "Qoldiq",
              ...(admin ? ["Amallar"] : []),
            ]}
            rows={selectedInvoices.map((i) => ({
              id: i.id,
              cells: [
                <>
                  <strong>{i.snapshot.studentName}</strong>
                  <small>
                    {i.snapshot.groupName} · {nameTeacher(i.teacherId)}
                  </small>
                </>,
                <>
                  {i.month}
                  <small>{i.dueDate}</small>
                </>,
                moneyText(invoiceTotal(s, i)),
                moneyText(paid(s, i.id)),
                <>
                  {moneyText(Math.max(0, invoiceTotal(s, i) - paid(s, i.id)))}
                  <small>
                    {invoiceTotal(s, i) <= paid(s, i.id)
                      ? "To‘langan"
                      : paid(s, i.id) > 0
                        ? "Qisman"
                        : "To‘lanmagan"}
                  </small>
                </>,
                ...(admin
                  ? [
                      <div className="finance-actions">
                        <Action
                          onClick={() => remind(i)}
                          disabled={invoiceTotal(s, i) <= paid(s, i.id)}
                        >
                          Eslatma
                        </Action>
                        <Action
                          onClick={action(
                            "To‘lov muddatini o‘zgartirish",
                            "invoice_due",
                            [
                              field(
                                "dueDate",
                                "To‘lov muddati",
                                "date",
                                i.dueDate,
                              ),
                              note(),
                            ],
                            { invoiceId: i.id },
                          )}
                        >
                          Muddat
                        </Action>
                        <Action
                          onClick={() => pay(i)}
                          disabled={
                            !aOptions.length ||
                            invoiceTotal(s, i) <= paid(s, i.id)
                          }
                        >
                          To‘lov
                        </Action>
                        <Action
                          onClick={action(
                            "Hisobni tuzatish",
                            "adjust",
                            [
                              field(
                                "amount",
                                "O‘zgarish, so‘m (+ yoki −)",
                                "number",
                                "",
                                { min: -1e12 },
                              ),
                              dateField(),
                              note(),
                            ],
                            { invoiceId: i.id },
                          )}
                        >
                          Tuzatish
                        </Action>
                        <Action
                          onClick={() =>
                            open("Taqsimlangan to‘lovlar", "unallocate", [
                              choice(
                                "allocationId",
                                "Ajratiladigan to‘lov",
                                s.allocations
                                  .filter(
                                    (a) =>
                                      a.invoiceId === i.id &&
                                      a.amount > 0 &&
                                      !s.allocations.some(
                                        (r) => r.reverses === a.id,
                                      ),
                                  )
                                  .map((a) => ({
                                    value: a.id,
                                    label: a.date + " · " + moneyText(a.amount),
                                  })),
                              ),
                              dateField(),
                              note(),
                            ])
                          }
                          disabled={paid(s, i.id) <= 0}
                        >
                          Taqsimot
                        </Action>
                      </div>,
                    ]
                  : []),
              ],
            }))}
          />
          <h3>O‘quvchi yozilishlari</h3>
          <Table
            heads={["O‘quvchi", "Guruh", "Davr", ...(admin ? ["Amallar"] : [])]}
            rows={s.enrollments
              .filter(
                (e) =>
                  (!teacher || e.teacherId === teacher) &&
                  e.studentName.toLowerCase().includes(query.toLowerCase()),
              )
              .map((e) => ({
                id: e.id,
                cells: [
                  e.studentName,
                  e.groupName,
                  e.start + " — " + (e.end || "davom etmoqda"),
                  ...(admin
                    ? [
                        <div className="finance-actions">
                          <Action
                            onClick={action(
                              "O‘quvchi uchun hisob chiqarish",
                              "issue",
                              [field("month", "Hisob oyi", "month", month)],
                              { enrollmentId: e.id },
                            )}
                          >
                            Hisob chiqarish
                          </Action>
                          <Action
                            onClick={() => transferEnrollment(e)}
                            disabled={!!e.end || !sourceGroups.length}
                          >
                            Ko‘chirish
                          </Action>
                          <Action
                            onClick={action(
                              "Keyingi hisoblar uchun dars kunlari",
                              "enrollment_change",
                              [
                                field(
                                  "days",
                                  "Dars kunlari",
                                  "text",
                                  e.days.join(","),
                                  {
                                    help: "mon,tue,wed,thu,fri,sat,sun; chiqarilgan hisoblar o‘zgarmaydi",
                                  },
                                ),
                                dateField(),
                                note(),
                              ],
                              { enrollmentId: e.id },
                              (p) => ({
                                ...p,
                                days: p.days.split(",").map((d) => d.trim()),
                              }),
                            )}
                          >
                            Dars kunlari
                          </Action>
                          <Action
                            onClick={action(
                              "Yozilishni tugatish",
                              "enrollment_change",
                              [
                                field(
                                  "end",
                                  "Oxirgi faol sana",
                                  "date",
                                  localDay(),
                                ),
                                dateField(),
                                note(),
                              ],
                              { enrollmentId: e.id },
                            )}
                          >
                            Tugatish
                          </Action>
                          <Action
                            onClick={action(
                              "Davrni muzlatish",
                              "enrollment_change",
                              [
                                field(
                                  "freezeStart",
                                  "Birinchi kun",
                                  "date",
                                  localDay(),
                                ),
                                field(
                                  "freezeEnd",
                                  "Oxirgi kun",
                                  "date",
                                  localDay(),
                                ),
                                dateField(),
                                note(),
                              ],
                              { enrollmentId: e.id },
                              (p) => ({
                                ...p,
                                freezes: [
                                  ...e.freezes,
                                  { start: p.freezeStart, end: p.freezeEnd },
                                ],
                              }),
                            )}
                          >
                            Muzlatish
                          </Action>
                        </div>,
                      ]
                    : []),
                ],
              }))}
          />
        </div>
      )}
      {actualTab === "cash" && (
        <div className="finance-panel">
          <div className="finance-toolbar">
            <h3>Pul hisoblari</h3>
            <div className="finance-actions">
              <Action
                onClick={action("Hisob ochish", "account", [
                  field("name", "Hisob nomi"),
                  choice("type", "Turi", [
                    { value: "cash", label: "Naqd kassa" },
                    { value: "bank", label: "Bank" },
                  ]),
                ])}
              >
                Hisob ochish
              </Action>
              <Action
                disabled={aOptions.length < 2}
                onClick={action("Hisoblar orasida o‘tkazish", "transfer", [
                  choice("from", "Qaysi hisobdan", aOptions),
                  choice("to", "Qaysi hisobga", aOptions),
                  amount(),
                  dateField(),
                  note(),
                ])}
              >
                O‘tkazma
              </Action>
              <Action
                onClick={action("Qoldiq / egasi mablag‘i", "capital", [
                  account(),
                  choice("kind", "Operatsiya", [
                    { value: "opening", label: "Boshlang‘ich qoldiq" },
                    { value: "owner_in", label: "Egadan kirim" },
                    { value: "owner_out", label: "Egaga chiqim" },
                  ]),
                  amount(),
                  dateField(),
                  note(),
                ])}
                disabled={!aOptions.length}
              >
                Kirim / chiqim
              </Action>
            </div>
          </div>
          <Table
            heads={["Hisob", "Turi", "Qoldiq", "Solishtirish"]}
            rows={s.accounts.map((a) => ({
              id: a.id,
              cells: [
                a.name,
                a.type === "cash" ? "Naqd" : "Bank",
                moneyText(balance(s, a.id)),
                <Action
                  onClick={action(
                    "Hisobni solishtirish",
                    "reconcile",
                    [amount(balance(s, a.id)), dateField(), note()],
                    { accountId: a.id },
                  )}
                >
                  Solishtirish
                </Action>,
              ],
            }))}
          />
          <h3>Pul harakati · {month}</h3>
          <Action
            onClick={() =>
              exportCsv("pul-harakati-" + month, [
                ["Sana", "Hisob", "Turi", "Summa", "Izoh"],
                ...s.movements
                  .filter((m) => m.date.startsWith(month))
                  .map((m) => [
                    m.date,
                    nameAccount(m.accountId),
                    labels[m.kind],
                    m.amount,
                    m.note,
                  ]),
              ])
            }
          >
            CSV
          </Action>
          <Table
            heads={["Sana", "Hisob", "Operatsiya", "Summa", "Izoh", "Amal"]}
            rows={s.movements
              .filter((m) => m.date.startsWith(month))
              .map((m) => ({
                id: m.id,
                cells: [
                  m.date,
                  nameAccount(m.accountId),
                  labels[m.kind] || m.kind,
                  moneyText(m.amount),
                  m.note,
                  !["payment", "refund", "reversal"].includes(m.kind) &&
                  !m.reverses &&
                  !s.movements.some((r) => r.reverses === m.id) ? (
                    <Action
                      onClick={action(
                        "Pul amalini revers qilish",
                        "movement_reverse",
                        [dateField(), note()],
                        { movementId: m.id },
                      )}
                    >
                      Revers
                    </Action>
                  ) : (
                    "—"
                  ),
                ],
              }))}
          />
          <h3>To‘lovlar va oldindan to‘lov</h3>
          <Table
            heads={["Sana / o‘quvchi", "Summa", "Erkin qoldiq", "Amallar"]}
            rows={s.payments.map((p) => ({
              id: p.id,
              cells: [
                <>
                  {p.date}
                  <small>
                    {s.enrollments.find((e) => e.studentId === p.studentId)
                      ?.studentName ||
                      p.studentName ||
                      p.studentId}
                    {p.archived ? " · Eski tarix" : ""}
                  </small>
                </>,
                moneyText(p.amount),
                moneyText(credit(s, p)),
                <div className="finance-actions">
                  <Action
                    onClick={() =>
                      printReceipt(
                        p,
                        s.enrollments.find((e) => e.studentId === p.studentId)
                          ?.studentName ||
                          p.studentName ||
                          "O‘quvchi",
                      )
                    }
                  >
                    To‘lov tasdig‘i
                  </Action>
                  {!p.archived && (
                    <>
                      <Action
                        disabled={credit(s, p) <= 0}
                        onClick={() =>
                          open(
                            "To‘lovni hisobga taqsimlash",
                            "allocate",
                            [
                              choice(
                                "invoiceId",
                                "Hisob",
                                s.invoices
                                  .filter(
                                    (i) =>
                                      i.studentId === p.studentId &&
                                      invoiceTotal(s, i) > paid(s, i.id),
                                  )
                                  .sort((a, b) =>
                                    a.dueDate.localeCompare(b.dueDate),
                                  )
                                  .map((i) => ({
                                    value: i.id,
                                    label:
                                      i.month +
                                      " · " +
                                      i.snapshot.groupName +
                                      " · " +
                                      moneyText(
                                        invoiceTotal(s, i) - paid(s, i.id),
                                      ),
                                  })),
                              ),
                              amount(credit(s, p)),
                              dateField(),
                            ],
                            { paymentId: p.id },
                            (v) => ({
                              ...v,
                              allocations: [
                                { invoiceId: v.invoiceId, amount: v.amount },
                              ],
                            }),
                          )
                        }
                      >
                        Taqsimlash
                      </Action>
                      <Action
                        disabled={credit(s, p) <= 0}
                        onClick={action(
                          "Pulni qaytarish",
                          "refund",
                          [
                            amount(credit(s, p)),
                            account(),
                            dateField(),
                            note(),
                          ],
                          { paymentId: p.id },
                        )}
                      >
                        Qaytarish
                      </Action>
                      <Action
                        disabled={credit(s, p) <= 0}
                        onClick={action(
                          "Xato qaydni revers qilish",
                          "reverse",
                          [
                            amount(credit(s, p)),
                            account(),
                            dateField(),
                            note(),
                          ],
                          { paymentId: p.id },
                        )}
                      >
                        Revers
                      </Action>
                    </>
                  )}
                </div>,
              ],
            }))}
          />
          <h3>Solishtirishlar</h3>
          <Table
            heads={["Sana", "Hisob", "Hisoblangan", "Amaldagi", "Farq"]}
            rows={s.reconciliations.map((r) => ({
              id: r.id,
              cells: [
                r.date,
                nameAccount(r.accountId),
                moneyText(r.expected),
                moneyText(r.actual),
                <>
                  {moneyText(r.difference)}
                  {r.difference !== 0 &&
                    !s.movements.some((m) => m.reconciliationId === r.id) && (
                      <Action
                        onClick={action(
                          "Kassa farqini qayd etish",
                          "reconcile_adjust",
                          [dateField(), note()],
                          { reconciliationId: r.id },
                        )}
                      >
                        Farqni qayd etish
                      </Action>
                    )}
                </>,
              ],
            }))}
          />
        </div>
      )}
      {actualTab === "expenses" && (
        <div className="finance-panel">
          <div className="finance-toolbar">
            <h3>Xarajatlar</h3>
            <Action
              onClick={action("Xarajat majburiyati", "expense", [
                field("category", "Kategoriya"),
                field("payee", "Oluvchi"),
                amount(),
                dateField(),
                note(),
              ])}
            >
              Xarajat qo‘shish
            </Action>
          </div>
          <Table
            heads={[
              "Sana",
              "Kategoriya / oluvchi",
              "Hisoblangan",
              "Qoldiq",
              "Amal",
            ]}
            rows={s.expenses
              .filter((e) => e.date.startsWith(month))
              .map((e) => {
                const remaining =
                  expenseTotal(s, e) +
                  total(s.movements.filter((m) => m.expenseId === e.id));
                return {
                  id: e.id,
                  cells: [
                    e.date,
                    <>
                      {e.category}
                      <small>{e.payee}</small>
                    </>,
                    moneyText(expenseTotal(s, e)),
                    moneyText(remaining),
                    <div className="finance-actions">
                      <Action
                        onClick={action(
                          "Xarajat hisobini tuzatish",
                          "expense_adjust",
                          [
                            field(
                              "amount",
                              "O‘zgarish, so‘m (+ yoki −)",
                              "number",
                              "",
                              { min: -1e12 },
                            ),
                            dateField(),
                            note(),
                          ],
                          { expenseId: e.id },
                        )}
                      >
                        Tuzatish
                      </Action>
                      <Action
                        disabled={remaining <= 0 || !aOptions.length}
                        onClick={action(
                          "Xarajatni to‘lash",
                          "expense_pay",
                          [amount(remaining), account(), dateField(), note()],
                          { expenseId: e.id },
                        )}
                      >
                        To‘lash
                      </Action>
                    </div>,
                  ],
                };
              })}
          />
        </div>
      )}
      {actualTab === "salary" && (
        <div className="finance-panel">
          <div className="finance-toolbar">
            <h3>
              {admin ? "O‘qituvchilar maoshi" : "Maoshim"} · {month}
            </h3>
            {admin && (
              <div className="finance-actions">
                <Action
                  onClick={action("Maosh hisoblash", "payroll", [
                    teacherField(),
                    field("month", "Oy", "month", month),
                    note(),
                  ])}
                  disabled={!tOptions.length}
                >
                  Hisoblash
                </Action>
                <Action
                  onClick={action("Avans to‘lash", "advance", [
                    teacherField(),
                    amount(),
                    account(),
                    dateField(),
                    note(),
                  ])}
                  disabled={!tOptions.length || !aOptions.length}
                >
                  Avans
                </Action>
                <Action
                  onClick={action("O‘tilgan darsni tasdiqlash", "lesson", [
                    choice("enrollmentId", "Guruh", eOptions),
                    dateField(),
                    note(),
                  ])}
                >
                  Darsni tasdiqlash
                </Action>
              </div>
            )}
          </div>
          <Table
            heads={[
              "O‘qituvchi",
              "Hisoblangan",
              "Avans hisobdan chiqarildi",
              "To‘langan",
              "Qoldiq / holat",
              ...(admin ? ["Amallar"] : []),
            ]}
            rows={selectedPayrolls.map((p) => {
              const payment = -total(
                s.movements.filter((m) => m.payrollId === p.id),
              );
              return {
                id: p.id,
                cells: [
                  nameTeacher(p.teacherId),
                  <>
                    {moneyText(p.amount)}
                    <small>
                      {p.snapshot.parts
                        .map((r) => moneyText(r.amount))
                        .join(" + ")}
                    </small>
                  </>,
                  moneyText(p.advanceUsed),
                  moneyText(payment),
                  <>
                    {moneyText(
                      Math.max(
                        0,
                        p.amount -
                          (p.advanceUsed || 0) -
                          (p.recoveryUsed || 0) -
                          payment,
                      ),
                    )}
                    <small>
                      {status[p.status]}
                      {p.recoveryUsed
                        ? " · Oldingi tuzatish: " + moneyText(p.recoveryUsed)
                        : ""}
                      {p.amount < 0 ? " · Keyingi maoshdan ushlanadi" : ""}
                    </small>
                  </>,
                  ...(admin
                    ? [
                        <div className="finance-actions">
                          {p.status === "draft" ? (
                            <>
                              <Action
                                onClick={action(
                                  "Maoshni qayta hisoblash",
                                  "payroll_recalculate",
                                  [note()],
                                  { payrollId: p.id },
                                )}
                              >
                                Qayta hisoblash
                              </Action>
                              <Action
                                onClick={action(
                                  "Maoshni tasdiqlash",
                                  "approve",
                                  [note()],
                                  { payrollId: p.id },
                                )}
                              >
                                Tasdiqlash
                              </Action>
                              <Action
                                onClick={action(
                                  "Bonus / ushlanma bilan yakuniy maosh",
                                  "payroll_adjust",
                                  [
                                    field(
                                      "amount",
                                      "Yakuniy hisob, so‘m",
                                      "number",
                                      p.amount,
                                      { min: -1e12 },
                                    ),
                                    note(),
                                  ],
                                  { payrollId: p.id },
                                )}
                              >
                                Tuzatish
                              </Action>
                            </>
                          ) : (
                            <Action
                              disabled={
                                p.amount -
                                  (p.advanceUsed || 0) -
                                  (p.recoveryUsed || 0) -
                                  payment <=
                                  0 || !aOptions.length
                              }
                              onClick={action(
                                "Maoshni to‘lash",
                                "salary",
                                [
                                  amount(
                                    Math.max(
                                      0,
                                      p.amount -
                                        (p.advanceUsed || 0) -
                                        (p.recoveryUsed || 0) -
                                        payment,
                                    ),
                                  ),
                                  account(),
                                  dateField(),
                                  note(),
                                ],
                                { payrollId: p.id },
                              )}
                            >
                              To‘lash
                            </Action>
                          )}
                        </div>,
                      ]
                    : []),
                ],
              };
            })}
          />
          <h3>Maosh shartlari</h3>
          {admin && (
            <Action
              onClick={action("Maosh shartnomasini belgilash", "contract", [
                teacherField(),
                choice("model", "Model", [
                  { value: "percent", label: "Tushumdan foiz" },
                  { value: "fixed", label: "Belgilangan oylik" },
                  { value: "lesson", label: "Darsbay" },
                ]),
                field("rate", "Foiz yoki tarif, so‘m", "number"),
                field("start", "Boshlanish", "date", localDay()),
                field("end", "Tugash", "date", "", { required: false }),
                note(),
              ])}
            >
              Shart qo‘shish
            </Action>
          )}
          <Table
            heads={[
              "O‘qituvchi",
              "Model",
              "Foiz / tarif",
              "Davr",
              ...(admin ? ["Amal"] : []),
            ]}
            rows={s.contracts
              .filter((c) => !teacher || c.teacherId === teacher)
              .map((c) => ({
                id: c.id,
                cells: [
                  nameTeacher(c.teacherId),
                  {
                    percent: "Tushumdan foiz",
                    fixed: "Belgilangan oylik",
                    lesson: "Darsbay",
                  }[c.model],
                  c.model === "percent" ? c.rate + "%" : moneyText(c.rate),
                  c.start + " — " + (c.end || "davom etmoqda"),
                  ...(admin
                    ? [
                        <Action
                          onClick={action(
                            "Shartnomani tugatish",
                            "contract_end",
                            [
                              field("end", "Tugash", "date", localDay()),
                              note(),
                            ],
                            { contractId: c.id },
                          )}
                        >
                          Tugatish
                        </Action>,
                      ]
                    : []),
                ],
              }))}
          />
          <h3>Avans va to‘lovlar tarixi</h3>
          <Table
            heads={["Sana", "O‘qituvchi", "Amal", "Summa"]}
            rows={s.movements
              .filter(
                (m) =>
                  ["advance", "salary"].includes(m.kind) &&
                  (!teacher || m.teacherId === teacher),
              )
              .map((m) => ({
                id: m.id,
                cells: [
                  m.date,
                  nameTeacher(m.teacherId),
                  labels[m.kind],
                  moneyText(-m.amount),
                ],
              }))}
          />
          {admin && (
            <Requests s={s} admin open={open} teacherName={nameTeacher} />
          )}
        </div>
      )}
      {actualTab === "requests" && (
        <div className="finance-panel">
          <Action
            onClick={action("Yangi so‘rov", "request", [
              choice("type", "So‘rov turi", [
                { value: "advance", label: "Avans" },
                { value: "correction", label: "Hisobdagi xato" },
              ]),
              amount(0),
              note(),
            ])}
          >
            So‘rov yuborish
          </Action>
          <Requests s={s} open={open} teacherName={nameTeacher} />
          <p className="finance-muted">
            So‘rovni qabul qilish pul to‘langanini anglatmaydi. To‘lov alohida
            qayd etiladi.
          </p>
        </div>
      )}
      {actualTab === "calculator" && (
        <div className="finance-panel">
          <p className="finance-notice">
            Taxminiy hisob. Bu kalkulyator haqiqiy tushum, tasdiqlangan maosh
            yoki to‘lov yozuvini yaratmaydi.
          </p>
          <TeacherFinanceView groups={groups} students={students} />
        </div>
      )}
      {actualTab === "reports" && (
        <div className="finance-panel">
          <h3>Markaz hisoboti · {month}</h3>
          <p className="finance-muted">
            Pul harakati haqiqiy sana bo‘yicha; hisoblangan daromad dars oyi
            bo‘yicha. Boshlang‘ich qoldiq va egasi mablag‘i daromad emas.
          </p>
          <Table
            heads={["Ko‘rsatkich", "Summa"]}
            rows={Object.entries({
              "Pul tushumi": totals.income,
              "Pul chiqimi": totals.outgoing,
              "Hisoblangan kurs daromadi": totals.accrued,
              "Hisoblangan xarajat": totals.expenses,
              "Tasdiqlangan maosh": totals.payroll,
              "Kassa farqi": totals.cashDifference,
              "Operatsion natija": totals.result,
              "Jami qarzdorlik": totals.debt,
              "Jami oldindan to‘lov": s.payments.reduce(
                (n, p) => n + credit(s, p),
                0,
              ),
            }).map(([k, v]) => ({ cells: [k, moneyText(v)] }))}
          />
          <Action
            onClick={() =>
              exportCsv("moliya-" + month, [
                ["Ko‘rsatkich", "Summa"],
                ...Object.entries(totals),
              ])
            }
          >
            CSV eksport
          </Action>
          <h3>Guruhlar kesimi</h3>
          <Table
            heads={["Guruh", "Hisoblangan", "To‘langan", "Qarz"]}
            rows={[...new Set(selectedInvoices.map((i) => i.groupId))].map(
              (groupId) => {
                const rows = selectedInvoices.filter(
                  (i) => i.groupId === groupId,
                );
                return {
                  id: groupId,
                  cells: [
                    rows[0].snapshot.groupName,
                    moneyText(rows.reduce((n, i) => n + invoiceTotal(s, i), 0)),
                    moneyText(rows.reduce((n, i) => n + paid(s, i.id), 0)),
                    moneyText(
                      rows.reduce(
                        (n, i) =>
                          n + Math.max(0, invoiceTotal(s, i) - paid(s, i.id)),
                        0,
                      ),
                    ),
                  ],
                };
              },
            )}
          />
          <h3>Muddati o‘tgan qarz</h3>
          <Table
            heads={["O‘quvchi", "Oy / muddat", "Qoldiq"]}
            rows={s.invoices
              .filter(
                (i) =>
                  (!teacher || i.teacherId === teacher) &&
                  i.dueDate < localDay() &&
                  invoiceTotal(s, i) > paid(s, i.id),
              )
              .map((i) => ({
                id: i.id,
                cells: [
                  i.snapshot.studentName,
                  i.month + " / " + i.dueDate,
                  moneyText(invoiceTotal(s, i) - paid(s, i.id)),
                ],
              }))}
          />
          <h3>Audit</h3>
          <Table
            heads={["Vaqt", "Amal", "Muallif", "Sabab"]}
            rows={s.audit
              .slice()
              .reverse()
              .map((a) => ({
                id: a.id,
                cells: [
                  new Date(a.createdAt).toLocaleString("uz-UZ", {
                    timeZone: "Asia/Tashkent",
                  }),
                  actions[a.action] || a.action,
                  a.actorName || a.actorId,
                  <details>
                    <summary>{a.note || "Tafsilot"}</summary>
                    {(a.changes || []).map((change, index) => (
                      <p key={index}>
                        {change.after.studentName ||
                          change.after.name ||
                          change.after.snapshot?.studentName ||
                          actions[a.action] ||
                          "Yozuv"}
                        {change.after.amount !== undefined
                          ? " · " +
                            (change.before?.amount !== undefined
                              ? moneyText(change.before.amount) + " → "
                              : "") +
                            moneyText(change.after.amount)
                          : ""}
                        {change.after.status
                          ? " · " +
                            (status[change.after.status] || change.after.status)
                          : ""}
                        {change.after.date ? " · " + change.after.date : ""}
                      </p>
                    ))}
                  </details>,
                ],
              }))}
          />
        </div>
      )}
      {actualTab === "settings" && (
        <div className="finance-panel">
          <div className="finance-toolbar">
            <h3>Moliyaviy sozlamalar</h3>
            <div className="finance-actions">
              <Action
                onClick={action("O‘qituvchi qo‘shish", "teacher", [
                  field("name", "Ism-familiya"),
                ])}
              >
                O‘qituvchi
              </Action>
              <Action
                onClick={enroll}
                disabled={!sourceStudents.length || !sourceGroups.length}
              >
                Yozilish
              </Action>
              <Action
                onClick={action(
                  "Tarif belgilash",
                  "tariff",
                  [
                    choice("scope", "Tarif darajasi", [
                      { value: "center", label: "Markaz" },
                      { value: "group", label: "Guruh" },
                      { value: "student", label: "O‘quvchi" },
                    ]),
                    choice(
                      "enrollmentId",
                      "O‘quvchi (o‘quvchi tarifi uchun)",
                      eOptions,
                      "",
                      false,
                    ),
                    choice(
                      "groupId",
                      "Guruh (guruh tarifi uchun)",
                      sourceGroups.map((g) => ({
                        value: g.key,
                        label: g.name,
                      })),
                      "",
                      false,
                    ),
                    amount(),
                    field("start", "Amal qilish sanasi", "date", month + "-01"),
                    field("end", "Tugash", "date", "", { required: false }),
                    note(),
                  ],
                  {},
                  (p) => ({
                    ...p,
                    enrollmentId: p.scope === "student" ? p.enrollmentId : null,
                    groupId: p.scope === "group" ? p.groupId : null,
                  }),
                )}
              >
                Tarif
              </Action>
            </div>
          </div>
          <Action
            onClick={action("Boshlang‘ich qarzni kiritish", "opening_debt", [
              choice("enrollmentId", "O‘quvchi", eOptions),
              amount(),
              dateField(),
              note(),
            ])}
            disabled={!eOptions.length}
          >
            Boshlang‘ich qarz
          </Action>
          <Table
            heads={["Tarif", "Amal qilish sanasi", "Kimga"]}
            rows={s.tariffs.map((t) => ({
              id: t.id,
              cells: [
                moneyText(t.amount),
                t.start + (t.end ? " — " + t.end : ""),
                t.enrollmentId
                  ? s.enrollments.find((e) => e.id === t.enrollmentId)
                      ?.studentName
                  : sourceGroups.find((g) => g.key === t.groupId)?.name ||
                    t.groupId ||
                    "Markaz standarti",
              ],
            }))}
          />
          <h3>Oy yopilishi</h3>
          <p>
            Holat:{" "}
            {s.periods.find((p) => p.month === month)?.closed
              ? "Yopilgan"
              : "Ochiq"}
            . Yopishdan oldin hisoblar solishtirilishi, to‘lovlar taqsimlanishi
            va maoshlar tasdiqlanishi kerak.
          </p>
          <div className="finance-actions">
            <Action
              onClick={action("Oyni yopish", "close", [
                field("month", "Oy", "month", month),
                note(),
              ])}
            >
              Oyni yopish
            </Action>
            <Action
              onClick={action("Oyni qayta ochish", "reopen", [
                field("month", "Oy", "month", month),
                note(),
              ])}
            >
              Qayta ochish
            </Action>
          </div>
          <p className="finance-muted">
            Yozilishni o‘quvchi va guruhga bog‘lang, so‘ng tarif va oylik
            hisobni belgilang. Tarif o‘zgarishi oldingi hisoblarni
            o‘zgartirmaydi.
          </p>
        </div>
      )}
      {dialog && (
        <FinanceDialog
          {...dialog}
          error={formError || error}
          busy={busy}
          blocked={loading || !!error}
          onSubmit={submit}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
function Requests({ s, admin = false, open, teacherName }) {
  return (
    <>
      <h3>So‘rovlar</h3>
      <Table
        heads={[
          "O‘qituvchi",
          "So‘rov",
          "Summa",
          "Holat / javob",
          ...(admin ? ["Amal"] : []),
        ]}
        rows={s.requests.map((r) => ({
          id: r.id,
          cells: [
            teacherName(r.teacherId),
            <>
              {r.type === "advance" ? "Avans" : "Hisobdagi xato"}
              <small>{r.note}</small>
            </>,
            moneyText(r.amount),
            <>
              {status[r.status]}
              <small>{r.response}</small>
            </>,
            ...(admin
              ? [
                  <Action
                    disabled={r.status !== "pending"}
                    onClick={() =>
                      open(
                        "So‘rovni ko‘rib chiqish",
                        "request_resolve",
                        [
                          choice("status", "Qaror", [
                            { value: "accepted", label: "Qabul qilish" },
                            { value: "rejected", label: "Rad etish" },
                          ]),
                          note(),
                        ],
                        { requestId: r.id },
                      )
                    }
                  >
                    Ko‘rib chiqish
                  </Action>,
                ]
              : []),
          ],
        }))}
      />
    </>
  );
}
