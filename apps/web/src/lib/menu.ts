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
}

export const FEATURED_BRANDS: FeaturedBrand[] = [
  { slug: "kabum", name: "KaBuM!", tagline: "Gamer e tecnologia", color: "#0b4ea2" },
  { slug: "adidas", name: "adidas", tagline: "Tênis, chuteiras e roupas", color: "#000000" },
  { slug: "centauro", name: "Centauro", tagline: "Esporte e tênis de marca", color: "#d71920" },
  { slug: "fastshop", name: "Fast Shop", tagline: "Eletro, TVs e smartphones", color: "#e30613" },
  { slug: "motorola", name: "Motorola", tagline: "Celulares direto da marca", color: "#0c0c0c" },
  { slug: "dafiti", name: "Dafiti", tagline: "Moda e calçados", color: "#1a1a1a" },
  { slug: "natura", name: "Natura", tagline: "Perfumes e cuidados", color: "#f08a00" },
  { slug: "oboticario", name: "O Boticário", tagline: "Perfumes e maquiagem", color: "#005a3c" },
  { slug: "eudora", name: "Eudora", tagline: "Perfumes e kits presente", color: "#4b1f7a" },
  { slug: "perfumaria-sumire", name: "Sumirê", tagline: "Perfumes importados", color: "#c2185b" },
  { slug: "funko", name: "Funko", tagline: "Colecionáveis", color: "#0a67e8" },
  { slug: "livrarias-curitiba", name: "Livrarias Curitiba", tagline: "Livros e mangás", color: "#0a548b" },
];

export const MENU_ORDER = [
  "celulares", "informatica", "games", "tv-audio", "eletroportateis", "eletrodomesticos", "beleza", "calcados",
  "moda", "esporte-fitness", "casa-decoracao", "livros", "bebes-brinquedos", "ferramentas", "automotivo", "saude", "pet",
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
