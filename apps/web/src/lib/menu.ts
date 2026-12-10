/**
 * Curadoria do menu (foco: produtos desejados de lojas e marcas boas, para converter no link de afiliado).
 *  - FEATURED_BRANDS: menu "Marcas", cada uma com cor e chamada próprias (logo em /logos/{slug}.webp);
 *  - MENU_ORDER: ordem das categorias (as que vendem mais e encantam primeiro);
 *  - MENU_HIDDEN_SUBS: subcategorias fora do menu (continuam acessíveis pela página da categoria);
 *  - MENU_GROUPS: categorias principais que entram como "filhas" de outra no menu (Casa e Cozinha).
 */
import type { CategoryNode } from "./catalog";

export interface FeaturedBrand {
  slug: string;
  name: string;
  tagline: string;
  color: string;
  /** texto da página da marca (SEO) */
  about: string;
}

export const FEATURED_BRANDS: FeaturedBrand[] = [
  { slug: "kabum", name: "KaBuM!", tagline: "Gamer e tecnologia", color: "#0b4ea2", about: "A KaBuM! é uma das maiores lojas de tecnologia e games do Brasil: notebooks, PCs gamer, periféricos, consoles, celulares e eletrônicos de marcas como Logitech, Redragon, HyperX, Samsung e Lenovo." },
  { slug: "adidas", name: "adidas", tagline: "Tênis, chuteiras e roupas", color: "#000000", about: "Loja oficial adidas: tênis icônicos como Samba, Gazelle, Campus e Superstar, tênis de corrida Ultraboost e Adizero, chuteiras, camisas de time e roupas esportivas." },
  { slug: "lego", name: "LEGO", tagline: "Brinquedos e presentes", color: "#d01012", about: "Loja oficial LEGO: sets de Star Wars, Harry Potter, Technic, City, Icons, Friends e Botanicals para crianças e adultos, ótimos para presentear." },
  { slug: "centauro", name: "Centauro", tagline: "Esporte e tênis de marca", color: "#d71920", about: "A Centauro é a maior rede de artigos esportivos do Brasil: tênis de corrida e casual de Nike, adidas, Mizuno, Asics e Olympikus, roupas de treino, chuteiras e equipamentos." },
  { slug: "fastshop", name: "Fast Shop", tagline: "Eletro, TVs e smartphones", color: "#e30613", about: "A Fast Shop vende eletrodomésticos, eletroportáteis, TVs, smartphones e notebooks de marcas premium como Apple, Samsung, LG, Brastemp e Electrolux." },
  { slug: "motorola", name: "Motorola", tagline: "Celulares direto da marca", color: "#0c0c0c", about: "Loja oficial Motorola: smartphones Moto G, Edge e Razr, fones e acessórios, direto da fabricante e com garantia oficial." },
  { slug: "dafiti", name: "Dafiti", tagline: "Moda e calçados", color: "#1a1a1a", about: "A Dafiti é uma das maiores lojas de moda online do Brasil: roupas, calçados, bolsas e acessórios femininos e masculinos de centenas de marcas." },
  { slug: "natura", name: "Natura", tagline: "Perfumes e cuidados", color: "#f08a00", about: "Loja oficial Natura: perfumes como Essencial, Kaiak e Luna, maquiagem, hidratantes Tododia e Ekos, cuidados com cabelo e kits de presente." },
  { slug: "oboticario", name: "O Boticário", tagline: "Perfumes e maquiagem", color: "#005a3c", about: "Loja oficial O Boticário: perfumes Malbec, Lily, Egeo e Floratta, maquiagem Make B., cuidados com a pele e kits para presentear." },
  { slug: "eudora", name: "Eudora", tagline: "Perfumes e kits presente", color: "#4b1f7a", about: "Loja oficial Eudora: perfumes femininos e masculinos, maquiagem, cuidados com cabelo e corpo e kits de presente." },
  { slug: "perfumaria-sumire", name: "Sumirê", tagline: "Perfumes importados", color: "#c2185b", about: "A Perfumaria Sumirê reúne perfumes importados e nacionais, maquiagem, dermocosméticos e cuidados com cabelo de grandes marcas." },
  { slug: "funko", name: "Funko", tagline: "Colecionáveis", color: "#0a67e8", about: "Loja oficial Funko: bonecos Funko Pop! de filmes, séries, games e animes, colecionáveis e edições especiais." },
  { slug: "livrarias-curitiba", name: "Livrarias Curitiba", tagline: "Livros e mangás", color: "#0a548b", about: "As Livrarias Curitiba vendem livros de todos os gêneros, best-sellers, mangás, HQs, livros infantis e didáticos." },
];

export const MENU_ORDER = [
  // pedido do dono: tecnologia → eletro → livros → perfumes → moda, depois o resto pelos cliques
  "celulares", "informatica", "games", "tv-audio", "eletrodomesticos", "eletroportateis", "livros", "beleza", "moda",
  "calcados", "esporte-fitness", "bebes-brinquedos", "vinhos-e-destilados", "casa-decoracao", "ferramentas", "automotivo", "saude", "pet",
];

export const MENU_HIDDEN_SUBS = new Set([
  "casa-decoracao/cama-mesa-banho", // jogo de cama
  "casa-decoracao/moveis", // cadeira, balcão
  "eletrodomesticos/pecas-eletro", // peças de reposição
]);

/** No menu, "Casa e Decoração" vira "Casa e Cozinha" com eletrodomésticos e eletroportáteis primeiro. */
export const MENU_GROUPS: Record<string, { label: string; include: string[] }> = {
  "casa-decoracao": { label: "Casa e Cozinha", include: ["eletrodomesticos", "eletroportateis"] },
};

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
  "adidas", "Motorola", "Natura", "oBoticario", "Eudora", "FUNKO", "Consul", "LEGO", "Lego", "Lenovo", "OPPO", "Panasonic",
  "Olympikus", "Malwee", "Brinox", "NutriBullet", "Itatiaia", "Hunter Fan", "PCYES",
]);

export const featuredBrand = (slug: string) => FEATURED_BRANDS.find((b) => b.slug === slug) ?? null;
