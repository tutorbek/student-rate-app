import { databaseConfig } from "../server/config.js";
import { exportBackup, restoreBackup } from "../server/finance/backup.js";
import fs from "node:fs/promises";
import pg from "pg";
import { execute } from "../server/finance/domain.js";
import { readState, persistState } from "../server/finance/repository.js";
import { migrateLegacy } from "../server/finance/migration.js";

const [operation, ...args] = process.argv.slice(2);
const flag = (name) => {
  const index = args.indexOf("--" + name);
  return index < 0 ? null : args[index + 1];
};
if (!process.env.DATABASE_URL)
  throw new Error("DATABASE_URL kerak. .env.example ga qarang.");
const client = new pg.Client(databaseConfig());
await client.connect();
try {
  if (operation === "schema") {
    const file = (
      await fs.readdir(new URL("../supabase/migrations/", import.meta.url))
    ).find((n) => n.endsWith("_finance_ledger.sql"));
    await client.query("BEGIN");
    await client.query(
      await fs.readFile(
        new URL("../supabase/migrations/" + file, import.meta.url),
        "utf8",
      ),
    );
    await client.query("COMMIT");
    console.log("Finance schema applied.");
  } else if (['billing-schema', 'sms-schema'].includes(operation)) {
    const file = (await fs.readdir(new URL('../supabase/migrations/', import.meta.url))).find(n => n.endsWith(operation === 'sms-schema' ? '_payment_sms.sql' : '_simple_billing.sql'));
    await client.query('BEGIN');
    await client.query(await fs.readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
    await client.query('COMMIT');
    console.log(operation === 'sms-schema' ? 'Payment SMS schema applied.' : '12-lesson billing schema applied.');
  } else if (operation === "migrate") {
    await client.query("BEGIN");
    await client.query(
      "SELECT revision FROM finance.meta WHERE id=1 FOR UPDATE",
    );
    const before = await readState(client),
      rows = (await client.query("SELECT teacher_id,data FROM public.appdata"))
        .rows;
    const migration = migrateLegacy(
      rows,
      {
        cutover: flag("cutover"),
        defaultFee: flag("default-fee"),
        allowUnpriced: args.includes("--allow-unpriced"),
      },
      before,
    );
    console.log(
      JSON.stringify(
        {
          dryRun: !args.includes("--apply"),
          counts: migration.counts,
          unresolved: migration.missing,
        },
        null,
        2,
      ),
    );
    if (args.includes("--apply")) {
      if (
        migration.missing.some(
          (r) =>
            !(
              args.includes("--allow-unpriced") && r.reason === "missing_tariff"
            ),
        )
      )
        throw new Error("Resolve missing tariffs/schedules before applying.");
      await persistState(client, before, migration.state);
      await client.query(
        "UPDATE finance.meta SET revision=revision+1 WHERE id=1",
      );
      await client.query("COMMIT");
    } else await client.query("ROLLBACK");
  } else if (operation === "member") {
    const user = flag("user"),
      role = flag("role"),
      teacher = flag("teacher");
    if (
      !user ||
      !["admin", "teacher"].includes(role) ||
      (role === "teacher" && !teacher)
    )
      throw new Error(
        "member --user AUTH_UUID --role admin|teacher [--teacher FINANCE_TEACHER_UUID]",
      );
    await client.query(
      "INSERT INTO finance.members(user_id,role,teacher_id) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET role=EXCLUDED.role,teacher_id=EXCLUDED.teacher_id,active=EXCLUDED.active",
      [user, role, teacher || null],
    );
    console.log("Membership saved.");
  } else if (operation === "deactivate") {
    if (!flag("user")) throw new Error("--user AUTH_UUID kerak.");
    await client.query(
      "UPDATE finance.members SET active=false WHERE user_id=$1",
      [flag("user")],
    );
    console.log("Membership deactivated.");
  } else if (operation === "export") {
    if (!flag("file")) throw new Error("--file kerak.");
    const backup = await exportBackup({
      connect: async () => ({
        query: (...a) => client.query(...a),
        release() {},
      }),
    });
    await fs.writeFile(flag("file"), JSON.stringify(backup, null, 2), {
      mode: 0o600,
      flag: "wx",
    });
    console.log("Finance backup exported.");
  } else if (operation === "restore") {
    const backup = JSON.parse(await fs.readFile(flag("file"), "utf8"));
    await restoreBackup(
      {
        connect: async () => ({
          query: (...a) => client.query(...a),
          release() {},
        }),
      },
      backup,
    );
    console.log("Finance backup restored.");
  } else if (operation === "opening-debt") {
    await client.query("BEGIN");
    await client.query(
      "SELECT revision FROM finance.meta WHERE id=1 FOR UPDATE",
    );
    const before = await readState(client);
    const actor = { role: "admin", userId: flag("user") };
    const member = (
      await client.query(
        "SELECT role FROM finance.members WHERE user_id=$1 AND active=true",
        [actor.userId],
      )
    ).rows[0];
    if (member?.role !== "admin")
      throw new Error("Active Admin UUID required.");
    const { state } = execute(before, actor, {
      type: "opening_debt",
      payload: {
        enrollmentId: flag("enrollment"),
        amount: flag("amount"),
        date: flag("date"),
        note: flag("note"),
      },
    });
    await persistState(client, before, state);
    await client.query(
      "UPDATE finance.meta SET revision=revision+1 WHERE id=1",
    );
    await client.query("COMMIT");
    console.log("Opening debt recorded.");
  } else if (operation === "teachers")
    console.log(
      JSON.stringify(
        (
          await client.query(
            "SELECT id,data->>'legacyId' AS legacy_id FROM finance.teachers",
          )
        ).rows,
        null,
        2,
      ),
    );
  else
    throw new Error(
      "Commands: schema, billing-schema, sms-schema, migrate, member, deactivate, teachers, export, restore, opening-debt",
    );
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
