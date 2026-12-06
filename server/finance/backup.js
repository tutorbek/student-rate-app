import { collections, emptyState, FinanceError } from "./domain.js";
import { readState, persistState } from "./repository.js";
export async function exportBackup(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const state = await readState(client),
      members = (await client.query("SELECT * FROM finance.members")).rows,
      commands = (await client.query("SELECT * FROM finance.commands")).rows,
      meta = (await client.query("SELECT * FROM finance.meta")).rows[0];
    await client.query("COMMIT");
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      meta,
      state,
      members,
      commands,
    };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function restoreBackup(pool, backup) {
  if (
    backup.schemaVersion !== 1 ||
    !Number.isSafeInteger(Number(backup.meta?.revision)) ||
    !collections.every((k) => Array.isArray(backup.state?.[k])) ||
    !Array.isArray(backup.members) ||
    !Array.isArray(backup.commands)
  )
    throw new FinanceError("Zaxira formati noto‘g‘ri.");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT revision FROM finance.meta WHERE id=1 FOR UPDATE",
    );
    const current = await readState(client);
    if (
      collections.some((k) => current[k].length) ||
      (await client.query("SELECT user_id FROM finance.members")).rows.length ||
      (await client.query("SELECT key FROM finance.commands")).rows.length
    )
      throw new FinanceError(
        "Tiklash uchun moliya bazasi bo‘sh bo‘lishi kerak.",
        409,
      );
    await persistState(client, emptyState(), backup.state);
    for (const r of backup.members)
      await client.query(
        "INSERT INTO finance.members(user_id,role,teacher_id,active) VALUES($1,$2,$3,$4)",
        [r.user_id, r.role, r.teacher_id, r.active],
      );
    for (const r of backup.commands)
      await client.query(
        "INSERT INTO finance.commands(key,actor_id,fingerprint,response,created_at) VALUES($1,$2,$3,$4::jsonb,$5)",
        [
          r.key,
          r.actor_id,
          r.fingerprint,
          JSON.stringify(r.response),
          r.created_at,
        ],
      );
    await client.query("UPDATE finance.meta SET revision=$1 WHERE id=1", [
      backup.meta.revision,
    ]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
