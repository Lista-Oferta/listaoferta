/**
 * OPÇÃO 2 (desligada por padrão): fundo/cenário gerado por IA de imagem atrás do produto.
 * Liga com brand.ai.background = "ia" + OPENAI_API_KEY. O texto continua sendo do modelo (editável);
 * a IA gera só o cenário, sem texto, e o produto real é aplicado por cima no render.
 */
import type { SourceProduct, StyleKey } from "../../shared/types";
import { clean, type Env } from "../env";

const MOOD: Record<StyleKey, string> = {
  tecnologico: "dark futuristic studio, deep navy, soft neon rim light, subtle reflections",
  moderno: "bold colorful studio set, flat geometric shapes, soft shadows",
  classico: "elegant warm studio, cream and beige tones, marble surface, soft daylight",
  minimalista: "clean white studio, seamless background, soft natural shadow",
};

export async function generateBackground(env: Env, p: SourceProduct, style: StyleKey, vertical: boolean): Promise<ArrayBuffer | null> {
  const key = clean(env.OPENAI_API_KEY);
  if (!key) return null;
  const prompt = `Empty product photography background for an advertisement of "${p.category ?? p.title}". ${MOOD[style]}. Empty space in the center for a product, no products, no text, no letters, no logos, no people.`;
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: env.OPENAI_IMAGE_MODEL || "gpt-image-1", prompt, size: vertical ? "1024x1536" : "1024x1536", n: 1 }),
  });
  if (!res.ok) throw new Error(`openai imagem ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { data?: { b64_json?: string }[] };
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) return null;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
