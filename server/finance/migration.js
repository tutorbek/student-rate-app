import { createHash } from "node:crypto";
import { emptyState, money, date, monthKey, FinanceError } from "./domain.js";
export function legacyUuid(key) {
  const h = createHash("sha256").update(key).digest("hex");
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-5" +
    h.slice(13, 16) +
    "-a" +
    h.slice(17, 20) +
    "-" +
    h.slice(20, 32)
  );
}
const fee = (value) =>
  value === undefined || value === null || String(value).trim() === ""
    ? null
    : money(value, true);
export function migrateLegacy(
  rows,
  { cutover, defaultFee, allowUnpriced = false },
  existing = emptyState(),
) {
  date(cutover);
  if (!cutover.endsWith("-01"))
    throw new FinanceError("Ko‘chirish sanasi oyning birinchi kuni bo‘lsin.");
  if (
    existing.enrollments.some(
      (e) => e.migrationCutover && e.migrationCutover !== cutover,
    )
  )
    throw new FinanceError("Oldingi ko‘chirish sanasi bilan mos emas.");
  const state = structuredClone(existing),
    missing = [],
    counts = { teachers: 0, enrollments: 0, archivedPayments: 0 };
  const add = (table, row) => {
    if (!state[table].some((r) => r.id === row.id)) {
      state[table].push({
        ...row,
        createdAt: new Date().toISOString(),
        createdBy: "migration",
      });
      return true;
    }
    return false;
  };
  for (const { teacher_id: legacyId, data } of rows) {
    if (["admin", "main"].includes(legacyId) || !(data.groups || []).length)
      continue;
    const teacherId = legacyUuid("teacher:" + legacyId);
    if (
      add("teachers", {
        id: teacherId,
        name: data.teacherProfile?.fullName || legacyId,
        legacyId,
      })
    )
      counts.teachers++;
    for (const student of data.students || []) {
      if (student.deleted) continue;
      const group = (data.groups || []).find(
        (g) => String(g.id) === String(student.groupId) && !g.deleted,
      );
      if (!group) continue;
      const studentKey = legacyId + ":" + student.id,
        enrollmentId = legacyUuid("enrollment:" + studentKey + ":" + cutover),
        days = group.schedule?.days || [];
      const amount =
        fee(student.monthlyFee) ?? fee(group.monthlyFee) ?? fee(defaultFee);
      if (amount === null || !days.length) {
        missing.push({
          teacherId: legacyId,
          studentId: student.id,
          reason: amount === null ? "missing_tariff" : "missing_schedule",
        });
        if (!days.length || !allowUnpriced) continue;
      }
      const joined = String(
          student.joinedGroupAt || student.createdAt || cutover,
        ).slice(0, 10),
        start = joined > cutover ? date(joined) : cutover;
      if (
        add("enrollments", {
          id: enrollmentId,
          studentId: studentKey,
          studentName: student.name,
          groupId: legacyId + ":" + group.id,
          groupName: group.name,
          teacherId,
          start,
          end: null,
          days,
          freezes: [],
          migrationCutover: cutover,
          legacyStudentId: String(student.id),
          legacyGroupId: String(group.id),
        })
      )
        counts.enrollments++;
      if (amount !== null)
        add("tariffs", {
          id: legacyUuid("tariff:" + enrollmentId),
          amount,
          start: cutover,
          end: null,
          enrollmentId,
          groupId: null,
          note: "Ko‘chirishda tasdiqlangan boshlang‘ich tarif",
        });
    }
    for (const payment of data.payments || []) {
      const legacyKey = legacyId + ":" + payment.id;
      if (
        !payment.id ||
        !Number.isSafeInteger(Number(payment.amount)) ||
        Number(payment.amount) <= 0
      ) {
        missing.push({
          teacherId: legacyId,
          paymentId: payment.id,
          reason: "invalid_payment",
        });
        continue;
      }
      const day = date(payment.date || String(payment.createdAt).slice(0, 10));
      const month = monthKey(payment.month || day.slice(0, 7));
      if (
        add("payments", {
          ...payment,
          id: legacyUuid("payment:" + legacyKey),
          legacyKey,
          legacyCreatedAt: payment.createdAt || null,
          studentId: legacyId + ":" + payment.studentId,
          studentName: payment.studentName || "",
          amount: Number(payment.amount),
          date: day,
          month,
          archived: true,
          deleted: !!payment.deleted,
          note: payment.note || "",
        })
      )
        counts.archivedPayments++;
    }
  }
  return { state, missing, counts };
}
