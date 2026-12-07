import { randomUUID } from "node:crypto";
import { FinanceError, date, today } from "./domain.js";
import { extractGroupDays } from "../../src/utils/scheduleUtils.js";

const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export function scheduledDates(start, days, count = 13) {
  date(start);
  if (
    !Array.isArray(days) ||
    !days.length ||
    days.some((d) => !names.includes(d))
  )
    throw new FinanceError("Guruhning dars kunlarini belgilang.");
  const result = [],
    day = new Date(start + "T00:00:00Z");
  while (result.length < count) {
    if (days.includes(names[day.getUTCDay()]))
      result.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return result;
}
export function makeCycle(plan, start, clock, id = randomUUID) {
  const dates = scheduledDates(start, plan.days);
  return {
    id: id(),
    planId: plan.id,
    teacherId: plan.teacherId,
    dueDate: dates[0],
    lessonDates: dates.slice(0, 12),
    nextDueDate: dates[12],
    paid: false,
    createdAt: clock,
    createdBy: "schedule",
  };
}
// Persist every started period; nextDueDate also exposes the upcoming payment. Attendance is deliberately absent.
export function extendCycles(
  state,
  catalog,
  asOf = today(),
  clock = new Date().toISOString(),
) {
  for (const plan of state.billingplans) {
    const person = catalog.find((p) => p.key === plan.key);
    if (!person || !person.days.length) continue;
    const cycles = state.billingcycles
      .filter((c) => c.planId === plan.id)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    let last = cycles.at(-1);
    if (!last) {
      last = makeCycle(plan, plan.start, clock);
      state.billingcycles.push(last);
    }
    let count = 0;
    while (last.nextDueDate <= asOf) {
      if (++count > 1000)
        throw new FinanceError("Boshlanish sanasini tekshiring.");
      const days = person.days;
      // Future periods follow the current timetable; already stored periods stay unchanged.
      last = makeCycle({ ...plan, days }, last.nextDueDate, clock);
      state.billingcycles.push(last);
    }
  }
}
export async function billingCatalog(client, state, actor, includeContacts = false) {
  const teachers = state.teachers.filter(
    (t) => actor.role === "admin" || t.id === actor.teacherId,
  );
  if (!teachers.length) return [];
  const ids = teachers.map((t) => t.legacyId).filter(Boolean);
  const rows = (
    await client.query(
      "SELECT teacher_id,data FROM public.appdata WHERE teacher_id = ANY($1::text[])",
      [ids],
    )
  ).rows;
  return rows.flatMap(({ teacher_id, data }) => {
    const teacher = teachers.find((t) => t.legacyId === teacher_id);
    return (data.students || [])
      .filter((s) => !s.deleted)
      .flatMap((student) => {
        const group = (data.groups || []).find(
          (g) => String(g.id) === String(student.groupId) && !g.deleted,
        );
        if (!group) return [];
        return [
          {
            key: JSON.stringify([
              teacher_id,
              String(student.id),
              String(group.id),
            ]),
            teacherId: teacher.id,
            legacyTeacherId: teacher_id,
            studentId: String(student.id),
            groupId: String(group.id),
            studentName: student.name,
            groupName: group.name,
            teacherName: teacher.name,
            days: extractGroupDays(group),
            ...(includeContacts ? {phone: student.phone, parentPhone: student.parentPhone} : {}),
          },
        ];
      });
  });
}
export function billingRows(state, catalog) {
  return catalog
    .flatMap((person) => {
      const plan = state.billingplans.find((p) => p.key === person.key);
      if (!plan) return [{ ...person, id: person.key, configured: false }];
      return state.billingcycles
        .filter((c) => c.planId === plan.id)
        .map((c) => ({
          ...person,
          id: c.id,
          planId: plan.id,
          configured: true,
          dueDate: c.dueDate,
          endDate: c.lessonDates.at(-1),
          nextDueDate: c.nextDueDate,
          paid: c.paid,
          paidAt: c.paidAt || null,
        }));
    })
    .sort(
      (a, b) =>
        (a.dueDate || "9999").localeCompare(b.dueDate || "9999") ||
        a.studentName.localeCompare(b.studentName),
    );
}
export function billingCommand(state, actor, kind, p, add, clock) {
  if (kind === "billing_setup") {
    // Person is resolved from the server-side roster inside the transaction, never trusted from a browser.
    const person = p.person;
    if (
      !person ||
      (actor.role !== "admin" && person.teacherId !== actor.teacherId)
    )
      throw new FinanceError("Ruxsat yo‘q.", 403);
    if (state.billingplans.some((plan) => plan.key === person.key))
      throw new FinanceError("To‘lov sanasi avval belgilangan.", 409);
    const input = date(p.start);
    if (!["trial", "next"].includes(p.mode))
      throw new FinanceError("Boshlanish turini tanlang.");
    const dates = scheduledDates(input, person.days, 2);
    if (p.mode === "next" && dates[0] !== input)
      throw new FinanceError(
        "To‘lov sanasi guruhning dars kuniga to‘g‘ri kelishi kerak.",
      );
    const start = p.mode === "trial" ? dates[1] : input;
    if (p.mode === "trial" && dates[0] !== input)
      throw new FinanceError(
        "Sinov sanasi guruhning dars kuniga to‘g‘ri kelishi kerak.",
      );
    const plan = add("billingplans", {
      ...person,
      start,
      days: person.days,
      trialDate: p.mode === "trial" ? input : null,
    });
    const cycle = makeCycle(plan, start, clock);
    state.billingcycles.push(cycle);
    return cycle;
  }
  const cycle = state.billingcycles.find((c) => c.id === p.cycleId);
  if (!cycle) throw new FinanceError("To‘lov davri topilmadi.", 404);
  if (actor.role !== "admin" && cycle.teacherId !== actor.teacherId)
    throw new FinanceError("Ruxsat yo‘q.", 403);
  if (typeof p.paid !== "boolean")
    throw new FinanceError("To‘lov holatini tanlang.");
  cycle.paid = p.paid;
  cycle.paidAt = p.paid ? clock : null;
  cycle.markedBy = actor.userId;
  cycle.updatedAt = clock;
  return cycle;
}
