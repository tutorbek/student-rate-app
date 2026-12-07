import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { fixture } from "./fixtures.mjs";
import { emptyState } from "../../server/finance/domain.js";
import { persistState } from "../../server/finance/repository.js";
export const admin = randomUUID(),
  teacher = randomUUID(),
  outsider = randomUUID();
export const secret = "test-student-session-secret-32-characters";
export async function database({ empty = false } = {}) {
  const db = new PGlite();
  await db.exec(
    `CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text); CREATE TABLE public.appdata(teacher_id text PRIMARY KEY,data jsonb NOT NULL); CREATE TABLE public.group_passwords(password text PRIMARY KEY,teacher_id text,group_id text); CREATE TABLE public.snapshots(id serial,teacher_id text,data jsonb,timestamp timestamptz DEFAULT now()); GRANT SELECT ON public.appdata TO PUBLIC;`,
  );
  for (const id of [admin, teacher, outsider])
    await db.query("INSERT INTO auth.users(id) VALUES($1)", [id]);
  const path = (
    await fs.readdir(new URL("../../supabase/migrations/", import.meta.url))
  ).find((n) => n.endsWith("_finance_ledger.sql"));
  await db.exec(
    await fs.readFile(
      new URL("../../supabase/migrations/" + path, import.meta.url),
      "utf8",
    ),
  );
  for (const file of (
    await fs.readdir(new URL("../../supabase/migrations/", import.meta.url))
  ).filter(
    (n) => n.endsWith("_simple_billing.sql") || n.endsWith("_payment_sms.sql"),
  )) {
    await db.exec(
      await fs.readFile(
        new URL("../../supabase/migrations/" + file, import.meta.url),
        "utf8",
      ),
    );
  }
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
  if (!empty) await persistState(pool, emptyState(), f.state);
  if (!empty)
    await db.query(
      "INSERT INTO finance.members(user_id,role,teacher_id) VALUES($1,'admin',NULL),($2,'teacher',$3)",
      [admin, teacher, f.teacher.id],
    );
  return { db, pool, f };
}
