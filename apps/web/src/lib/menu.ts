/**
 * Curadoria do menu (foco: produtos desejados de lojas e marcas boas, para converter no link de afiliado).
 *  - FEATURED_BRANDS: menu "Marcas", cada uma com cor e chamada próprias (logo em /logos/{slug}.webp);
 *  - MENU_ORDER: ordem das categorias (as que vendem mais e encantam primeiro);
 *  - MENU_HIDDEN_SUBS: subcategorias fora do menu (continuam acessíveis pela página da categoria);
 *  - MENU_GROUPS: categorias principais que entram como "filhas" de outra no menu (Casa e Cozinha).
 */
import type { CategoryNode } from "./catalog";
import { publicDb } from "./db";

export interface FeaturedBrand {
  slug: string;
  name: string;
  tagline: string;
  color: string;
  /** texto da página da marca (SEO) */
  about: string;
  /** pausada (afiliação suspensa): fora do menu, da faixa de marcas e dos links; a página /loja continua com o texto */
  paused?: boolean;
}

const ALL_BRANDS: FeaturedBrand[] = [
  // marcas foco (packages/db/taxonomy/lojas-foco.json): Samsung em 1º (prioridade total, 11/12/2026).
  // OPPO saiu em 16/12/2026 (a Awin nunca mandou feed de produtos). Só aparecem as que têm produtos (getFeaturedBrands).
  { slug: "samsung", name: "Samsung", tagline: "Galaxy, TVs e eletro", color: "#1428a0", about: "Loja oficial Samsung: celulares Galaxy S, Z Flip, Z Fold e A, tablets Galaxy Tab, relógios Galaxy Watch, fones Galaxy Buds, Smart TVs Neo QLED e OLED, monitores e eletrodomésticos Bespoke, direto da fabricante e com garantia oficial." },
  { slug: "kabum", name: "KaBuM!", tagline: "Gamer e tecnologia", color: "#0b4ea2", about: "A KaBuM! é uma das maiores lojas de tecnologia e games do Brasil: notebooks, PCs gamer, periféricos, consoles, celulares e eletrônicos de marcas como Logitech, Redragon, HyperX, Samsung e Lenovo." },
  { slug: "adidas", name: "adidas", tagline: "Tênis, chuteiras e roupas", color: "#000000", about: "Loja oficial adidas: tênis icônicos como Samba, Gazelle, Campus e Superstar, tênis de corrida Ultraboost e Adizero, chuteiras, camisas de time e roupas esportivas." },
  { slug: "lego", name: "LEGO", tagline: "Brinquedos e presentes", color: "#d01012", about: "Loja oficial LEGO: sets de Star Wars, Harry Potter, Technic, City, Icons, Friends e Botanicals para crianças e adultos, ótimos para presentear." },
  { slug: "nike", name: "Nike", tagline: "Tênis e roupas esportivas", color: "#111111", about: "Loja oficial Nike: tênis Air Max, Air Force 1, Dunk, Jordan e Pegasus, chuteiras, camisas da Seleção Brasileira e de clubes, roupas de treino e acessórios." },
  { slug: "centauro", name: "Centauro", tagline: "Esporte e tênis de marca", color: "#d71920", about: "A Centauro é a maior rede de artigos esportivos do Brasil: tênis de corrida e casual de Nike, adidas, Mizuno, Asics e Olympikus, roupas de treino, chuteiras e equipamentos." },
  { slug: "fastshop", paused: true /* 12/12/2026: Awin PJ em análise; ver migração fastshop_pausa */, name: "Fast Shop", tagline: "Eletro, TVs e smartphones", color: "#e30613", about: "A Fast Shop vende eletrodomésticos, eletroportáteis, TVs, smartphones e notebooks de marcas premium como Apple, Samsung, LG, Brastemp e Electrolux." },
  { slug: "motorola", name: "Motorola", tagline: "Celulares direto da marca", color: "#0c0c0c", about: "Loja oficial Motorola: smartphones Moto G, Edge e Razr, fones e acessórios, direto da fabricante e com garantia oficial." },
  { slug: "consul", name: "Consul", tagline: "Geladeiras e lavadoras", color: "#00843d", about: "Loja oficial Consul: geladeiras frost free, lavadoras, lava e seca, fogões, micro-ondas, ar-condicionado e eletroportáteis direto da fabricante, com garantia oficial." },
  { slug: "friopecas", name: "Friopeças", tagline: "Ar-condicionado e eletro", color: "#0b4a8f", about: "A Friopeças é especialista em ar-condicionado split e inverter, eletrodomésticos, eletroportáteis e climatização, com marcas como LG, Samsung, Midea, Gree e Electrolux." },
  { slug: "dafiti", name: "Dafiti", tagline: "Moda e calçados", color: "#1a1a1a", about: "A Dafiti é uma das maiores lojas de moda online do Brasil: roupas, calçados, bolsas e acessórios femininos e masculinos de centenas de marcas." },
  { slug: "c-a", name: "C&A", tagline: "Moda para toda a família", color: "#e2001a", about: "A C&A vende moda feminina, masculina e infantil, roupas íntimas, calçados, acessórios e beleza, com coleções e collabs que mudam toda semana." },
  { slug: "natura", name: "Natura", tagline: "Perfumes e cuidados", color: "#f08a00", about: "Loja oficial Natura: perfumes como Essencial, Kaiak e Luna, maquiagem, hidratantes Tododia e Ekos, cuidados com cabelo e kits de presente." },
  { slug: "oboticario", name: "O Boticário", tagline: "Perfumes e maquiagem", color: "#005a3c", about: "Loja oficial O Boticário: perfumes Malbec, Lily, Egeo e Floratta, maquiagem Make B., cuidados com a pele e kits para presentear." },
  { slug: "eudora", name: "Eudora", tagline: "Perfumes e kits presente", color: "#4b1f7a", about: "Loja oficial Eudora: perfumes femininos e masculinos, maquiagem, cuidados com cabelo e corpo e kits de presente." },
  { slug: "perfumaria-sumire", name: "Sumirê", tagline: "Perfumes importados", color: "#c2185b", about: "A Perfumaria Sumirê reúne perfumes importados e nacionais, maquiagem, dermocosméticos e cuidados com cabelo de grandes marcas." },
  { slug: "livrarias-curitiba", name: "Livrarias Curitiba", tagline: "Livros e mangás", color: "#0a548b", about: "As Livrarias Curitiba vendem livros de todos os gêneros, best-sellers, mangás, HQs, livros infantis e didáticos." },
  { slug: "funko", name: "Funko", tagline: "Colecionáveis", color: "#0a67e8", about: "Loja oficial Funko: bonecos Funko Pop! de filmes, séries, games e animes, colecionáveis e edições especiais." },
  { slug: "giuliana-flores", name: "Giuliana Flores", tagline: "Flores, cestas e presentes", color: "#2e7d32", about: "A Giuliana Flores entrega flores, buquês, orquídeas, cestas de café da manhã, chocolates, vinhos e presentes para datas especiais em todo o Brasil." },
  { slug: "olympikus", name: "Olympikus", tagline: "Tênis de corrida", color: "#f05a22", about: "Loja oficial Olympikus: tênis de corrida e treino como Corre, Ultraleve e Proof, roupas esportivas e acessórios da maior marca esportiva brasileira." },
  { slug: "jbl", name: "JBL", tagline: "Fones e caixas de som", color: "#ff3300", about: "Loja oficial JBL: caixas de som Bluetooth Flip, Charge, Go e Boombox, PartyBox, fones sem fio Tune, Live e Tour, soundbars e headsets gamer Quantum, com garantia oficial." },
  { slug: "asics", name: "ASICS", tagline: "Tênis de corrida", color: "#001e62", about: "Loja oficial ASICS: tênis de corrida Gel-Nimbus, Gel-Kayano, Novablast, Gel-Cumulus e Superblast, tênis casuais, roupas e acessórios esportivos." },
  { slug: "beleza-na-web", name: "Beleza na Web", tagline: "Cabelo, perfumes e make", color: "#000000", about: "A Beleza na Web é uma das maiores lojas de beleza do Brasil: perfumes importados, tratamentos para cabelo de Kérastase, Wella e L’Oréal Professionnel, maquiagem, dermocosméticos e secadores e chapinhas." },
  { slug: "cobasi", name: "Cobasi", tagline: "Pet shop", color: "#0059a8", about: "A Cobasi é uma das maiores redes de pet shop do Brasil: ração, petiscos, brinquedos, camas, coleiras e farmácia veterinária para cães, gatos, aves e peixes." },
  { slug: "puma", name: "PUMA", tagline: "Tênis e moda esportiva", color: "#1d1d1b", about: "Loja oficial PUMA: tênis casuais e de corrida como Suede, Palermo, Speedcat e Deviate Nitro, chuteiras, camisas de time, roupas e acessórios esportivos." },
  { slug: "riachuelo", name: "Riachuelo", tagline: "Moda e casa", color: "#1f2d2a", about: "A Riachuelo vende moda feminina, masculina e infantil, moda íntima, calçados, acessórios e artigos para casa, com coleções e collabs que mudam toda semana." },
  { slug: "decathlon", name: "Decathlon", tagline: "Artigos esportivos", color: "#0082c3", about: "A Decathlon vende artigos para mais de 60 esportes: bicicletas, camping e trilha, fitness e musculação, natação, corrida, futebol e roupas esportivas com ótimo custo-benefício." },
  { slug: "technos", name: "Technos", tagline: "Relógios", color: "#0f2a44", about: "Loja oficial Technos: relógios masculinos e femininos analógicos e digitais, smartwatches e relógios de presente, da maior marca de relógios do Brasil." },
  { slug: "mobly-awin", name: "Mobly", tagline: "Móveis e decoração", color: "#f26522", about: "A Mobly vende móveis, sofás, mesas, cadeiras, colchões e decoração online, com entrega para todo o Brasil." },
];

export const MENU_ORDER = [
  // desejo + cliques (revisão de 10/12/2026): tecnologia e eletro, beleza/moda/calçados/acessórios, Pet cedo
  "celulares", "informatica", "games", "tv-audio", "eletrodomesticos", "eletroportateis", "beleza", "moda", "calcados", "acessorios",
  "pet", "livros", "casa-decoracao", "bebes-brinquedos", "flores-presentes", "vinhos-e-destilados", "esporte-fitness", "ferramentas",
  "automotivo", "saude",
];

export const MENU_HIDDEN_SUBS = new Set([
  "casa-decoracao/cama-mesa-banho", // jogo de cama
  "casa-decoracao/moveis", // cadeira, balcão
  "eletrodomesticos/pecas-eletro", // peças de reposição
  "automotivo/pecas-auto", // peças de moto e carro
]);

/** Categorias principais que entram como "filhas" de outra no menu. Vazio: cada uma aparece uma vez só
 *  (Casa e Decoração não repete mais Eletrodomésticos e Eletroportáteis). */
export const MENU_GROUPS: Record<string, { label: string; include: string[] }> = {};

export interface MenuNode extends CategoryNode {
  label: string;
}

/** Aplica ordem, recortes e grupos sobre a árvore de categorias. */
export function curateMenu(tree: CategoryNode[]): MenuNode[] {
  const bySlug = new Map(tree.map((c) => [c.slug, c]));
  const rank = (slug: string) => {
    const i = MENU_ORDER.indexOf(slug);
    return i < 0 ? 999 : i;
  };
  return tree
    .map((c) => {
      const group = MENU_GROUPS[c.slug];
      const extra = (group?.include ?? []).map((s) => bySlug.get(s)).filter((x): x is CategoryNode => !!x);
      return {
        ...c,
        label: group?.label ?? c.name,
        children: [...extra, ...c.children.filter((s) => !MENU_HIDDEN_SUBS.has(s.path))],
      };
    })
    .sort((a, b) => rank(a.slug) - rank(b.slug));
}

/** Lojas que são a própria marca (selo "Loja oficial" no card): nomes como em products.store_names. */
export const OFFICIAL_STORES = new Set([
  "Samsung", "adidas", "Motorola", "Natura", "oBoticario", "Eudora", "FUNKO", "Consul", "LEGO", "Lego", "Lenovo", "OPPO", "JBL", "Nike", "PUMA", "Technos", "ASICS", "Panasonic",
  "Olympikus", "Malwee", "Brinox", "NutriBullet", "Itatiaia", "Hunter Fan", "PCYES",
]);

export const FEATURED_BRANDS = ALL_BRANDS.filter((b) => !b.paused);

let liveCache: { at: number; slugs: Set<string> } | null = null;
/**
 * Regra (16/12/2026): marca em destaque só aparece (menu, /marcas, 404, llms.txt, app, "outras marcas")
 * se a loja estiver ativa e com produtos (`stores.has_products`, atualizado em refresh_home_curation).
 * Loja aprovada sem feed (ex.: Puma, Decathlon) fica na lista e entra sozinha quando os produtos chegarem.
 * 1 consulta pequena a cada 30 min por isolate; se o banco falhar, usa a última lista (ou todas).
 */
export async function getFeaturedBrands(): Promise<FeaturedBrand[]> {
  if (!liveCache || Date.now() - liveCache.at > 30 * 60_000) {
    const db = publicDb();
    if (db) {
      const { data, error } = await db.from("stores").select("slug").eq("is_active", true).eq("has_products", true).in("slug", FEATURED_BRANDS.map((b) => b.slug));
      if (!error && data) liveCache = { at: Date.now(), slugs: new Set((data as { slug: string }[]).map((r) => r.slug)) };
      else console.error("[featured-brands]", error?.message || error?.code);
    }
  }
  const live = liveCache?.slugs;
  return live ? FEATURED_BRANDS.filter((b) => live.has(b.slug)) : FEATURED_BRANDS;
}

export const featuredBrand = (slug: string) => ALL_BRANDS.find((b) => b.slug === slug) ?? null;

const slugOf = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Marca em destaque pelo nome da loja (como em products.store_names: "Kabum", "Fastshop", "C&A"...). */
export const brandByStoreName = (name: string) => {
  const k = slugOf(name);
  return FEATURED_BRANDS.find((b) => b.slug === k || b.slug.startsWith(`${k}-`)) ?? null;
};
