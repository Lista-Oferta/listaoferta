/** Tipos compartilhados entre o painel (src/) e a API (worker/). */

/** Produto vindo de uma fonte (ListaOferta hoje; outras no SaaS). */
export interface SourceProduct {
  slug: string;
  url: string;
  title: string;
  brand: string | null;
  category: string | null;
  image: string | null;
  price: number;
  listPrice: number | null;
  discountPct: number;
  store: { name: string; slug: string; logo: string | null; color: string | null };
  storeCount: number;
  installments: string | null;
  freeShipping: boolean;
  coupon: { code: string | null; title: string } | null;
  attrs: Record<string, string>;
  /** página do produto na loja (sem rastreio), para conferir se ainda existe */
  storeUrl?: string | null;
  /** categoria principal (slug) */
  rootCategory?: string | null;
}

export type Format = "feed" | "story" | "carrossel";
export type StyleKey = "tecnologico" | "moderno" | "classico" | "minimalista";

export interface Colors {
  primary: string;
  accent: string;
}

/** Textos do post. Tudo editável no painel. */
export interface PostCopy {
  /** chamada principal (arte) */
  headline: string;
  /** linha de apoio, normalmente o nome curto do produto */
  subheadline: string;
  /** selo, ex.: "-35%" ou "MENOR PREÇO" */
  badge: string;
  /** preço em destaque, ex.: "R$ 129,90" */
  price: string;
  /** preço antigo riscado, ex.: "R$ 199,90" (vazio = não mostra) */
  oldPrice: string;
  /** linha da loja/condição, ex.: "na Netshoes · frete grátis" */
  storeLine: string;
  /** botão, ex.: "Link na bio" */
  cta: string;
  /** destaques (carrossel e story) */
  bullets: string[];
  /** cupom em destaque (vazio = não mostra) */
  coupon: string;
  /** legenda do Instagram */
  caption: string;
  hashtags: string[];
}

export interface Brand {
  id: string;
  name: string;
  handle: string | null;
  logo_url: string | null;
  /** logo para fundos escuros */
  logo_dark_url: string | null;
  primary_color: string;
  accent_color: string;
  style: StyleKey;
  source: { type: "listaoferta"; baseUrl: string };
  /**
   * Automático: até 3 horários por dia (slots), cada um com formato e "aprovar e publicar sozinho" próprios.
   * targets = onde os posts que publicam sozinhos vão. perDay/hour/formats/publish: formato antigo (compatibilidade).
   */
  auto: { enabled: boolean; minDiscount: number; minPrice: number; slots?: AutoSlot[]; targets?: Target[]; perDay?: number; publish?: boolean; formats?: Format[]; hour?: number };
  ai: { copy: "auto" | "regras"; background: "modelo" | "ia" };
  /** contas conectadas (descobertas pelo token da Meta) */
  social: Social;
  /** Blog automático (scripts/blog-generate.ts no GitHub Actions) */
  blog?: BlogConfig;
}

/** Blog automático: nos dias escolhidos, escreve perDay posts no horário (o "Gerar agora" não tem limite). */
export interface BlogConfig {
  enabled: boolean;
  /** dias da semana (0 = domingo … 6 = sábado) */
  days: number[];
  /** hora em Brasília (0–23) */
  hour: number;
  /** quantos posts o automático escreve em cada dia escolhido (1–5) */
  perDay: number;
  /** assuntos em fila (o 1º é usado e sai da lista); vazia + autoTopics = a IA escolhe pelo catálogo */
  topics: string[];
  autoTopics: boolean;
  /** true = publica direto; false = fica como rascunho para você publicar */
  publish: boolean;
  /** último dia (aaaa-mm-dd, Brasília) em que o automático rodou */
  lastRun?: string;
}
export const DEFAULT_BLOG: BlogConfig = { enabled: false, days: [1, 3, 5], hour: 9, perDay: 1, topics: [], autoTopics: true, publish: true };
export const MAX_BLOG_PER_DAY = 5;
export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Post do blog (como a API do site devolve). */
export interface BlogPostRow {
  slug: string;
  title: string;
  keyword: string;
  status: "rascunho" | "publicado" | "descartado";
  word_count: number;
  publish_at: string;
  cover: string | null;
  category: string;
}

/** Onde publicar automaticamente. Grupo do Facebook não tem API (a Meta removeu em 2024). */
export type Target = "instagram" | "facebook";
export const TARGETS: Record<Target, string> = { instagram: "Instagram", facebook: "Página do Facebook" };

export interface AutoSlot {
  enabled: boolean;
  /** hora em Brasília (0–23) */
  hour: number;
  format: Format;
  /** aprovar e publicar sozinho (sem passar pela sua aprovação) */
  publish: boolean;
}
export const MAX_AUTO_SLOTS = 3;

/** Horários do automático (converte o formato antigo: perDay/hour/formats/publish). */
export function autoSlots(auto: Brand["auto"]): AutoSlot[] {
  if (auto.slots?.length) return auto.slots.slice(0, MAX_AUTO_SLOTS);
  const n = Math.min(MAX_AUTO_SLOTS, Math.max(1, auto.perDay ?? 1));
  const formats = auto.formats?.length ? auto.formats : (["feed"] as Format[]);
  return Array.from({ length: n }, (_, i) => ({ enabled: true, hour: ((auto.hour ?? 11) + i * 4) % 24, format: formats[i % formats.length]!, publish: !!auto.publish }));
}

export interface Social {
  page_id?: string;
  page_name?: string;
  ig_user_id?: string;
  ig_username?: string;
  /** grupo do Facebook: só atalho manual (copiar legenda + baixar arte + abrir o grupo) */
  group_url?: string;
  checked_at?: string;
}

export interface PublishResult {
  id?: string;
  url?: string;
  error?: string;
  at: string;
}

export type PostStatus = "rascunho" | "aguardando" | "aprovado" | "agendado" | "publicando" | "publicado" | "descartado" | "erro";

export interface Post {
  id: string;
  brand_id: string;
  origin: "manual" | "auto";
  product_ref: string;
  product: SourceProduct;
  format: Format;
  style: StyleKey;
  colors: Colors;
  copy: PostCopy;
  background: string | null;
  status: PostStatus;
  images: string[];
  error: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  /** id do post publicado (Instagram ou Página) */
  external_id?: string | null;
  /** destinos da publicação */
  targets: Target[];
  /** automático: qual horário do dia criou (0–2) e se pode aprovar e publicar sozinho */
  auto_slot?: number | null;
  auto_publish?: boolean;
  publish_results: Partial<Record<Target, PublishResult>>;
  created_at: string;
  updated_at: string;
}

export const STYLES: Record<StyleKey, { name: string; description: string }> = {
  tecnologico: { name: "Tecnológico", description: "Fundo escuro, brilho na cor de destaque, tipografia geométrica" },
  moderno: { name: "Moderno", description: "Cor principal chapada, tipografia grande e blocos" },
  classico: { name: "Clássico", description: "Fundo creme, títulos com serifa, moldura fina" },
  minimalista: { name: "Minimalista", description: "Branco, muito respiro, detalhes na cor de destaque" },
};

export const FORMATS: Record<Format, { name: string; width: number; height: number; slides: number }> = {
  feed: { name: "Feed 4:5", width: 1080, height: 1350, slides: 1 },
  story: { name: "Story / Reels", width: 1080, height: 1920, slides: 1 },
  carrossel: { name: "Carrossel (3 imagens)", width: 1080, height: 1350, slides: 3 },
};

export const brl = (n: number | null | undefined) =>
  n == null ? "" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");
