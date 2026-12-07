import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execute, emptyState } from "../../server/finance/domain.js";
import {
  scheduledDates,
  extendCycles,
  billingRows,
} from "../../server/finance/billing.js";

const actor = { role: "teacher", teacherId: "teacher-1", userId: "user-1" };
const person = {
  key: "person",
  teacherId: actor.teacherId,
  studentName: "Ali",
  groupName: "A",
  days: ["mon", "wed", "fri"],
};
function setup(start = "2026-11-13", mode = "trial") {
  return execute(emptyState(), actor, {
    type: "billing_setup",
    payload: { person, start, mode },
  }).state;
}
test("trial on 13th, second scheduled lesson on 15th, exactly 12 paid lessons and renewal at lesson 14", () => {
  const sunday = { ...person, days: ["sun", "tue", "thu"] };
  const state = execute(emptyState(), actor, {
    type: "billing_setup",
    payload: { person: sunday, start: "2026-12-13", mode: "trial" },
  }).state;
  const cycle = state.billingcycles[0];
  assert.equal(cycle.dueDate, "2026-12-15");
  assert.equal(cycle.lessonDates.length, 12);
  assert.equal(cycle.nextDueDate, "2027-01-12");
  assert.equal(cycle.lessonDates.includes("2026-12-13"), false);
  assert.equal(
    scheduledDates("2026-12-13", sunday.days, 14)[13],
    cycle.nextDueDate,
  );
});
test("calendar boundaries and missed attendance do not shift cycles; unpaid periods remain", () => {
  const state = setup("2026-11-13", "next");
  const original = structuredClone(state.billingcycles[0]);
  state.attendance = [{ absent: true }];
  extendCycles(state, [person], "2027-01-20");
  assert.deepEqual(state.billingcycles[0], original);
  assert.ok(state.billingcycles.length >= 3);
  assert.equal(
    state.billingcycles.every((c) => !c.paid),
    true,
  );
  const rows = billingRows(state, [person]);
  assert.equal(rows.length, state.billingcycles.length);
  const count = rows.length;
  extendCycles(state, [person], "2027-01-20");
  assert.equal(state.billingcycles.length, count);
});
test("late payment changes only the selected period and undo leaves an audit trail", () => {
  let state = setup();
  extendCycles(state, [person], "2027-01-20");
  const id = state.billingcycles[0].id;
  const dates = state.billingcycles.map((c) => c.dueDate);
  state = execute(
    state,
    actor,
    { type: "billing_mark", payload: { cycleId: id, paid: true } },
    "2027-01-21T00:00:00Z",
  ).state;
  assert.deepEqual(
    state.billingcycles.map((c) => c.dueDate),
    dates,
  );
  assert.equal(state.billingcycles.filter((c) => c.paid).length, 1);
  assert.equal(state.billingcycles[0].markedBy, actor.userId);
  state = execute(state, actor, {
    type: "billing_mark",
    payload: { cycleId: id, paid: false },
  }).state;
  assert.equal(state.billingcycles[0].paid, false);
  assert.equal(state.audit.at(-1).action, "billing_mark");
  assert.equal(state.audit.at(-1).changes[0].before.paid, true);
});
test("a timetable change applies to the following period while the current snapshot remains intact", () => {
  const state = setup();
  const first = structuredClone(state.billingcycles[0]);
  extendCycles(
    state,
    [{ ...person, days: ["tue", "thu", "sat"] }],
    first.nextDueDate,
  );
  assert.deepEqual(state.billingcycles[0], first);
  assert.equal(
    state.billingcycles[1].lessonDates.every((d) =>
      [2, 4, 6].includes(new Date(d + "T00:00:00Z").getUTCDay()),
    ),
    true,
  );
});
test("missing schedule, invalid dates, duplicates, and foreign-teacher edits are rejected atomically", () => {
  assert.throws(() => scheduledDates("2026-12-13", []), /dars kunlarini/);
  assert.throws(() => setup("2026-11-14", "next"), /dars kuniga/);
  assert.throws(() => setup("2026-02-30", "trial"), /Sana/);
  const state = setup();
  assert.throws(
    () =>
      execute(state, actor, {
        type: "billing_setup",
        payload: { person, start: "2026-11-13", mode: "trial" },
      }),
    /avval/,
  );
  const before = structuredClone(state);
  assert.throws(
    () =>
      execute(
        state,
        { ...actor, teacherId: randomUUID() },
        {
          type: "billing_mark",
          payload: { cycleId: state.billingcycles[0].id, paid: true },
        },
      ),
    /Ruxsat/,
  );
  assert.deepEqual(state, before);
  assert.deepEqual(billingRows(emptyState(), [person])[0].configured, false);
});

test("a removed timetable cannot invent new payment periods", () => {
  const state = setup();
  const original = structuredClone(state.billingcycles);
  extendCycles(state, [{ ...person, days: [] }], "2027-03-01");
  assert.deepEqual(state.billingcycles, original);
});
