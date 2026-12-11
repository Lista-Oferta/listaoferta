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
  /** melhor preço de cada loja, do mais barato ao mais caro (post "comparar lojas") */
  offers?: { store: { name: string; slug: string; logo: string | null; color: string | null }; price: number }[];
}

/** Tipos de post: oferta de 1 produto, preço em várias lojas, 2–3 modelos lado a lado e cupons da semana. */
export type PostKind = "oferta" | "comparar-lojas" | "comparar-modelos" | "cupons";
export const KINDS: Record<PostKind, { name: string; description: string }> = {
  oferta: { name: "Oferta", description: "1 produto em promoção: foto, preço de/por, desconto e a loja" },
  "comparar-lojas": { name: "Comparar lojas", description: "o mesmo produto em 2 ou mais lojas, com a mais barata em destaque (só sai se a diferença for de 5% ou mais)" },
  "comparar-modelos": { name: "Comparar modelos", description: "2 ou 3 modelos parecidos lado a lado: preço, diferenças e para quem é cada um" },
  cupons: { name: "Cupons", description: "os melhores cupons ativos no momento, 1 por loja (precisa de 3 ou mais cupons ativos)" },
};
/** "Variado" não é um modelo: o Studio escolhe o tipo do dia (explicação exibida nas configurações). */
export const VARIADO_DESCRIPTION =
  "o Studio escolhe por você: se for o 1º horário do dia, sai uma Oferta (da KaBuM); nos outros, revezam Comparar lojas, Oferta e Comparar modelos, mudando a cada dia. Nunca vira Cupons.";

/** Modelo no post "comparar modelos" (o 1º é o produto principal do post). */
export interface PostModel {
  slug: string;
  title: string;
  /** nome curto para a arte */
  name: string;
  brand: string | null;
  image: string | null;
  price: number;
  store: string;
  /** 3 diferenças/destaques (IA ou regras) */
  highlights: string[];
  /** "Ideal para ..." */
  idealFor: string;
}

/** Cupom no post "cupons da semana". */
export interface PostCoupon {
  store: { name: string; slug: string; logo: string | null; color: string | null };
  code: string | null;
  title: string;
  discount: string | null;
  expiresAt: string | null;
}

/** Dados próprios de cada tipo de post. */
export interface PostExtra {
  models?: PostModel[];
  coupons?: PostCoupon[];
  /** Reels + Story: o mesmo vídeo sai também como Story (Instagram e Página) */
  alsoStory?: boolean;
  /** quando foi preparado no canal do WhatsApp (extensão do Chrome) */
  whatsappAt?: string;
}

export type Format = "feed" | "story" | "carrossel" | "reels";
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
  auto: { enabled: boolean; minDiscount: number; minPrice: number; slots?: AutoSlot[];
    /** ANTIGO (não é mais usado): dia em que o último horário virava cupons. Hoje "Cupons" é um tipo fixo como os outros. */
    couponDay?: number | null;
    /**
     * Plano da semana (opcional): para cada dia (0–6), uma célula por horário com tipo e formato próprios
     * ou "off" (não posta).
     */
    week?: Record<string, WeekCell[]>; targets?: Target[]; perDay?: number; publish?: boolean; formats?: Format[]; hour?: number };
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
  /**
   * Plano da semana (opcional): para cada dia (0–6), os horários (0–23) de post; cada horário = 1 post
   * (repetir o horário = mais posts naquela hora). Com o plano, days/hour/perDay são ignorados.
   */
  week?: Record<string, number[]>;
  /** horários já disparados ("aaaa-mm-ddThh"), para não repetir */
  runs?: string[];
  /** assuntos já usados (saem da fila e vão para a lista "Já criados"), do mais novo ao mais antigo */
  done?: BlogDone[];
  /** fotos de banco já usadas no blog (URL da foto ou página da foto), para nunca repetir */
  usedPhotos?: string[];
}
export interface BlogDone {
  topic: string;
  /** de onde veio: fila, digitado no "Gerar agora" ou escolhido pela IA */
  origin: "fila" | "manual" | "ia";
  /** pedido em (ISO) */
  at: string;
  /** preenchidos quando o post fica pronto */
  slug?: string;
  title?: string;
}
export const MAX_BLOG_DONE = 100;
export const MAX_USED_PHOTOS = 1500;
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
  /** tipo de post; "variado" alterna oferta, comparar lojas e comparar modelos (o 1º horário do dia é sempre oferta) */
  kind?: PostKind | "variado";
  /** aprovar e publicar sozinho (sem passar pela sua aprovação) */
  publish: boolean;
  /** formato Reels: publicar o mesmo vídeo também como Story ("Reels + Story") */
  story?: boolean;
  /** loja do post deste horário (slug, de STORE_CHOICES); vazio = automático (revezamento de lojas) */
  store?: string;
}
/** Lojas que dá para fixar num horário do automático (slug no site → nome). */
export const STORE_CHOICES: { slug: string; name: string }[] = [
  { slug: "samsung", name: "Samsung" },
  { slug: "kabum", name: "KaBuM!" },
  { slug: "oppo", name: "OPPO" },
  { slug: "adidas", name: "adidas" },
  { slug: "centauro", name: "Centauro" },
  { slug: "fastshop", name: "Fast Shop" },
  { slug: "friopecas", name: "Friopeças" },
  { slug: "motorola", name: "Motorola" },
  { slug: "eudora", name: "Eudora" },
];
export const MAX_AUTO_SLOTS = 8;

/** Célula do plano da semana: tipo (ou "variado"/"off") e formato (vazio = o do horário). */
export interface WeekCell {
  kind: PostKind | "variado" | "off";
  format?: Format;
  /** com format "reels": também no Story */
  story?: boolean;
}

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
  /** Reels + Story: resultado do Story (não impede o Reels) */
  story?: { id?: string; error?: string };
}

export type PostStatus = "rascunho" | "aguardando" | "aprovado" | "agendado" | "publicando" | "publicado" | "descartado" | "erro";

export interface Post {
  id: string;
  brand_id: string;
  origin: "manual" | "auto";
  kind: PostKind;
  extra: PostExtra | null;
  product_ref: string;
  product: SourceProduct;
  format: Format;
  style: StyleKey;
  colors: Colors;
  copy: PostCopy;
  background: string | null;
  status: PostStatus;
  images: string[];
  /** Reels: vídeo MP4 gerado pelo automático (a imagem 1 é a capa) */
  video_url?: string | null;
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
  story: { name: "Story", width: 1080, height: 1920, slides: 1 },
  carrossel: { name: "Carrossel (3 imagens)", width: 1080, height: 1350, slides: 3 },
  reels: { name: "Reels (vídeo animado)", width: 1080, height: 1920, slides: 1 },
};

export const brl = (n: number | null | undefined) =>
  n == null ? "" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");

/** URLs das imagens extras do post (fotos dos modelos, logos das lojas). */
export function extraImageUrls(post: Pick<Post, "kind" | "extra" | "product">): string[] {
  const urls = [
    ...(post.extra?.models ?? []).map((m) => m.image),
    ...(post.kind === "comparar-lojas" ? (post.product.offers ?? []).map((o) => o.store.logo) : []),
    ...(post.extra?.coupons ?? []).map((c) => c.store.logo),
  ];
  return [...new Set(urls.filter((u): u is string => !!u && /^https?:\/\//.test(u)))];
}
