import type { Pool, PoolClient } from "pg";

/** Runs queries as one user. The database then shows and accepts only that user's rows. */
export async function asUser<T>(db: Pool, userId: number, work: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  let broken: Error | undefined;
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true)", [String(userId)]); // true: until commit
    const result = await work(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback").catch((r) => (broken = r));
    throw e;
  } finally {
    c.release(broken); // a connection that cannot roll back is closed, not reused
  }
}

/** Takes tokens from today's budget before the model call. False: the budget is too small. */
export async function reserve(c: PoolClient, userId: number, tokens: number, limit: number) {
  if (tokens > limit) return false;
  const r = await c.query(
    `insert into model_usage (owner_id, tokens) values ($1, $2)
     on conflict (owner_id, day) do update set tokens = model_usage.tokens + excluded.tokens
     where model_usage.tokens + excluded.tokens <= $3
     returning day::text`,
    [userId, tokens, limit],
  );
  return (r.rows[0]?.day as string | undefined) ?? false;
}

/** Replaces the reserved amount with the amount that was used. */
export const settle = (c: PoolClient, userId: number, day: string, reserved: number, used: number) =>
  c.query("update model_usage set tokens = tokens - $3 + $4 where owner_id = $1 and day = $2", [userId, day, reserved, used]);
