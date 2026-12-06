import { createHash } from "node:crypto";
import { collections, emptyState, execute, FinanceError } from "./domain.js";

export async function readState(client) {
  const state = emptyState();
  for (const table of collections)
    state[table] = (
      await client.query(
        `SELECT data FROM finance.${table} ORDER BY ${table === "audit" ? "COALESCE((data->>'sequence')::bigint,0)," : ""} created_at, id`,
      )
    ).rows.map((r) => r.data);
  return state;
}
export async function membership(client, userId) {
  const { rows } = await client.query(
    "SELECT user_id,role,teacher_id FROM finance.members WHERE user_id=$1 AND active=true",
    [userId],
  );
  if (!rows[0])
    throw new FinanceError("Markazga kirish huquqi berilmagan.", 403);
  return {
    userId: rows[0].user_id,
    role: rows[0].role,
    teacherId: rows[0].teacher_id,
  };
}
export async function readSnapshot(pool, userId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const actor = await membership(client, userId);
    const revision = Number(
      (await client.query("SELECT revision FROM finance.meta WHERE id=1"))
        .rows[0].revision,
    );
    const state = await readState(client);
    await client.query("COMMIT");
    return { actor, revision, state };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function persistState(client, before, after) {
  for (const table of collections) {
    const old = new Map(before[table].map((r) => [r.id, JSON.stringify(r)]));
    for (const row of after[table]) {
      if (old.get(row.id) === JSON.stringify(row)) continue;
      if (table === "audit" && old.has(row.id))
        throw new FinanceError("Audit o‘zgartirilmaydi.", 409);
      await client.query(
        `INSERT INTO finance.${table}(id,data,created_at) VALUES ($1,$2::jsonb,$3)${old.has(row.id) ? " ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data" : ""}`,
        [row.id, JSON.stringify(row), row.createdAt],
      );
    }
  }
}
export async function runCommand(pool, userId, body, verifiedName = null) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      body.key || "",
    )
  )
    throw new FinanceError("So‘rov kaliti noto‘g‘ri.");
  if (!Number.isSafeInteger(body.revision))
    throw new FinanceError("Versiya kiritilishi kerak.");
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ type: body.type, payload: body.payload }))
    .digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // One centre: a row lock serializes commands, including idempotency checks.
    const current = Number(
      (
        await client.query(
          "SELECT revision FROM finance.meta WHERE id=1 FOR UPDATE",
        )
      ).rows[0].revision,
    );
    const actor = await membership(client, userId);
    if (verifiedName) actor.name = verifiedName;
    const duplicate = (
      await client.query(
        "SELECT actor_id, fingerprint, response FROM finance.commands WHERE key=$1",
        [body.key],
      )
    ).rows[0];
    if (duplicate) {
      if (
        duplicate.actor_id !== userId ||
        duplicate.fingerprint !== fingerprint
      )
        throw new FinanceError(
          "So‘rov kaliti boshqa amal uchun ishlatilgan.",
          409,
        );
      await client.query("COMMIT");
      return duplicate.response;
    }
    if (body.revision !== current)
      throw new FinanceError(
        "Ma’lumot yangilangan. Ro‘yxatni yangilang va qayta tekshiring.",
        409,
      );
    const before = await readState(client),
      { state, result } = execute(before, actor, body);
    await persistState(client, before, state);
    const response = { revision: current + 1, result };
    await client.query(
      "UPDATE finance.meta SET revision=revision+1 WHERE id=1",
    );
    await client.query(
      "INSERT INTO finance.commands(key,actor_id,fingerprint,response) VALUES($1,$2,$3,$4::jsonb)",
      [body.key, userId, fingerprint, JSON.stringify(response)],
    );
    await client.query("COMMIT");
    return response;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
