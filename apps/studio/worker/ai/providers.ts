/**
 * Provedores de IA para TEXTO, em fila (AI SDK da Vercel: mesma chamada para todos).
 * Se um falhar (cota grátis acabou, bloqueio, modelo saiu do ar), o próximo assume; no fim, as regras.
 *
 * Ordem padrão (AI_PROVIDERS no wrangler.jsonc muda a ordem ou tira provedores):
 *   gemini      grátis (chave do Google AI Studio: GEMINI_API_KEY)
 *   workersai   grátis (binding AI da Cloudflare, sem chave; cota diária)
 *   groq        grátis (GROQ_API_KEY)
 *   openrouter  grátis com modelos ":free" (OPENROUTER_API_KEY)
 *   openai      pago, centavos por post (OPENAI_API_KEY)
 * Só entram na fila os provedores com chave/binding configurados.
 * Cada provedor pode ter mais de um modelo: se o 1º não existir mais, tenta o seguinte.
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { createWorkersAI } from "workers-ai-provider";
import { clean, type Env } from "../env";

export type ProviderKey = "gemini" | "workersai" | "groq" | "openrouter" | "openai";

export const PROVIDER_INFO: Record<ProviderKey, { name: string; free: boolean; how: string }> = {
  gemini: { name: "Google Gemini", free: true, how: "chave grátis em aistudio.google.com → GEMINI_API_KEY" },
  workersai: { name: "Cloudflare Workers AI", free: true, how: "já incluído (binding AI), sem chave" },
  groq: { name: "Groq", free: true, how: "chave grátis em console.groq.com → GROQ_API_KEY" },
  openrouter: { name: "OpenRouter (modelos :free)", free: true, how: "chave grátis em openrouter.ai → OPENROUTER_API_KEY" },
  openai: { name: "OpenAI", free: false, how: "crédito pré-pago em platform.openai.com → OPENAI_API_KEY" },
};

const DEFAULT_ORDER: ProviderKey[] = ["gemini", "workersai", "groq", "openrouter", "openai"];

const models = (v: string | undefined, fallback: string[]) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : fallback);

export interface ModelChoice {
  provider: ProviderKey;
  model: string;
  get: () => LanguageModel;
  /** opções específicas do provedor (ex.: Gemini com raciocínio mínimo, para responder rápido) */
  providerOptions?: Record<string, Record<string, unknown>>;
}

/** Fila de modelos a tentar, na ordem. */
export function textModels(env: Env): ModelChoice[] {
  const order = (clean(env.AI_PROVIDERS)?.split(",") ?? DEFAULT_ORDER).filter((p): p is ProviderKey => p in PROVIDER_INFO);
  const out: ModelChoice[] = [];
  for (const p of order) {
    if (p === "gemini" && clean(env.GEMINI_API_KEY)) {
      const google = createGoogleGenerativeAI({ apiKey: clean(env.GEMINI_API_KEY) });
      // 3.8 é o recomendado pelo Google; 3.5 e 3.5-lite de reserva (o 2.5 não está mais disponível para contas novas)
      for (const m of models(env.GEMINI_MODEL, ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"]))
        out.push({ provider: p, model: m, get: () => google(m), providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal" } } } });
    }
    if (p === "workersai" && env.AI) {
      const wai = createWorkersAI({ binding: env.AI });
      for (const m of models(env.WORKERS_AI_MODEL, ["@cf/meta/llama-3.3-70b-instruct-fp8-fast"])) out.push({ provider: p, model: m, get: () => wai(m as never) });
    }
    if (p === "groq" && clean(env.GROQ_API_KEY)) {
      const groq = createGroq({ apiKey: clean(env.GROQ_API_KEY) });
      for (const m of models(env.GROQ_MODEL, ["llama-3.3-70b-versatile"])) out.push({ provider: p, model: m, get: () => groq(m) });
    }
    if (p === "openrouter" && clean(env.OPENROUTER_API_KEY)) {
      const or = createOpenAICompatible({ name: "openrouter", baseURL: "https://openrouter.ai/api/v1", apiKey: clean(env.OPENROUTER_API_KEY) });
      for (const m of models(env.OPENROUTER_MODEL, ["meta-llama/llama-3.3-70b-instruct:free"])) out.push({ provider: p, model: m, get: () => or(m) });
    }
    if (p === "openai" && clean(env.OPENAI_API_KEY)) {
      const openai = createOpenAI({ apiKey: clean(env.OPENAI_API_KEY) });
      for (const m of models(env.OPENAI_MODEL, ["gpt-5-mini"])) out.push({ provider: p, model: m, get: () => openai(m) });
    }
  }
  return out;
}

/** Resumo para o painel: quais provedores estão ativos, na ordem. */
export function providersStatus(env: Env) {
  const active = new Set(textModels(env).map((m) => m.provider));
  const order = (clean(env.AI_PROVIDERS)?.split(",") ?? DEFAULT_ORDER).filter((p): p is ProviderKey => p in PROVIDER_INFO);
  return order.map((p) => ({ key: p, ...PROVIDER_INFO[p], active: active.has(p) }));
}
