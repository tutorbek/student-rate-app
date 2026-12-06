import { exportBackup, restoreBackup } from "../../server/finance/backup.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { readSnapshot, runCommand } from "../../server/finance/repository.js";
import { createFinanceRouter } from "../../server/finance/router.js";
import {
  createEducationRouter,
  studentProjection,
  signGroup,
  verifyGroup,
} from "../../server/finance/education.js";
import {
  database,
  admin,
  teacher,
  outsider,
  secret,
} from "./database-fixture.mjs";
test("real SQL schema, membership, persisted commands, retries and stale revisions", async () => {
  const { db, pool } = await database();
  try {
    assert.equal(
      (
        await db.query(
          "SELECT has_table_privilege('anon','public.appdata','SELECT') AS allowed",
        )
      ).rows[0].allowed,
      false,
    );
    assert.equal(
      (
        await db.query(
          "SELECT has_schema_privilege('authenticated','finance','USAGE') AS allowed",
        )
      ).rows[0].allowed,
      false,
    );
    const snapshot = await readSnapshot(pool, admin);
    assert.equal(snapshot.revision, 0);
    assert.equal(snapshot.state.invoices.length, 1);
    const key = randomUUID(),
      command = {
        key,
        revision: 0,
        type: "account",
        payload: { name: "Bank", type: "bank" },
      };
    const first = await runCommand(pool, admin, command);
    assert.equal(first.revision, 1);
    assert.deepEqual(await runCommand(pool, admin, command), first);
    await assert.rejects(
      () =>
        runCommand(pool, admin, {
          ...command,
          payload: { name: "Different", type: "bank" },
        }),
      /kaliti/,
    );
    await assert.rejects(
      () => runCommand(pool, admin, { ...command, key: randomUUID() }),
      /yangilangan/,
    );
    await assert.rejects(
      () =>
        runCommand(pool, teacher, {
          ...command,
          key: randomUUID(),
          revision: 1,
        }),
      /administrator/,
    );
    await assert.rejects(() => readSnapshot(pool, outsider), /huquqi/);
    const after = await readSnapshot(pool, admin);
    assert.equal(after.state.accounts.length, 2);
    assert.equal(after.revision, 1);
  } finally {
    await db.close();
  }
});
test("SQL transaction rolls back on a failed allocation, including ledger, audit and idempotency rows", async () => {
  const { db, pool, f } = await database();
  try {
    const cmd = {
      key: randomUUID(),
      revision: 0,
      type: "payment",
      payload: {
        enrollmentId: f.enrollment.id,
        accountId: f.account.id,
        amount: 100,
        method: "cash",
        date: "2026-09-20",
        allocations: [{ invoiceId: f.invoice.id, amount: 200 }],
      },
    };
    await assert.rejects(() => runCommand(pool, admin, cmd), /katta/);
    const after = await readSnapshot(pool, admin);
    assert.equal(after.state.payments.length, 0);
    assert.equal(after.state.movements.length, 0);
    assert.equal(after.revision, 0);
    assert.equal(
      (await db.query("SELECT * FROM finance.commands")).rows.length,
      0,
    );
  } finally {
    await db.close();
  }
});
test("HTTP authorization and education projection keep financial and other group data private", async () => {
  const { db, pool, f } = await database();
  let server;
  try {
    const app = express();
    app.use(express.json());
    const auth = {
      getUser: async (token) => ({
        data: {
          user: [admin, teacher, outsider].includes(token)
            ? { id: token }
            : null,
        },
        error: null,
      }),
    };
    app.use("/finance", createFinanceRouter({ pool, auth }));
    app.use("/education", createEducationRouter({ pool, auth, secret }));
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    const request = (url, user, body) =>
      fetch(base + url, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(user ? { Authorization: "Bearer " + user } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    assert.equal((await request("/finance/state")).status, 401);
    assert.equal((await request("/finance/state", outsider)).status, 403);
    const visible = await (await request("/finance/state", teacher)).json();
    assert.equal(visible.state.accounts.length, 0);
    assert.equal(visible.state.audit.length, 0);
    assert.equal(visible.state.invoices.length, 1);
    assert.equal(
      (await request("/finance/reports/2026-09", teacher)).status,
      403,
    );
    const session = await (await request("/finance/session", teacher)).json();
    assert.equal(session.legacyTeacherId, "teacher1");
    const data = {
      groups: [
        { id: "g1", password: "secret", name: "Group" },
        { id: "g2", name: "Other" },
      ],
      students: [
        {
          id: "s1",
          name: "S",
          groupId: "g1",
          monthlyFee: 999999,
          phone: "private",
        },
        { id: "s2", name: "Other", groupId: "g2" },
      ],
      payments: [{ amount: 99999999 }],
      teacherProfile: { fullName: "Ustoz", password: "private" },
      transactions: [],
      attendance: [],
    };
    await db.query("INSERT INTO public.appdata VALUES($1,$2::jsonb)", [
      "teacher1",
      JSON.stringify(data),
    ]);
    await db.query("INSERT INTO public.group_passwords VALUES($1,$2,$3)", [
      "group",
      "teacher1",
      "g1",
    ]);
    const login = await (
      await request("/education/student-login", null, { password: "group" })
    ).json();
    assert.ok(login.token);
    assert.equal(login.teacherData.payments, undefined);
    assert.equal(login.teacherData.students.length, 1);
    assert.equal(login.teacherData.students[0].phone, undefined);
    assert.equal(login.teacherData.groups[0].password, undefined);
    assert.equal(login.teacherData.teacherProfile.password, undefined);
    assert.equal(
      (await request("/education/data?ids=teacher2", teacher)).status,
      403,
    );
    const projection = await (
      await request("/education/student-data", null, { token: login.token })
    ).json();
    assert.equal(projection.students.length, 1);
    // Legacy import cannot modify or erase the old payment archive, nor the private finance schema.
    assert.equal(
      (
        await request("/education/save", admin, {
          teacherId: "teacher1",
          data: { groups: data.groups, students: data.students, payments: [] },
        })
      ).status,
      200,
    );
    const saved = (
      await db.query("SELECT data FROM public.appdata WHERE teacher_id=$1", [
        "teacher1",
      ])
    ).rows[0].data;
    assert.equal(saved.payments.length, 1);
    assert.equal(
      (await readSnapshot(pool, admin)).state.invoices[0].id,
      f.invoice.id,
    );
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
});
test("student tokens reject tampering and projection does not leak money", () => {
  const token = signGroup({ teacherId: "t", groupId: "g" }, secret);
  assert.equal(verifyGroup(token, secret).groupId, "g");
  assert.throws(() => verifyGroup(token + "x", secret));
  assert.throws(() => verifyGroup(token, ""));
  assert.throws(() => studentProjection({ groups: [] }, "g"));
});

test("SQL payroll approval remains stable after JSONB serialization and backup restores all financial rows", async () => {
  const first = await database(),
    second = await database({ empty: true });
  try {
    let revision = 0;
    const run = async (type, payload) => {
      const r = await runCommand(first.pool, admin, {
        key: randomUUID(),
        revision,
        type,
        payload,
      });
      revision = r.revision;
      return r.result;
    };
    await run("contract", {
      teacherId: first.f.teacher.id,
      model: "fixed",
      rate: 1000000,
      start: "2026-09-01",
      note: "Shart",
    });
    const salary = await run("payroll", {
      teacherId: first.f.teacher.id,
      month: "2026-09",
      note: "Hisob",
    });
    const approved = await run("approve", { payrollId: salary.id });
    assert.equal(approved.status, "approved");
    const backup = await exportBackup(first.pool);
    await restoreBackup(second.pool, JSON.parse(JSON.stringify(backup)));
    const original = await readSnapshot(first.pool, admin),
      restored = await readSnapshot(second.pool, admin);
    assert.deepEqual(restored, original);
    await assert.rejects(() => restoreBackup(second.pool, backup), /bo‘sh/);
    assert.equal(
      (await second.db.query("SELECT key FROM finance.commands")).rows.length,
      3,
    );
  } finally {
    await first.db.close();
    await second.db.close();
  }
});

test("dedicated backend role can commit commands but cannot rewrite audit or memberships", async () => {
  const { db, pool } = await database();
  try {
    const fs = await import("node:fs/promises");
    const filename = (
      await fs.readdir(new URL("../../supabase/migrations/", import.meta.url))
    ).find((n) => n.endsWith("_finance_backend_access.sql"));
    await db.exec(
      await fs.readFile(
        new URL("../../supabase/migrations/" + filename, import.meta.url),
        "utf8",
      ),
    );
    await db.exec("SET ROLE epchil_finance_backend");
    const result = await runCommand(pool, admin, {
      key: randomUUID(),
      revision: 0,
      type: "account",
      payload: { name: "Role test", type: "bank" },
    });
    assert.equal(result.revision, 1);
    await assert.rejects(
      () => db.query("UPDATE finance.audit SET data=data WHERE true"),
      /permission denied/,
    );
    await assert.rejects(
      () => db.query("UPDATE finance.members SET role='admin' WHERE true"),
      /permission denied/,
    );
    await db.exec("RESET ROLE");
  } finally {
    await db.close();
  }
});
