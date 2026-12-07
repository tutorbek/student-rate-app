import { Router } from "express";
import { randomUUID } from "node:crypto";
import { FinanceError } from "./domain.js";
import { membership, readState } from "./repository.js";
import { billingCatalog } from "./billing.js";
import { fingerprint, smsCandidates, smsDay } from "./sms-domain.js";
import { createEskizProvider, SmsProviderError } from "./eskiz.js";

const uuid = (value) =>
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(
    value || "",
  );
const attempted = new Set([
  "sending",
  "accepted",
  "delivered",
  "failed",
  "unknown",
]);
const event = (row, status, now, by, note) => ({
  ...row,
  status,
  updatedAt: now,
  events: [...(row.events || []), { status, at: now, by, note }].slice(-30),
});
export function createSmsService({
  pool,
  provider = createEskizProvider(),
  now = () => new Date(),
}) {
  const tx = async (userId, fn) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT revision FROM finance.meta WHERE id=1 FOR UPDATE",
      );
      const actor = await membership(client, userId);
      if (actor.role !== "admin")
        throw new FinanceError("SMS yuborish faqat administrator uchun.", 403);
      const result = await fn(client, actor);
      await client.query("COMMIT");
      return result;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  };
  const saveMessage = (client, row) =>
    client.query("UPDATE finance.sms_messages SET data=$2::jsonb WHERE id=$1", [
      row.id,
      JSON.stringify(row),
    ]);
  const allMessages = async (client) =>
    (
      await client.query(
        "SELECT data FROM finance.sms_messages ORDER BY created_at,id",
      )
    ).rows.map((r) => r.data);
  const expire = async (client) => {
    const stale = (
      await client.query(
        "SELECT data FROM finance.sms_messages WHERE data->>'status'='sending'",
      )
    ).rows.map((r) => r.data);
    for (const row of stale)
      if (now().getTime() - Date.parse(row.updatedAt) > 60000) {
        await saveMessage(
          client,
          event(
            {
              ...row,
              reason: "So‘rov tugamagan. Natija noma’lum; qayta yuborilmaydi.",
            },
            "unknown",
            now().toISOString(),
            "system",
          ),
        );
      }
  };
  const candidates = async (client, actor) => {
    const state = await readState(client),
      catalog = await billingCatalog(client, state, actor, true);
    const messages = await allMessages(client),
      day = smsDay(now());
    return smsCandidates(state, catalog, now()).map((row) => {
      const previous = messages.find(
        (m) =>
          m.studentKey === row.studentKey &&
          m.phone === row.phone &&
          m.sendDay === day &&
          attempted.has(m.status),
      );
      return {
        ...row,
        reason:
          row.reason ||
          (previous
            ? "Bugun bu o‘quvchi uchun SMS yuborishga urinish qayd etilgan."
            : null),
      };
    });
  };
  const getBatch = async (client, id) => {
    if (!uuid(id)) throw new FinanceError("SMS ro‘yxati noto‘g‘ri.");
    const batch = (
      await client.query("SELECT data FROM finance.sms_batches WHERE id=$1", [
        id,
      ])
    ).rows[0]?.data;
    if (!batch) throw new FinanceError("SMS ro‘yxati topilmadi.", 404);
    const items = (
      await client.query(
        "SELECT data FROM finance.sms_messages WHERE batch_id=$1 ORDER BY created_at,id",
        [id],
      )
    ).rows.map((r) => r.data);
    return {
      ...batch,
      items,
      ready: provider.ready,
      setupReason: provider.reason,
    };
  };
  return {
    async list(userId, category) {
      if (!["upcoming", "today", "overdue"].includes(category))
        throw new FinanceError("SMS ro‘yxatini tanlang.");
      return tx(userId, async (client, actor) => {
        await expire(client);
        return {
          ready: provider.ready,
          reason: provider.reason,
          sender: provider.sender,
          rows: (await candidates(client, actor)).filter(
            (r) => r.category === category,
          ),
        };
      });
    },
    async preview(userId, body) {
      if (
        !body ||
        !uuid(body.key) ||
        !Array.isArray(body.selections) ||
        !body.selections.length ||
        body.selections.length > 100 ||
        !body.selections.every(
          (selection) =>
            selection &&
            typeof selection.studentKey === "string" &&
            /^[a-f0-9]{64}$/.test(selection.fingerprint || ""),
        ) ||
        !["upcoming", "today", "overdue"].includes(body.category)
      )
        throw new FinanceError("1–100 ta o‘quvchini tanlang.");
      if (
        new Set(body.selections.map((s) => s.studentKey)).size !==
        body.selections.length
      )
        throw new FinanceError("O‘quvchi takrorlangan.");
      const hash = fingerprint({
        category: body.category,
        selections: body.selections,
      });
      return tx(userId, async (client, actor) => {
        await expire(client);
        const old = (
          await client.query(
            "SELECT data FROM finance.sms_batches WHERE id=$1",
            [body.key],
          )
        ).rows[0]?.data;
        if (old) {
          if (old.createdBy !== userId || old.fingerprint !== hash)
            throw new FinanceError(
              "So‘rov kaliti boshqa ro‘yxatga tegishli.",
              409,
            );
          return getBatch(client, old.id);
        }
        const rows = await candidates(client, actor),
          createdAt = now().toISOString();
        const selected = body.selections.map((selection) => {
          const row = rows.find(
            (r) =>
              r.studentKey === selection.studentKey &&
              r.category === body.category,
          );
          if (!row || row.fingerprint !== selection.fingerprint || row.reason)
            throw new FinanceError(
              "Sana, to‘lov holati yoki telefon o‘zgargan. Ro‘yxatni yangilang.",
              409,
            );
          return row;
        });
        const batch = {
          id: body.key,
          category: body.category,
          fingerprint: hash,
          createdAt,
          createdBy: userId,
          sender: provider.sender,
          confirmedAt: null,
        };
        await client.query(
          "INSERT INTO finance.sms_batches(id,data,created_at) VALUES($1,$2::jsonb,$3)",
          [batch.id, JSON.stringify(batch), createdAt],
        );
        for (const row of selected) {
          const item = {
            ...row,
            id: randomUUID(),
            batchId: batch.id,
            createdAt,
            createdBy: userId,
            status: "draft",
            events: [{ status: "draft", at: createdAt, by: userId }],
          };
          await client.query(
            "INSERT INTO finance.sms_messages(id,batch_id,data,created_at) VALUES($1,$2,$3::jsonb,$4)",
            [item.id, batch.id, JSON.stringify(item), createdAt],
          );
        }
        return getBatch(client, batch.id);
      });
    },
    async batch(userId, id) {
      return tx(userId, async (client) => {
        await expire(client);
        return getBatch(client, id);
      });
    },
    async history(userId) {
      return tx(userId, async (client) => {
        await expire(client);
        const batches = (
          await client.query(
            "SELECT data FROM finance.sms_batches ORDER BY created_at DESC,id DESC LIMIT 20",
          )
        ).rows.map((r) => r.data);
        const result = [];
        for (const batch of batches)
          result.push(await getBatch(client, batch.id));
        return { batches: result };
      });
    },
    async send(userId, id, confirmed) {
      const claims = await tx(userId, async (client, actor) => {
        if (confirmed !== true)
          throw new FinanceError("SMS matni va raqamlarni tasdiqlang.");
        if (!provider.ready)
          throw new FinanceError(
            provider.reason || "SMS yuborish sozlanmagan.",
            409,
          );
        await expire(client);
        const batch = await getBatch(client, id);
        if (batch.sender !== provider.sender)
          throw new FinanceError(
            "Yuboruvchi o‘zgargan. Yangi ro‘yxat tayyorlang.",
            409,
          );
        const timestamp = now().toISOString(),
          day = smsDay(now());
        if (!batch.confirmedAt) {
          const {
            items: _items,
            ready: _ready,
            setupReason: _reason,
            ...saved
          } = batch;
          await client.query(
            "UPDATE finance.sms_batches SET data=$2::jsonb WHERE id=$1",
            [
              id,
              JSON.stringify({
                ...saved,
                confirmedAt: timestamp,
                confirmedBy: userId,
              }),
            ],
          );
        }
        const fresh = await candidates(client, actor),
          messages = await allMessages(client),
          out = [];
        for (const item of batch.items
          .filter((m) => m.status === "draft")
          .slice(0, 5)) {
          const current = fresh.find(
            (r) =>
              r.studentKey === item.studentKey && r.category === batch.category,
          );
          const duplicate = messages.some(
            (m) =>
              m.studentKey === item.studentKey &&
              m.phone === item.phone &&
              m.sendDay === day &&
              attempted.has(m.status),
          );
          const reason = duplicate
            ? "Bugun yuborishga urinish qayd etilgan."
            : !current
              ? "To‘lov berilgan yoki eslatma sanasi o‘zgargan."
              : current.reason ||
                (current.fingerprint !== item.fingerprint
                  ? "Telefon yoki SMS matni o‘zgargan. Yangi ro‘yxat tayyorlang."
                  : null);
          if (reason) {
            await saveMessage(
              client,
              event({ ...item, reason }, "skipped", timestamp, userId, reason),
            );
            continue;
          }
          const claimed = event(
            { ...item, sendDay: day, attemptId: randomUUID(), sentBy: userId },
            "sending",
            timestamp,
            userId,
          );
          await saveMessage(client, claimed);
          out.push(claimed);
          messages.push(claimed);
        }
        return out;
      });
      // Every provider call is awaited. No cron or detached work sends reminders.
      const results = await Promise.allSettled(
        claims.map(async (item) => {
          try {
            return { item, result: await provider.send(item) };
          } catch (e) {
            return {
              item,
              result: {
                status: e instanceof SmsProviderError ? e.outcome : "unknown",
                reason:
                  e instanceof SmsProviderError
                    ? e.message
                    : "Natija noma’lum. Qayta yubormang; natijani tekshiring.",
              },
            };
          }
        }),
      );
      // Saving each result uses the same lock as claiming; concurrent retries cannot send it again.
      await tx(userId, async (client) => {
        for (const entry of results) {
          if (entry.status !== "fulfilled") continue;
          const { item, result } = entry.value;
          const stored = (
            await client.query(
              "SELECT data FROM finance.sms_messages WHERE id=$1",
              [item.id],
            )
          ).rows[0]?.data;
          if (
            stored?.attemptId !== item.attemptId ||
            !["sending", "unknown"].includes(stored.status)
          )
            continue;
          await saveMessage(
            client,
            event(
              { ...stored, ...result },
              result.status,
              now().toISOString(),
              userId,
              result.reason,
            ),
          );
        }
      });
      return this.batch(userId, id);
    },
    async refreshStatus(userId, id) {
      const batch = await this.batch(userId, id);
      const work = batch.items
        .filter(
          (m) => m.providerId && ["accepted", "unknown"].includes(m.status),
        )
        .sort((a, b) =>
          (a.statusCheckedAt || "").localeCompare(b.statusCheckedAt || ""),
        )
        .slice(0, 5);
      const results = await Promise.allSettled(
        work.map(async (item) => ({
          item,
          result: await provider.status(item.providerId),
        })),
      );
      await tx(userId, async (client) => {
        for (let n = 0; n < results.length; n++) {
          const entry = results[n],
            item = work[n];
          const current = (
            await client.query(
              "SELECT data FROM finance.sms_messages WHERE id=$1",
              [item.id],
            )
          ).rows[0]?.data;
          if (!current || !["accepted", "unknown"].includes(current.status))
            continue;
          if (entry.status === "fulfilled") {
            const result = entry.value.result;
            await saveMessage(
              client,
              event(
                {
                  ...current,
                  ...result,
                  statusCheckedAt: now().toISOString(),
                  statusError: null,
                },
                result.status,
                now().toISOString(),
                userId,
              ),
            );
          } else
            await saveMessage(client, {
              ...current,
              statusCheckedAt: now().toISOString(),
              statusError: "Eskizdan holatni olib bo‘lmadi. Qayta tekshiring.",
            });
        }
      });
      return this.batch(userId, id);
    },
  };
}
export function createSmsRouter(options) {
  const router = Router(),
    service = createSmsService(options);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const wrap = (fn) => async (req, res, next) => {
    try {
      res.json(await fn(req));
    } catch (e) {
      next(e);
    }
  };
  router.get(
    "/candidates",
    wrap((req) => service.list(req.financeUser, req.query.category)),
  );
  router.post(
    "/preview",
    wrap((req) => service.preview(req.financeUser, req.body)),
  );
  router.get(
    "/history",
    wrap((req) => service.history(req.financeUser)),
  );
  router.get(
    "/batches/:id",
    wrap((req) => service.batch(req.financeUser, req.params.id)),
  );
  router.post(
    "/batches/:id/send",
    wrap((req) =>
      service.send(req.financeUser, req.params.id, req.body?.confirmed),
    ),
  );
  router.post(
    "/batches/:id/status",
    wrap((req) => service.refreshStatus(req.financeUser, req.params.id)),
  );
  return router;
}
