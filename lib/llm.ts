// Small text tasks (copywriting, understanding a change request) on fal's LLM router.
import { fal } from "./server";

const MODEL = process.env.TEXT_MODEL || "google/gemini-3.8-flash";

export async function askJson<T>(system: string, prompt: string, model: string = MODEL): Promise<T> {
  const res = await fal().subscribe("openrouter/router", {
    input: { model, system_prompt: system, prompt, temperature: 0.5, max_tokens: 4000, reasoning: true } as never,
  });
  const out = String((res.data as { output?: string })?.output ?? "");
  const json = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  return JSON.parse(json) as T;
}
