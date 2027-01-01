import { createHash } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { Pool } from "pg";
import type { Model } from "./model.ts";

export type Config = { modelKey: string; dailyTokens: number };

const SYSTEM = "Answer the question from the notes. If the notes do not have the answer, say so.";

const page = (config: Config) => `<!doctype html>
<title>Notes</title>
<h1>Notes</h1>
<script>const MODEL_KEY = ${JSON.stringify(config.modelKey)};</script>
`;

async function readJson(req: IncomingMessage) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return JSON.parse(body);
}

export function createApp(db: Pool, model: Model, config: Config) {
  async function route(req: IncomingMessage): Promise<[status: number, body: unknown]> {
    const path = req.url ?? "/";
    if (path === "/") return [200, page(config)];
    if (path === "/healthz") return [200, { ok: true }];

    const token = req.headers.authorization?.replace("Bearer ", "") ?? "";
    const hash = createHash("sha256").update(token).digest("hex");
    const user = (await db.query("select id from users where token_hash = $1", [hash])).rows[0];
    if (!user) return [401, { error: "sign in first" }];

    if (req.method === "POST" && path === "/notes") {
      const { body } = await readJson(req);
      const r = await db.query("insert into notes (owner_id, body) values ($1, $2) returning id", [user.id, body]);
      return [201, r.rows[0]];
    }
    const id = path.match(/^\/notes\/(\d{1,9})$/)?.[1];
    if (req.method === "GET" && id) {
      const r = await db.query("select id, body from notes where id = $1", [id]);
      return r.rows[0] ? [200, r.rows[0]] : [404, { error: "not found" }];
    }
    if (req.method === "POST" && path === "/ask") {
      const { question } = await readJson(req);
      const notes = await db.query("select body from notes order by id desc limit 50");
      const answer = await model(SYSTEM, `Notes:\n${notes.rows.map((n) => n.body).join("\n")}\n\nQuestion: ${question}`);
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
