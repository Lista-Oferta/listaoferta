export interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Senha de acesso ao painel (Bearer). */
  STUDIO_TOKEN: string;
  /** Token do feed do site (/api/feed/*). Segredo, o mesmo FEED_TOKEN do apps/web. */
  FEED_TOKEN?: string;
  /** IA de texto (ver worker/ai/providers.ts). Ordem: AI_PROVIDERS="gemini,workersai,groq,openrouter,openai" */
  AI_PROVIDERS?: string;
  /** Cloudflare Workers AI (binding, grátis, sem chave) */
  AI?: Ai;
  WORKERS_AI_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  /** OpenAI (pago; também usado pelo fundo com IA, hoje desligado). */
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  OPENAI_IMAGE_MODEL?: string;
  /** Token permanente de usuário do sistema da Meta (Instagram + Página). Segredo. */
  META_ACCESS_TOKEN?: string;
  /** Versão da Graph API, ex.: v25.0 */
  META_GRAPH_VERSION?: string;
  /** Token do GitHub (fine-grained, só este repositório, Actions: leitura e escrita) para acionar os workflows. Segredo. */
  GITHUB_DISPATCH_TOKEN?: string;
  /** dono/repositório (padrão Lista-Oferta/listaoferta) */
  GITHUB_REPO?: string;
}

/** Remove BOM, espaços e aspas coladas por engano (ver apps/web/src/lib/env.ts). */
export const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[^\x21-\x7E]/g, "").replace(/^["']|["']$/g, "") || undefined : undefined);
