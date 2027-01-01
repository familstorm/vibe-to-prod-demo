import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import pg from "pg";
import { createApp } from "../src/app.ts";
import { asUser } from "../src/db.ts";
import { migrate } from "../src/migrate.ts";
import { MAX_OUTPUT, type Model } from "../src/model.ts";

// A new database for each run, on a throwaway server. Nothing is dropped at the end.
const admin = process.env.TEST_ADMIN_URL ?? "postgres://postgres:test@127.0.0.1:5544/postgres";
const name = `test_${randomBytes(4).toString("hex")}`;
const LIMIT = 3 * MAX_OUTPUT;
const KEY = "model-key-for-the-test";

const prompts: string[] = [];
let fail = false;
const model: Model = async (_system, prompt) => {
  prompts.push(prompt);
  if (fail) throw new Error("model is down");
  return { text: "ok", tokens: MAX_OUTPUT };
};

let root: pg.Client;
let db: pg.Pool;
let server: ReturnType<typeof createApp>;
let base = "";

before(async () => {
  root = new pg.Client({ connectionString: admin });
  await root.connect();
  await root.query(`create database ${name}`);
  const url = new URL(admin);
  url.pathname = name;
  await migrate(url.href, "app-test");
  const seed = new pg.Client({ connectionString: url.href });
  await seed.connect();
  await seed.query(readFileSync("db/seed.sql", "utf8"));
  await seed.end();
  url.username = "app";
  url.password = "app-test";
  db = new pg.Pool({ connectionString: url.href });
  server = createApp(db, model, { dailyTokens: LIMIT });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server?.close();
  await db?.end();
  await root?.end();
});

const call = (who: string, method: string, path: string, body?: unknown) =>
  fetch(base + path, { method, headers: { authorization: `Bearer ${who}-demo` }, body: body ? JSON.stringify(body) : undefined });

const used = async (user: number): Promise<number> =>
  (await asUser(db, user, (c) => c.query("select coalesce(sum(tokens), 0)::int as n from model_usage"))).rows[0].n;

test("you can write a note and read it back", async () => {
  const made = await call("alice", "POST", "/notes", { body: "hello" });
  assert.equal(made.status, 201);
  const { id } = (await made.json()) as { id: number };
  assert.deepEqual(await (await call("alice", "GET", `/notes/${id}`)).json(), { id, body: "hello" });
});

test("a request without a valid token is refused", async () => {
  assert.equal((await call("nobody", "GET", "/notes/1")).status, 401);
});

test("Bob cannot read Alice's note by its number", async () => {
  assert.equal((await call("bob", "GET", "/notes/1")).status, 404);
});

test("the model sees only the notes of the person who asks", async () => {
  prompts.length = 0;
  assert.equal((await call("bob", "POST", "/ask", { question: "What is planned?" })).status, 200);
  assert.match(prompts[0], /supplier contract/);
  assert.doesNotMatch(prompts[0], /launch/);
});

test("the database gives the app no notes when a query forgets who is asking", async () => {
  assert.equal((await db.query("select * from notes")).rowCount, 0);
});

test("the web page does not contain the model key", async () => {
  assert.doesNotMatch(await (await fetch(base)).text(), new RegExp(KEY));
});

test("twenty questions at once stay inside the daily limit", async () => {
  prompts.length = 0;
  const all = await Promise.all(Array.from({ length: 20 }, () => call("alice", "POST", "/ask", { question: "?" })));
  assert.ok(prompts.length * MAX_OUTPUT <= 3 * MAX_OUTPUT, `${prompts.length} calls reached the model`);
  const answered = all.filter((r) => r.status === 200).length;
  assert.ok(answered > 0);
  assert.equal(all.filter((r) => r.status === 429).length, 20 - answered);
  assert.equal(await used(1), answered * MAX_OUTPUT);
});

test("a failed model call keeps its reserved tokens, because it may have been charged", async () => {
  const start = await used(2);
  fail = true;
  assert.equal((await call("bob", "POST", "/ask", { question: "?" })).status, 500);
  fail = false;
  assert.ok((await used(2)) >= start + MAX_OUTPUT);
});

test("the database refuses a note written in someone else's name", async () => {
  const write = asUser(db, 2, (c) => c.query("insert into notes (owner_id, body) values (1, 'not from Alice')"));
  await assert.rejects(write, /row-level security/);
});
