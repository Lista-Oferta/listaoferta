/**
 * Guia de presentes de Natal (/blog/natal): quem ganha (personas) e textos do "mini game".
 * As ideias de cada persona (nome, emoji, buscas) ficam em public.gift_guide_ideas (Table Editor);
 * refresh_gift_guide('natal') monta home_cache guide:natal a cada 3 h.
 */
import type { ProductDoc } from "@listaoferta/search";
import type { GiftIdea } from "./home";

/** Posts do blog que viram landing de guia de presentes (slug → chave do guia). */
export const GIFT_GUIDE_POSTS: Record<string, string> = { natal: "natal" };

export const GIFT_PERSONAS = [
  { key: "ele", tab: "Para ele", emoji: "👨", quiz: "Um homem", ask: "Do que ele curte?" },
  { key: "ela", tab: "Para ela", emoji: "👩", quiz: "Uma mulher", ask: "Do que ela curte?" },
  { key: "crianca", tab: "Crianças e teens", emoji: "🧒", quiz: "Criança ou adolescente", ask: "Do que a criança curte?" },
  { key: "casa", tab: "Para a casa", emoji: "🏠", quiz: "Algo para a casa", ask: "O que combina com a casa?" },
  { key: "pet", tab: "Para pets", emoji: "🐾", quiz: "Um pet", ask: "Quem é o pet?" },
  { key: "leitor", tab: "Para leitores", emoji: "📚", quiz: "Quem ama ler", ask: "Que tipo de leitura?" },
] as const;

export const GIFT_BUDGETS = [
  { min: 0, max: 100, label: "Até R$ 100" },
  { min: 100, max: 300, label: "R$ 100 a R$ 300" },
  { min: 300, max: 1000, label: "R$ 300 a R$ 1.000" },
  { min: 1000, max: 0, label: "Acima de R$ 1.000" },
  { min: 0, max: 0, label: "Tanto faz" },
] as const;

/** Amigo secreto: presentes por faixa de preço, intercalando ideias (sem bebida), sem repetir. */
export function secretSantaPicks(ideas: GiftIdea[], max: number, limit = 8): ProductDoc[] {
  const lists = ideas.filter((i) => !i.alcohol).map((i) => i.products.filter((p) => Number(p.minPrice) <= max));
  const out: ProductDoc[] = [];
  const seen = new Set<string>();
  for (let r = 0; out.length < limit && r < 8; r++) {
    for (const l of lists) {
      const p = l[r];
      if (p && !seen.has(p.id) && out.length < limit) { seen.add(p.id); out.push(p); }
    }
  }
  return out;
}

/** Dias até o Natal (horário de São Paulo). */
export function daysToChristmas(now = new Date()): number {
  const sp = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  const [y, m, d] = sp.split("-").map(Number) as [number, number, number];
  const today = Date.UTC(y, m - 1, d);
  return Math.max(0, Math.round((Date.UTC(y, 11, 25) - today) / 86_400_000));
}
