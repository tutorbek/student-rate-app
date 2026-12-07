import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../../server/finance/domain.js";
import { makeCycle } from "../../server/finance/billing.js";
import {
  smsCandidates,
  smsParts,
  normalizeSmsText,
  uzPhone,
  smsDay,
  deliveryStatus,
} from "../../server/finance/sms-domain.js";
const allDays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const now = new Date("2026-12-31T20:30:00Z");
const person = {
  key: "ali",
  teacherId: "teacher",
  studentName: "Ali O‘g‘li",
  groupName: "Robototexnika",
  days: allDays,
  parentPhone: "+998 (90) 123-45-67",
  phone: "991234567",
};
function state(start, paid = false) {
  const s = emptyState(),
    plan = {
      id: "plan",
      key: person.key,
      teacherId: person.teacherId,
      start,
      days: allDays,
    };
  s.billingplans.push(plan);
  s.billingcycles.push({ ...makeCycle(plan, start, now.toISOString()), paid });
  return s;
}
test("phone normalization and parent-first fallback accept only Uzbekistan numbers", () => {
  assert.equal(uzPhone("+998 (90) 123-45-67"), "998901234567");
  assert.equal(uzPhone("901234567"), "998901234567");
  assert.equal(uzPhone("+79991234567"), null);
  assert.equal(uzPhone("+371123456"), null);
  assert.equal(uzPhone("1234"), null);
  const s = state("2027-01-02");
  assert.equal(smsCandidates(s, [person], now)[0].recipient, "parent");
  assert.equal(
    smsCandidates(s, [{ ...person, parentPhone: "bad" }], now)[0].recipient,
    "student",
  );
  assert.match(
    smsCandidates(s, [{ ...person, parentPhone: "", phone: "" }], now)[0]
      .reason,
    /telefon/,
  );
});
test("Tashkent date, three-day horizon, January boundary and missing future cycles", () => {
  assert.equal(smsDay(now), "2027-01-01");
  const first = smsCandidates(state("2027-01-04"), [person], now)[0];
  assert.equal(first.category, "upcoming");
  assert.equal(smsCandidates(state("2027-01-05"), [person], now).length, 0);
  assert.equal(
    smsCandidates(state("2027-01-01"), [person], now)[0].category,
    "today",
  );
  const s = state("2026-12-23", true),
    before = structuredClone(s);
  assert.equal(smsCandidates(s, [person], now)[0].dueDate, "2027-01-04");
  assert.deepEqual(s, before);
});
test("oldest unpaid period wins, paid and unconfigured students are excluded", () => {
  const s = state("2026-12-01");
  const rows = smsCandidates(s, [person], now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].dueDate, "2026-12-01");
  assert.equal(rows[0].category, "overdue");
  assert.equal(
    smsCandidates(state("2027-01-01", true), [person], now).length,
    0,
  );
  assert.equal(smsCandidates(emptyState(), [person], now).length, 0);
  assert.equal(smsCandidates(s, [{ ...person, days: [] }], now).length, 0);
});
test("Unicode and GSM extension characters count actual billable SMS segments", () => {
  assert.equal(normalizeSmsText("O‘g‘il\n Gʻulom"), "O'g'il G'ulom");
  assert.deepEqual(smsParts("a".repeat(160)), {
    encoding: "gsm7",
    units: 160,
    parts: 1,
  });
  assert.equal(smsParts("a".repeat(161)).parts, 2);
  assert.equal(smsParts("a".repeat(159) + "^").parts, 2);
  assert.equal(smsParts("Я".repeat(70)).parts, 1);
  assert.equal(smsParts("Я".repeat(71)).parts, 2);
  assert.equal(smsParts("😀".repeat(36)).units, 72);
  const message = smsCandidates(state("2027-01-02"), [person], now)[0];
  assert.equal(message.text.includes("O‘"), false);
  assert.equal(message.encoding, "gsm7");
});
test("provider acceptance is distinct from delivery and unknown statuses remain unknown", () => {
  assert.equal(deliveryStatus("ACCEPTED"), "accepted");
  assert.equal(deliveryStatus("PARTDELIVERED"), "accepted");
  assert.equal(deliveryStatus("DELIVERED"), "delivered");
  assert.equal(deliveryStatus("EXPIRED"), "failed");
  assert.equal(deliveryStatus("mystery"), "unknown");
});
