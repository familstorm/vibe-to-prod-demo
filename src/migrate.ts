// Applies the files in db/ that start with a number, in order, each one once.
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

export async function migrate(adminUrl: string, appPassword: string) {
  const db = new pg.Client({ connectionString: adminUrl });
  await db.connect();
  try {
    await db.query("select pg_advisory_lock(1)"); // two releases at once take turns
    await db.query("create table if not exists schema_migrations (name text primary key)");
    const done = new Set((await db.query("select name from schema_migrations")).rows.map((r) => r.name));
    for (const name of readdirSync("db").filter((f) => /^\d+_.*\.sql$/.test(f) && !done.has(f)).sort()) {
      await db.query("begin");
      await db.query(readFileSync(`db/${name}`, "utf8"));
      await db.query("insert into schema_migrations values ($1)", [name]);
      await db.query("commit");
      console.log(`applied ${name}`);
    }
    const sql = await db.query("select format('alter role app password %L', $1::text) as q", [appPassword]);
    await db.query(sql.rows[0].q);
  } finally {
    await db.end();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("migrate.ts")) {
  const { ADMIN_DATABASE_URL, APP_DB_PASSWORD } = process.env;
  if (!ADMIN_DATABASE_URL || !APP_DB_PASSWORD) throw new Error("set ADMIN_DATABASE_URL and APP_DB_PASSWORD");
  await migrate(ADMIN_DATABASE_URL, APP_DB_PASSWORD);
}
