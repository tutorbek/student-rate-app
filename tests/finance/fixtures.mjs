import { randomUUID } from "node:crypto";
import { execute, emptyState } from "../../server/finance/domain.js";
export const actor = { role: "admin", userId: randomUUID() };
export function fixture() {
  let state = emptyState();
  const run = (type, payload) => {
    const response = execute(state, actor, { type, payload });
    state = response.state;
    return response.result;
  };
  const teacher = run("teacher", { name: "Ustoz", legacyId: "teacher1" });
  const account = run("account", { name: "Kassa", type: "cash" });
  const enrollment = run("enrollment", {
    studentId: "s1",
    studentName: "O‘quvchi",
    groupId: "g1",
    groupName: "Guruh",
    teacherId: teacher.id,
    start: "2026-09-01",
    days: ["mon", "wed", "fri"],
  });
  run("tariff", { amount: 390000, start: "2026-09-01", note: "Standart" });
  const [invoice] = run("issue", { month: "2026-09" });
  return {
    run,
    get state() {
      return state;
    },
    teacher,
    account,
    enrollment,
    invoice,
  };
}
