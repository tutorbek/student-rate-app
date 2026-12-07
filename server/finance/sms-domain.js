import { createHash } from "node:crypto";
import { extendCycles, scheduledDates } from "./billing.js";

export const smsDay = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export const normalizeSmsText = (value) =>
  String(value || "")
    .replace(/[‘’ʻʼ`]/g, "'")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export function uzPhone(value) {
  const raw = String(value || "").trim();
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") && !digits.startsWith("998")) return null;
  if (digits.length === 9) digits = "998" + digits;
  return /^998\d{9}$/.test(digits) ? digits : null;
}
const gsm = new Set(
  Array.from(
    "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
  ),
);
const extended = new Set(Array.from("^{}\\[~]|€\f"));
export function smsParts(text) {
  const chars = Array.from(text);
  const unicode = chars.some((char) => !gsm.has(char) && !extended.has(char));
  const units = unicode
    ? text.length
    : chars.reduce((n, char) => n + (extended.has(char) ? 2 : 1), 0);
  const single = unicode ? 70 : 160,
    multi = unicode ? 67 : 153;
  return {
    encoding: unicode ? "unicode" : "gsm7",
    units,
    parts: Math.max(1, units <= single ? 1 : Math.ceil(units / multi)),
  };
}
export const fingerprint = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function reminderText(person, category, dueDate) {
  const name = normalizeSmsText(person.studentName),
    group = normalizeSmsText(person.groupName);
  const date = dueDate.split("-").reverse().join(".");
  if (category === "today")
    return `Epchil: ${name}, ${group} uchun bugun to'lov kuni. Iltimos, to'lovni amalga oshiring.`;
  if (category === "overdue")
    return `Epchil: ${name}, ${group} uchun ${date} dagi to'lov hali qayd etilmagan. Iltimos, administrator bilan bog'laning.`;
  return `Epchil: ${name}, ${group} uchun to'lov sanasi ${date}. Iltimos, o'z vaqtida to'lang.`;
}
export function smsCandidates(input, catalog, now = new Date()) {
  const today = smsDay(now),
    horizon = new Date(today + "T00:00:00Z");
  horizon.setUTCDate(horizon.getUTCDate() + 3);
  const until = horizon.toISOString().slice(0, 10);
  const state = structuredClone(input);
  extendCycles(state, catalog, today, now.toISOString());
  return catalog
    .flatMap((person) => {
      const plan = state.billingplans.find((p) => p.key === person.key);
      if (!plan || !person.days.length) return [];
      const cycles = state.billingcycles
        .filter((c) => c.planId === plan.id)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const unpaid = cycles.filter((c) => !c.paid);
      const last = cycles.at(-1);
      const dueDate =
        unpaid[0]?.dueDate ||
        (last
          ? scheduledDates(last.nextDueDate, person.days, 1)[0]
          : plan.start);
      if (!dueDate || dueDate > until) return [];
      const category =
        dueDate < today ? "overdue" : dueDate === today ? "today" : "upcoming";
      const parent = uzPhone(person.parentPhone),
        child = uzPhone(person.phone);
      const phone = parent || child;
      const text = reminderText(person, category, dueDate);
      const row = {
        studentKey: person.key,
        teacherId: person.teacherId,
        studentName: person.studentName,
        groupName: person.groupName,
        dueDate,
        category,
        phone,
        recipient: parent ? "parent" : child ? "student" : null,
        text,
        ...smsParts(text),
        reason: phone
          ? null
          : "Ota-ona va o‘quvchining to‘g‘ri telefon raqami yo‘q.",
      };
      return [
        {
          ...row,
          fingerprint: fingerprint({
            studentKey: person.key,
            dueDate,
            category,
            phone,
            text,
          }),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.studentName.localeCompare(b.studentName),
    );
}
export function deliveryStatus(raw) {
  const status = String(raw || "").toUpperCase();
  if (["DELIVERED", "DELIVRD"].includes(status)) return "delivered";
  if (
    [
      "REJECTED",
      "REJECTD",
      "UNDELIV",
      "UNDELIVERABLE",
      "EXPIRED",
      "DELETED",
      "FAILED",
    ].includes(status)
  )
    return "failed";
  if (
    [
      "WAITING",
      "NEW",
      "STORED",
      "ACCEPTED",
      "PARTDELIVERED",
      "ENROUTE",
    ].includes(status)
  )
    return "accepted";
  return "unknown";
}
