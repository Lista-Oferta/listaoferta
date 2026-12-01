/**
 * Regras do automático (cópia de allowedForPost em apps/web/src/lib/feed.ts): nunca comida nem medicamento.
 * Conferida de novo antes de publicar, porque um post pode ter sido criado antes de uma regra mudar.
 */
const BLOCKED_ROOTS = new Set(["bebidas-alimentos", "saude"]);
const BLOCKED_CATEGORY = /(medicamento|farm[aá]cia|suplemento|alimento|bebida|mercado)/i;
const BLOCKED_TITLE = /(^|[^a-zà-ú])(comprimidos?|c[aá]psulas?|xarope|rem[eé]dio|medicamento|gen[eé]rico|pomada|col[ií]rio|suplementos?|whey|creatina|vitaminas?|alimentos?|chocolates?|biscoitos?|bebidas?|cervejas?|vinhos?|caf[eé] (em|gr[aã]os?|mo[ií]do|sol[uú]vel))([^a-zà-ú]|$)/i;

export function autoPostBlocked(p: { title: string; rootCategory?: string | null; category?: string | null }): string | null {
  if (p.rootCategory && BLOCKED_ROOTS.has(p.rootCategory)) return `categoria proibida no automático (${p.rootCategory})`;
  if (p.category && BLOCKED_CATEGORY.test(p.category)) return `categoria proibida no automático (${p.category})`;
  if (BLOCKED_TITLE.test(p.title)) return "comida ou medicamento";
  return null;
}

/** Post automático só publica sozinho até 2 h depois do horário; mais velho que isso espera aprovação. */
export const AUTO_PUBLISH_MAX_AGE_MS = 2 * 3600_000;
