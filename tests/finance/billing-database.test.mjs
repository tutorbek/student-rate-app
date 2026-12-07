import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import express from "express";
import { database, admin, teacher, secret } from "./database-fixture.mjs";
import {
  readBillingSnapshot,
  readSnapshot,
  runCommand,
} from "../../server/finance/repository.js";
import {
  createEducationRouter,
  signGroup,
} from "../../server/finance/education.js";

async function roster(db) {
  const data = {
    groups: [
      { id: "g1", name: "A", schedule: { days: ["mon", "wed", "fri"] } },
      { id: "g2", name: "B", schedule: { days: ["tue", "thu", "sat"] } },
    ],
    students: [
      { id: "s1", name: "Ali", groupId: "g1", pin: "1234" },
      { id: "s2", name: "Vali", groupId: "g1", pin: "5678" },
      { id: "s3", name: "Other", groupId: "g2", pin: "9876" },
    ],
  };
  await db.query("INSERT INTO public.appdata VALUES($1,$2::jsonb)", [
    "teacher1",
    JSON.stringify(data),
  ]);
  return data;
}
test("SQL stores setup, periods, idempotent paid marks and undo with the real backend role", async () => {
  const { db, pool } = await database();
  try {
    // Exercise the same migration order used by an existing installation.
    await db.exec("DROP TABLE finance.billingplans,finance.billingcycles");
    await db.exec(
      await fs.readFile(
        new URL(
          "../../supabase/migrations/20261206164731_finance_backend_access.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      await fs.readFile(
        new URL(
          "../../supabase/migrations/20261206175010_simple_billing.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await roster(db);
    await db.exec("SET ROLE epchil_finance_backend");
    let snap = await readBillingSnapshot(pool, teacher);
    assert.equal(snap.state.rows.length, 3);
    assert.equal(snap.state.rows[0].configured, false);
    const person = snap.state.rows.find((r) => r.studentId === "s1");
    const cmd = {
      key: randomUUID(),
      revision: snap.revision,
      type: "billing_setup",
      payload: {
        studentKey: person.key,
        mode: "next",
        start: "2026-11-13",
        person: { teacherId: "forged" },
      },
    };
    const setup = await runCommand(pool, teacher, cmd);
    assert.deepEqual(await runCommand(pool, teacher, cmd), setup);
    snap = await readBillingSnapshot(pool, teacher);
    const cycles = snap.state.rows.filter((r) => r.studentId === "s1");
    assert.ok(cycles.length >= 1);
    const selected = cycles[0];
    const pay = {
      key: randomUUID(),
      revision: snap.revision,
      type: "billing_mark",
      payload: { cycleId: selected.id, paid: true },
    };
    const result = await runCommand(pool, teacher, pay);
    assert.deepEqual(await runCommand(pool, teacher, pay), result);
    let after = await readBillingSnapshot(pool, admin);
    assert.equal(after.state.rows.find((r) => r.id === selected.id).paid, true);
    const before = await readSnapshot(pool, admin);
    assert.equal(before.state.payments.length, 0);
    assert.equal(before.state.invoices.length, 1);
    assert.equal(before.state.audit.at(-1).action, "billing_mark");
    await runCommand(pool, teacher, {
      key: randomUUID(),
      revision: after.revision,
      type: "billing_mark",
      payload: { cycleId: selected.id, paid: false },
    });
    after = await readBillingSnapshot(pool, teacher);
    assert.equal(
      after.state.rows.find((r) => r.id === selected.id).paid,
      false,
    );
    await assert.rejects(
      () =>
        runCommand(pool, teacher, {
          ...cmd,
          key: randomUUID(),
          revision: after.revision,
          payload: { ...cmd.payload, studentKey: "not-owned" },
        }),
      /ruxsat/,
    );
    await db.exec("RESET ROLE");
    for (const table of ["billingplans", "billingcycles"]) {
      assert.equal(
        (
          await db.query(
            `SELECT has_table_privilege('anon','finance.${table}','SELECT') AS ok`,
          )
        ).rows[0].ok,
        false,
      );
      assert.equal(
        (
          await db.query(
            `SELECT relrowsecurity FROM pg_class WHERE oid='finance.${table}'::regclass`,
          )
        ).rows[0].relrowsecurity,
        true,
      );
    }
  } finally {
    await db.close();
  }
});
test("student billing requires a verified personal session and never returns peers or PINs", async () => {
  const { db, pool } = await database();
  const data = await roster(db);
  const app = express();
  app.use(express.json());
  app.use("/api/education", createEducationRouter({ pool, auth: {}, secret }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.on("listening", r));
  const post = async (path, body) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/education${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  try {
    const snap = await readBillingSnapshot(pool, teacher);
    await runCommand(pool, teacher, {
      key: randomUUID(),
      revision: snap.revision,
      type: "billing_setup",
      payload: {
        studentKey: snap.state.rows.find((r) => r.studentId === "s1").key,
        mode: "next",
        start: "2026-11-13",
      },
    });
    const token = signGroup({ teacherId: "teacher1", groupId: "g1" }, secret);
    const projection = await (await post("/student-data", { token })).json();
    assert.equal(projection.students[0].pin, undefined);
    assert.equal(projection.students[0].hasPin, true);
    assert.equal((await post("/student-billing", { token })).status, 403);
    assert.equal(
      (
        await post("/student-billing-session", {
          token,
          studentId: "s1",
          pin: "0000",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await post("/student-billing-session", {
          token,
          studentId: "s3",
          pin: "9876",
        })
      ).status,
      403,
    );
    const session = await (
      await post("/student-billing-session", {
        token,
        studentId: "s1",
        pin: "1234",
      })
    ).json();
    assert.ok(session.token);
    const result = await (
      await post("/student-billing", { token: session.token, studentId: "s2" })
    ).json();
    assert.ok(result.rows.length > 0);
    assert.equal(
      result.rows.every((r) => r.configured),
      true,
    );
    assert.deepEqual(
      Object.keys(result.rows[0]).sort(),
      ["configured", "dueDate", "id", "nextDueDate", "paid"].sort(),
    );
    const peer = await (
      await post("/student-billing-session", {
        token,
        studentId: "s2",
        pin: "5678",
      })
    ).json();
    assert.deepEqual(
      (
        await (await post("/student-billing", { token: peer.token })).json()
      ).rows.map((r) => r.configured),
      [false],
    );
    for (let n = 0; n < 5; n++)
      await post("/student-billing-session", {
        token,
        studentId: "s2",
        pin: "0000",
      });
    assert.equal(
      (
        await post("/student-billing-session", {
          token,
          studentId: "s2",
          pin: "5678",
        })
      ).status,
      429,
    );
    data.students[0].pin = "4321";
    await db.query(
      "UPDATE public.appdata SET data=$1::jsonb WHERE teacher_id=$2",
      [JSON.stringify(data), "teacher1"],
    );
    assert.equal(
      (await post("/student-billing", { token: session.token })).status,
      403,
    );
  } finally {
    await new Promise((r) => server.close(r));
    await db.close();
  }
});

test("version 1 backups restore without inventing new payment plans", async () => {
  const { exportBackup, restoreBackup } =
    await import("../../server/finance/backup.js");
  const source = await database();
  const target = await database({ empty: true });
  try {
    const backup = await exportBackup(source.pool);
    backup.schemaVersion = 1;
    delete backup.state.billingplans;
    delete backup.state.billingcycles;
    await restoreBackup(target.pool, backup);
    const restored = await readSnapshot(target.pool, admin);
    assert.equal(restored.state.invoices.length, 1);
    assert.deepEqual(restored.state.billingplans, []);
    assert.deepEqual(restored.state.billingcycles, []);
  } finally {
    await source.db.close();
    await target.db.close();
  }
});
