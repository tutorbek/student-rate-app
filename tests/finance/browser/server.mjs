import express from "express";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs/promises";
import { createFinanceRouter } from "../../../server/finance/router.js";
import { createEducationRouter } from "../../../server/finance/education.js";
import { emptyState } from "../../../server/finance/domain.js";
import {
  runCommand,
  readBillingSnapshot,
} from "../../../server/finance/repository.js";
import { persistState } from "../../../server/finance/repository.js";
import { fixture } from "../fixtures.mjs";
const admin = "11111111-1111-4111-a111-111111111111",
  teacher = "22222222-2222-4222-a222-222222222222";
const db = new PGlite();
await db.exec(
  `CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);CREATE TABLE public.appdata(teacher_id text PRIMARY KEY,data jsonb);CREATE TABLE public.group_passwords(password text PRIMARY KEY,teacher_id text,group_id text);CREATE TABLE public.snapshots(id serial,teacher_id text,data jsonb,timestamp timestamptz DEFAULT now());`,
);
for (const id of [admin, teacher])
  await db.query("INSERT INTO auth.users(id) VALUES($1)", [id]);
const migration = (
  await fs.readdir(new URL("../../../supabase/migrations/", import.meta.url))
).find((n) => n.endsWith("_finance_ledger.sql"));
await db.exec(
  await fs.readFile(
    new URL("../../../supabase/migrations/" + migration, import.meta.url),
    "utf8",
  ),
);
for (const file of (
  await fs.readdir(new URL("../../../supabase/migrations/", import.meta.url))
).filter(
  (n) => n.endsWith("_simple_billing.sql") || n.endsWith("_payment_sms.sql"),
)) {
  await db.exec(
    await fs.readFile(
      new URL("../../../supabase/migrations/" + file, import.meta.url),
      "utf8",
    ),
  );
}
// PGlite has one connection: serialize complete transactions for browser test traffic.
let queue = Promise.resolve();
const pool = {
  query: (...args) => db.query(...args),
  connect: async () => {
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const previous = queue;
    queue = queue.then(() => gate);
    await previous;
    return { query: (...args) => db.query(...args), release };
  },
};
const f = fixture();
await persistState(pool, emptyState(), f.state);
await db.query(
  "INSERT INTO finance.members(user_id,role,teacher_id) VALUES($1,'admin',NULL),($2,'teacher',$3)",
  [admin, teacher, f.teacher.id],
);
const data = {
  groups: [
    {
      id: "g1",
      name: "Guruh",
      password: "group",
      schedule: {
        days: ["mon", "wed", "fri"],
        startTime: "15:00",
        endTime: "16:00",
      },
      createdAt: "2026-09-01",
    },
  ],
  students: [
    {
      id: "sms-disabled-desktop",
      name: "SMS disabled desktop",
      groupId: "g1",
      parentPhone: "998903333333",
      createdAt: "2026-09-01",
    },
    {
      id: "sms-disabled-mobile",
      name: "SMS disabled mobile",
      groupId: "g1",
      parentPhone: "998904444444",
      createdAt: "2026-09-01",
    },
    {
      id: "sms-desktop",
      name: "SMS desktop",
      groupId: "g1",
      parentPhone: "998901111111",
      createdAt: "2026-09-01",
    },
    {
      id: "sms-mobile",
      name: "SMS mobile",
      groupId: "g1",
      parentPhone: "998902222222",
      createdAt: "2026-09-01",
    },
    {
      id: "s2",
      name: "Ikkinchi",
      groupId: "g1",
      pin: "5678",
      createdAt: "2026-09-01",
    },
    {
      id: "s1",
      groupId: "g1",
      name: "O‘quvchi",
      pin: "1234",
      createdAt: "2026-09-01",
      joinedGroupAt: "2026-09-01",
    },
  ],
  transactions: [],
  attendance: [],
  teacherProfile: { fullName: "Ustoz" },
  quickTags: [],
};
await db.query(
  "INSERT INTO public.appdata VALUES($1,$2::jsonb),($3,$4::jsonb)",
  ["teacher1", JSON.stringify(data), "admin", '{"leads":[]}'],
);
await db.query(
  "INSERT INTO public.group_passwords VALUES('group','teacher1','g1')",
);
// Only this isolated PGlite browser server has an in-memory SMS provider.
const smsProvider = {
  ready: true,
  sender: "4546",
  reason: null,
  send: async (message) => ({
    status: "accepted",
    providerId: "test-" + message.id,
  }),
  status: async () => ({ status: "delivered", providerStatus: "DELIVERED" }),
};
for (const studentId of [
  "sms-desktop",
  "sms-mobile",
  "sms-disabled-desktop",
  "sms-disabled-mobile",
]) {
  const snap = await readBillingSnapshot(pool, admin);
  await runCommand(pool, admin, {
    key: crypto.randomUUID(),
    revision: snap.revision,
    type: "billing_setup",
    payload: {
      studentKey: snap.state.rows.find((r) => r.studentId === studentId).key,
      mode: "next",
      start: "2026-11-13",
    },
  });
}
const auth = {
  getUser: async (token) => {
    let user;
    try {
      const claims = JSON.parse(
        Buffer.from(token.split(".")[1], "base64url").toString(),
      );
      if ([admin, teacher].includes(claims.sub)) user = { id: claims.sub };
    } catch {}
    return { data: { user }, error: null };
  },
};
const app = express();
app.use(express.json());
app.use("/api/finance", createFinanceRouter({ pool, auth, smsProvider }));
app.use(
  "/api/education",
  createEducationRouter({
    pool,
    auth,
    secret: "browser-test-student-session-secret-32-chars",
  }),
);
app.get("/health", (_, res) => res.send("ok"));
const server = app.listen(
  Number(process.env.FINANCE_TEST_API_PORT) || 5301,
  "127.0.0.1",
);
process.on("SIGTERM", () =>
  server.close(() => db.close().then(() => process.exit())),
);
