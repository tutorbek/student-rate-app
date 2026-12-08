const nameOrder = new Intl.Collator("uz", { numeric: true, sensitivity: "base" });
const tashkentDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tashkent",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export const billingGroupKey = (row) => JSON.stringify([row.teacherId, row.groupId]);

export const dateText = (value) => value ? value.split("-").reverse().join(".") : "—";

export function markedDateText(row) {
  const timestamp = row.paid && row.paidAt ? Date.parse(row.paidAt) : NaN;
  return Number.isFinite(timestamp) ? tashkentDate.format(timestamp).replaceAll("/", ".") : "—";
}

export function billingStatus(row) {
  if (!row.configured) return "Sana belgilanmagan";
  return row.paid ? "Berdi" : "Bermadi";
}

export function compareBillingGroups(a, b) {
  return nameOrder.compare(a.groupName, b.groupName) ||
    nameOrder.compare(a.teacherName, b.teacherName) ||
    a.key.localeCompare(b.key);
}

export function buildBillingReport(rows) {
  const groups = new Map();
  const students = new Set();

  for (const row of rows) {
    const key = billingGroupKey(row);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        groupName: row.groupName,
        teacherName: row.teacherName,
        hasSchedule: row.days.length > 0,
        students: new Set(),
        rows: [],
      });
    }
    const group = groups.get(key);
    group.students.add(row.studentId);
    group.rows.push(row);
    students.add(JSON.stringify([row.teacherId, row.studentId]));
  }

  return {
    studentCount: students.size,
    groups: [...groups.values()].sort(compareBillingGroups).map(({ students, rows, ...group }) => ({
      ...group,
      studentCount: students.size,
      rows: rows.sort((a, b) =>
        nameOrder.compare(a.studentName, b.studentName) ||
        a.studentId.localeCompare(b.studentId) ||
        (a.dueDate || "").localeCompare(b.dueDate || "") ||
        a.id.localeCompare(b.id)),
    })),
  };
}
