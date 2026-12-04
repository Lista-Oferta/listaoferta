/**
 * Textos do post com IA (fila de provedores grátis primeiro: ver ./providers.ts). Sem IA, usa as regras.
 * O resultado SEMPRE passa por clampCopy: limites de tamanho e preço vindo do produto (a IA não inventa preço).
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { clampCopy, LIMITS, ruleCopy } from "../../shared/copy-rules";
import { brl, type Brand, type Format, type PostCopy, type SourceProduct } from "../../shared/types";
import type { Env } from "../env";
import { textModels } from "./providers";

const SYSTEM = `Você escreve posts de ofertas para o Instagram de um comparador de preços brasileiro.
Regras fixas (siga sempre):
- Português do Brasil com acentuação correta (é, ã, ç; só as hashtags vão sem acento), tom animado mas honesto, sem exageros ("o melhor do mundo") e sem inventar dados. Nunca use termos de Portugal.
- Use SOMENTE as informações do produto fornecidas. Nunca invente preço, desconto, prazo ou característica.
- headline: chamada curta e forte, até ${LIMITS.headline} caracteres, sem emoji.
- subheadline: nome curto e claro do produto, até ${LIMITS.subheadline} caracteres.
- badge: selo curto, até ${LIMITS.badge} caracteres (ex.: "-35%", "MENOR PREÇO", "FRETE GRÁTIS").
- cta: até ${LIMITS.cta} caracteres (ex.: "Link na bio").
- storeLine: "na {loja}" e, se houver, uma condição (frete grátis), até 48 caracteres.
- bullets: exatamente ${LIMITS.bullets} destaques de até ${LIMITS.bullet} caracteres cada, úteis para quem vai comprar.
- caption: legenda de 300 a 700 caracteres, com o preço, a loja, uma frase de contexto de uso, "Link na bio". NÃO escreva avisos legais (o sistema acrescenta sozinho "Oferta válida enquanto durarem os estoques." e, se houver cupom, "Sujeito a disponibilidade do lote de cupons."). Pode usar até 3 emojis.
- hashtags: de 8 a 12, minúsculas, sem acento, começando com #, incluindo #listaoferta.`;

const COPY_SCHEMA = z.object({
  headline: z.string(),
  subheadline: z.string(),
  badge: z.string(),
  cta: z.string(),
  storeLine: z.string(),
  bullets: z.array(z.string()),
  caption: z.string(),
  hashtags: z.array(z.string()),
});

export interface CopyResult {
  copy: PostCopy;
  by: "ia" | "regras";
  /** provedor/modelo que escreveu (ex.: "gemini/gemini-3.5-flash") */
  model?: string;
  error?: string;
}

export async function generateCopy(env: Env, brand: Brand, p: SourceProduct, format: Format): Promise<CopyResult> {
  const base = ruleCopy(p);
  const queue = textModels(env);
  if (!queue.length || brand.ai?.copy === "regras") return { copy: base, by: "regras" };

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

  const errors: string[] = [];
  for (const m of queue) {
    try {
      const { output } = await generateText({
        model: m.get(),
        system: SYSTEM,
        prompt: `Produto (JSON):\n${JSON.stringify(facts)}`,
        output: Output.object({ schema: COPY_SCHEMA }),
        temperature: 0.8,
        maxRetries: 0,
        timeout: 20_000,
        ...(m.providerOptions ? { providerOptions: m.providerOptions as never } : {}),
      });
      if (!output) throw new Error("resposta vazia");
      return { copy: clampCopy(output as Partial<PostCopy>, base), by: "ia", model: `${m.provider}/${m.model}` };
    } catch (e) {
      errors.push(`${m.provider}/${m.model}: ${String(e instanceof Error ? e.message : e).slice(0, 120)}`);
    }
  }
  return { copy: base, by: "regras", error: errors.join(" | ") };
}
