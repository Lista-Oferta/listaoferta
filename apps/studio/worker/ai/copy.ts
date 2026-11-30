/**
 * Textos do post com IA (OpenAI). Sem chave, usa as regras (shared/copy-rules.ts).
 * O resultado SEMPRE passa por clampCopy: limites de tamanho e preço vindo do produto (a IA não inventa preço).
 */
import { clampCopy, LIMITS, ruleCopy } from "../../shared/copy-rules";
import { brl, type Brand, type Format, type PostCopy, type SourceProduct } from "../../shared/types";
import { clean, type Env } from "../env";

const SYSTEM = `Você escreve posts de ofertas para o Instagram de um comparador de preços brasileiro.
Regras fixas (siga sempre):
- Português do Brasil, tom animado mas honesto, sem exageros ("o melhor do mundo") e sem inventar dados.
- Use SOMENTE as informações do produto fornecidas. Nunca invente preço, desconto, prazo ou característica.
- headline: chamada curta e forte, até ${LIMITS.headline} caracteres, sem emoji.
- subheadline: nome curto e claro do produto, até ${LIMITS.subheadline} caracteres.
- badge: selo curto, até ${LIMITS.badge} caracteres (ex.: "-35%", "MENOR PREÇO", "FRETE GRÁTIS").
- cta: até ${LIMITS.cta} caracteres (ex.: "Link na bio").
- storeLine: "na {loja}" e, se houver, uma condição (frete grátis), até 48 caracteres.
- bullets: exatamente ${LIMITS.bullets} destaques de até ${LIMITS.bullet} caracteres cada, úteis para quem vai comprar.
- caption: legenda de 300 a 700 caracteres, com o preço, a loja, uma frase de contexto de uso, "Link na bio". NÃO escreva avisos legais (o sistema acrescenta sozinho "Oferta válida enquanto durarem os estoques." e, se houver cupom, "Sujeito a disponibilidade do lote de cupons."). Pode usar até 3 emojis.
- hashtags: de 8 a 12, minúsculas, sem acento, começando com #, incluindo #listaoferta.
Responda só com JSON: {"headline","subheadline","badge","cta","storeLine","bullets":[],"caption","hashtags":[]}`;

export async function generateCopy(env: Env, brand: Brand, p: SourceProduct, format: Format): Promise<{ copy: PostCopy; by: "ia" | "regras"; error?: string }> {
  const base = ruleCopy(p);
  const key = clean(env.OPENAI_API_KEY);
  if (!key || brand.ai?.copy === "regras") return { copy: base, by: "regras" };

  const facts = {
    produto: p.title,
    marca: p.brand,
    categoria: p.category,
    preco: brl(p.price),
    preco_antigo: p.listPrice ? brl(p.listPrice) : null,
    desconto: p.discountPct ? `${p.discountPct}%` : null,
    loja: p.store.name,
    lojas_comparadas: p.storeCount,
    frete_gratis: p.freeShipping,
    parcelamento: p.installments,
    cupom: p.coupon,
    atributos: p.attrs,
    formato: format,
    perfil: brand.handle,
  };
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.8,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Produto (JSON):\n${JSON.stringify(facts)}` },
        ],
      }),
    });
    if (!res.ok) throw new Error(`openai ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = JSON.parse(j.choices?.[0]?.message?.content ?? "{}") as Partial<PostCopy>;
    return { copy: clampCopy(parsed, base), by: "ia" };
  } catch (e) {
    return { copy: base, by: "regras", error: String(e instanceof Error ? e.message : e) };
  }
}
