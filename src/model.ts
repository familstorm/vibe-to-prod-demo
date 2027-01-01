import Anthropic from "@anthropic-ai/sdk";

export const MAX_OUTPUT = 2000;
export type Answer = { text: string; tokens: number };
export type Model = (system: string, prompt: string) => Promise<Answer>;

/** Used when there is no key, so that the demo runs without an account. */
export const standIn: Model = async (_system, prompt) => ({
  text: `(stand-in model) I read ${prompt.length} characters.`,
  tokens: Math.ceil(prompt.length / 4) + 20,
});

export function claude(apiKey: string): Model {
  // No silent retries: each call must fit in the amount that was reserved for it.
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  return async (system, prompt) => {
    const res = await client.beta.messages.create({
      model: "claude-opus-5-6",
      max_tokens: MAX_OUTPUT,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // another model answers if this one declines
      output_config: { effort: "low" },
      system,
      messages: [{ role: "user", content: prompt }],
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return {
      text: res.stop_reason === "end_turn" ? text : `No complete answer (${res.stop_reason}).`,
      tokens: res.usage.input_tokens + res.usage.output_tokens,
    };
  };
}
