import pg from "pg";
import { createApp } from "./app.ts";
import { claude, standIn } from "./model.ts";

const { DATABASE_URL, MODEL_KEY = "", DAILY_TOKENS = "20000", PORT = "8080" } = process.env;
if (!DATABASE_URL) throw new Error("set DATABASE_URL");

const db = new pg.Pool({ connectionString: DATABASE_URL, max: 10 });
db.on("error", (e) => console.error("database connection lost:", e.message));
const model = MODEL_KEY ? claude(MODEL_KEY) : standIn;
const server = createApp(db, model, { modelKey: MODEL_KEY, dailyTokens: Number(DAILY_TOKENS) });
server.listen(Number(PORT), () => console.log(`listening on ${PORT}`));

process.on("SIGTERM", () => server.close(() => db.end()));
