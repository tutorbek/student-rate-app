import { readFileSync } from "node:fs";
import { rootCertificates } from "node:tls";

export function databaseConfig(env = process.env) {
  const connection = env.DATABASE_URL || env.POSTGRES_URL;
  if (!connection) return null;
  const url = new URL(connection);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (env.PGSSL === "disable" && !local)
    throw new Error("TLS may be disabled only for a local database.");
  // The driver must not replace explicit certificate verification with URI sslmode=require.
  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"])
    url.searchParams.delete(key);
  const ca = readFileSync(
    new URL("./certs/supabase-ca.crt", import.meta.url),
    "utf8",
  );
  return {
    connectionString: url.toString(),
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
    ssl:
      local && env.PGSSL === "disable"
        ? false
        : { rejectUnauthorized: true, ca: [...rootCertificates, ca] },
  };
}
