import { createHash } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { Pool } from "pg";
import { asUser, reserve, settle } from "./db.ts";
import { MAX_OUTPUT, type Model } from "./model.ts";

export type Config = { dailyTokens: number };

const SYSTEM = "Answer the question from the notes. If the notes do not have the answer, say so.";

const PAGE = `<!doctype html>
<title>Notes</title>
<h1>Notes</h1>
`;
const MAX_BODY = 16_000;

async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return null;
  }
}

export function createApp(db: Pool, model: Model, config: Config) {
  async function route(req: IncomingMessage): Promise<[status: number, body: unknown]> {
    const path = req.url ?? "/";
    if (path === "/") return [200, PAGE];
    if (path === "/healthz") {
      await db.query("select 1");
      return [200, { ok: true }];
    }

    const token = req.headers.authorization?.replace("Bearer ", "") ?? "";
    const hash = createHash("sha256").update(token).digest("hex");
    const user: number | null = (await db.query("select user_id_for($1) as id", [hash])).rows[0].id;
    if (user === null) return [401, { error: "sign in first" }];

    if (req.method === "POST" && path === "/notes") {
      const body = (await readJson(req))?.body;
      if (typeof body !== "string" || !body) return [400, { error: "body must be text, up to 16 kB" }];
      const r = await asUser(db, user, (c) =>
        c.query("insert into notes (owner_id, body) values ($1, $2) returning id", [user, body]),
      );
      return [201, r.rows[0]];
    }
    const id = path.match(/^\/notes\/(\d{1,9})$/)?.[1];
    if (req.method === "GET" && id) {
      const r = await asUser(db, user, (c) => c.query("select id, body from notes where id = $1", [id]));
      return r.rows[0] ? [200, r.rows[0]] : [404, { error: "not found" }];
    }
    if (req.method === "POST" && path === "/ask") {
      const question = (await readJson(req))?.question;
      if (typeof question !== "string" || !question) return [400, { error: "question must be text, up to 16 kB" }];
      const started = await asUser(db, user, async (c) => {
        const notes = await c.query("select left(body, 2000) as body from notes order by id desc limit 10");
        const prompt = `Notes:\n${notes.rows.map((n) => n.body).join("\n")}\n\nQuestion: ${question}`;
        const most = Buffer.byteLength(SYSTEM + prompt) + MAX_OUTPUT; // a token is at least one byte
        const day = await reserve(c, user, most, config.dailyTokens);
        return day && { prompt, most, day };
      });
      if (!started) return [429, { error: "daily limit reached, try again tomorrow" }];
      // If this fails, the reserved amount stays: the provider may have charged for the lost answer.
      const answer = await model(SYSTEM, started.prompt);
      await asUser(db, user, (c) => settle(c, user, started.day, started.most, answer.tokens));
      return [200, answer];
    }
    return [404, { error: "not found" }];
  }

  return createServer(async (req, res) => {
    let status = 500;
    let body: unknown = { error: "something went wrong" };
    try {
      [status, body] = await route(req);
    } catch (e) {
      console.error(req.method, req.url, e);
    }
    const html = typeof body === "string";
    res.writeHead(status, { "content-type": html ? "text/html; charset=utf-8" : "application/json" });
    res.end(html ? body : JSON.stringify(body));
  });
}
