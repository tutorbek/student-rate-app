import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import express from "express";
import { randomUUID } from "node:crypto";
import { database, admin, teacher, outsider } from "./database-fixture.mjs";
import {
  readBillingSnapshot,
  runCommand,
} from "../../server/finance/repository.js";
import { createSmsService } from "../../server/finance/sms.js";
import { createFinanceRouter } from "../../server/finance/router.js";
import { SmsProviderError } from "../../server/finance/eskiz.js";
import { exportBackup, restoreBackup } from "../../server/finance/backup.js";
const fixed = new Date("2026-12-06T06:00:00Z");
const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
async function fixture(count = 3) {
  const context = await database(),
    { db, pool } = context;
  const data = {
    groups: [{ id: "g1", name: "Robototexnika", schedule: { days } }],
    students: Array.from({ length: count }, (_, n) => ({
      id: "sms" + n,
      name: "Ali " + n,
      groupId: "g1",
      parentPhone: "99890" + String(1000000 + n),
      phone: "99899" + String(1000000 + n),
    })),
  };
  await db.query("INSERT INTO public.appdata VALUES($1,$2::jsonb)", [
    "teacher1",
    JSON.stringify(data),
  ]);
  const roster = (await readBillingSnapshot(pool, admin)).state.rows;
  for (let n = 0; n < count; n++) {
    const snap = await readBillingSnapshot(pool, admin);
    await runCommand(pool, admin, {
      key: randomUUID(),
      revision: snap.revision,
      type: "billing_setup",
      payload: {
        studentKey: roster.find((r) => r.studentId === "sms" + n).key,
        mode: "next",
        start: n === 0 ? "2026-12-08" : n === 1 ? "2026-12-06" : "2026-11-10",
      },
    });
  }
  let clock = fixed;
  const calls = [];
  const provider = {
    ready: true,
    sender: "4546",
    reason: null,
    send: async (item) => {
      calls.push(item);
      return { status: "accepted", providerId: randomUUID() };
    },
    status: async () => ({ status: "delivered", providerStatus: "DELIVERED" }),
  };
  const service = createSmsService({ pool, provider, now: () => clock });
  const preview = async (category, selections) => {
    const list = await service.list(admin, category);
    return service.preview(admin, {
      key: randomUUID(),
      category,
      selections:
        selections ||
        list.rows
          .filter((r) => !r.reason)
          .map(({ studentKey, fingerprint }) => ({ studentKey, fingerprint })),
    });
  };
  return {
    ...context,
    data,
    provider,
    service,
    calls,
    preview,
    clock: (value) => {
      clock = value;
    },
  };
}
test("private SQL journal, confirmation, idempotency, daily suppression, delivery and backup", async () => {
  const c = await fixture();
  let target;
  try {
    assert.equal((await c.service.list(admin, "upcoming")).rows.length, 1);
    assert.equal((await c.service.list(admin, "today")).rows.length, 1);
    assert.equal((await c.service.list(admin, "overdue")).rows.length, 1);
    const batch = await c.preview("overdue");
    assert.equal(batch.items.length, 1);
    assert.equal(c.calls.length, 0);
    const request = {
      key: batch.id,
      category: "overdue",
      selections: batch.items.map(({ studentKey, fingerprint }) => ({
        studentKey,
        fingerprint,
      })),
    };
    assert.equal((await c.service.preview(admin, request)).id, batch.id);
    await assert.rejects(
      () => c.service.send(admin, batch.id, false),
      /tasdiqlang/,
    );
    const sent = await c.service.send(admin, batch.id, true);
    assert.equal(c.calls.length, 1);
    assert.equal(sent.items[0].status, "accepted");
    assert.equal(sent.items[0].sentBy, admin);
    await c.service.send(admin, batch.id, true);
    assert.equal(c.calls.length, 1);
    assert.match(
      (await c.service.list(admin, "overdue")).rows[0].reason,
      /Bugun/,
    );
    assert.equal(
      (await c.service.refreshStatus(admin, batch.id)).items[0].status,
      "delivered",
    );
    const backup = await exportBackup(c.pool);
    assert.equal(backup.schemaVersion, 3);
    assert.equal(backup.sms.messages.length, 1);
    target = await database({ empty: true });
    await restoreBackup(target.pool, backup);
    const restored = createSmsService({
      pool: target.pool,
      provider: c.provider,
      now: () => fixed,
    });
    assert.equal(
      (await restored.batch(admin, batch.id)).items[0].status,
      "delivered",
    );
    for (const table of ["sms_batches", "sms_messages"]) {
      assert.equal(
        (
          await c.db.query(
            `SELECT has_table_privilege('anon','finance.${table}','SELECT') AS ok`,
          )
        ).rows[0].ok,
        false,
      );
      assert.equal(
        (
          await c.db.query(
            `SELECT relrowsecurity FROM pg_class WHERE oid='finance.${table}'::regclass`,
          )
        ).rows[0].relrowsecurity,
        true,
      );
    }
  } finally {
    if (target) await target.db.close();
    await c.db.close();
  }
});
test("paid, changed recipient and changed text are rechecked before any provider call", async () => {
  const c = await fixture();
  try {
    const paidBatch = await c.preview("today");
    const snap = await readBillingSnapshot(c.pool, admin),
      row = snap.state.rows.find(
        (r) =>
          r.key === paidBatch.items[0].studentKey && r.dueDate === "2026-12-06",
      );
    await runCommand(c.pool, admin, {
      key: randomUUID(),
      revision: snap.revision,
      type: "billing_mark",
      payload: { cycleId: row.id, paid: true },
    });
    assert.equal(
      (await c.service.send(admin, paidBatch.id, true)).items[0].status,
      "skipped",
    );
    const phoneBatch = await c.preview("upcoming");
    c.data.students[0].parentPhone = "998901111111";
    await c.db.query(
      "UPDATE public.appdata SET data=$1::jsonb WHERE teacher_id=$2",
      [JSON.stringify(c.data), "teacher1"],
    );
    const phone = await c.service.send(admin, phoneBatch.id, true);
    assert.equal(phone.items[0].status, "skipped");
    assert.match(phone.items[0].reason, /o‘zgargan/);
    const textBatch = await c.preview("upcoming");
    c.data.students[0].name = "Other name";
    await c.db.query(
      "UPDATE public.appdata SET data=$1::jsonb WHERE teacher_id=$2",
      [JSON.stringify(c.data), "teacher1"],
    );
    assert.equal(
      (await c.service.send(admin, textBatch.id, true)).items[0].status,
      "skipped",
    );
    assert.equal(c.calls.length, 0);
  } finally {
    await c.db.close();
  }
});
test("concurrent confirmed batches never send duplicate reminders; ambiguous sends are not retried", async () => {
  const c = await fixture();
  try {
    const one = await c.preview("today"),
      two = await c.preview("today");
    await Promise.all([
      c.service.send(admin, one.id, true),
      c.service.send(admin, two.id, true),
    ]);
    assert.equal(c.calls.length, 1);
    const unknown = await c.preview("overdue");
    let attempts = 0;
    c.provider.send = async () => {
      attempts++;
      throw new SmsProviderError("timeout", "unknown");
    };
    assert.equal(
      (await c.service.send(admin, unknown.id, true)).items[0].status,
      "unknown",
    );
    await c.service.send(admin, unknown.id, true);
    assert.equal(attempts, 1);
    assert.match(
      (await c.service.list(admin, "overdue")).rows[0].reason,
      /Bugun/,
    );
  } finally {
    await c.db.close();
  }
});
test("small packets persist partial success, resume drafts, and recover abandoned sending as unknown", async () => {
  const c = await fixture(9);
  try {
    const batch = await c.preview("overdue");
    assert.equal(batch.items.length, 7);
    c.provider.send = async (item) => {
      c.calls.push(item);
      if (item.studentName === "Ali 3")
        throw new SmsProviderError("balance", "failed");
      return { status: "accepted", providerId: randomUUID() };
    };
    const first = await c.service.send(admin, batch.id, true);
    assert.equal(first.items.filter((m) => m.status === "draft").length, 2);
    assert.equal(c.calls.length, 5);
    const second = await c.service.send(admin, batch.id, true);
    assert.equal(second.items.filter((m) => m.status === "draft").length, 0);
    assert.equal(c.calls.length, 7);
    assert.equal(second.items.filter((m) => m.status === "failed").length, 1);
    const abandoned = await c.preview("today"),
      item = abandoned.items[0];
    await c.db.query(
      "UPDATE finance.sms_messages SET data=$2::jsonb WHERE id=$1",
      [
        item.id,
        JSON.stringify({
          ...item,
          status: "sending",
          sendDay: "2026-12-06",
          updatedAt: "2026-12-06T05:58:00Z",
          attemptId: randomUUID(),
        }),
      ],
    );
    assert.equal(
      (await c.service.batch(admin, abandoned.id)).items[0].status,
      "unknown",
    );
    await c.service.send(admin, abandoned.id, true);
    assert.equal(c.calls.length, 7);
  } finally {
    await c.db.close();
  }
});
test("teacher and outsider are denied, unconfigured gateway previews but cannot send", async () => {
  const c = await fixture();
  try {
    await assert.rejects(
      () => c.service.list(teacher, "today"),
      (e) => e.status === 403,
    );
    await assert.rejects(
      () => c.service.history(outsider),
      (e) => e.status === 403,
    );
    const batch = await c.preview("today");
    c.provider.ready = false;
    c.provider.reason = "SMS o‘chiq";
    await assert.rejects(
      () => c.service.send(admin, batch.id, true),
      /SMS o‘chiq/,
    );
    assert.equal(c.calls.length, 0);
    const app = express();
    app.use(express.json());
    app.use(
      "/api/finance",
      createFinanceRouter({
        pool: c.pool,
        auth: {
          getUser: async (token) => ({
            data: { user: { id: token } },
            error: null,
          }),
        },
        smsProvider: c.provider,
        smsNow: () => fixed,
      }),
    );
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.on("listening", resolve));
    try {
      const url =
        "http://127.0.0.1:" +
        server.address().port +
        "/api/finance/sms/candidates?category=today";
      assert.equal((await fetch(url)).status, 401);
      assert.equal(
        (await fetch(url, { headers: { Authorization: "Bearer " + teacher } }))
          .status,
        403,
      );
      const response = await fetch(url, {
        headers: { Authorization: "Bearer " + admin },
      });
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal((await response.json()).ready, false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await c.db.close();
  }
});
test("the actual migration grants the dedicated backend role SMS journal access", async () => {
  const c = await fixture();
  try {
    await c.db.exec("DROP TABLE finance.sms_messages,finance.sms_batches");
    await c.db.exec(
      await fs.readFile(
        new URL(
          "../../supabase/migrations/20261206164731_finance_backend_access.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await c.db.exec(
      await fs.readFile(
        new URL(
          "../../supabase/migrations/20261206183824_payment_sms.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await c.db.exec("SET ROLE epchil_finance_backend");
    const batch = await c.preview("today");
    assert.equal(
      (await c.service.send(admin, batch.id, true)).items[0].status,
      "accepted",
    );
    assert.equal(
      (await c.service.refreshStatus(admin, batch.id)).items[0].status,
      "delivered",
    );
    await c.db.exec("RESET ROLE");
  } finally {
    await c.db.close();
  }
});
