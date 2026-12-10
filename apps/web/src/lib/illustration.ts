/**
 * Ilustração por tipo de produto, usada quando a loja não manda foto (ou a foto não carrega).
 * Ícones Lucide (licença ISC). A subcategoria tem prioridade; depois a principal; senão, um pacote.
 */
import * as L from "lucide-static";
import { getCategories } from "./catalog";

const BY_SLUG: Record<string, keyof typeof L> = {
  // celulares
  smartphones: "Smartphone", "capas-peliculas": "Smartphone", "carregadores-cabos": "Cable", smartwatches: "Watch", "acessorios-celular": "Smartphone", celulares: "Smartphone",
  // informática
  notebooks: "Laptop", computadores: "Computer", monitores: "Monitor", perifericos: "Keyboard", componentes: "HardDrive", impressoras: "Printer", redes: "Router", tablets: "Tablet", informatica: "Laptop",
  // games
  consoles: "Gamepad2", "jogos-games": "Gamepad2", "acessorios-gamer": "Gamepad2", "cadeiras-gamer": "Gamepad2", games: "Gamepad2",
  // tv e áudio
  tvs: "Tv", audio: "Headphones", fones: "Headphones", "acessorios-tv": "Tv", "cameras-drones": "Camera", "tv-audio": "Tv",
  // eletro
  geladeiras: "Refrigerator", "fogoes-fornos": "Microwave", lavadoras: "WashingMachine", "ar-ventilacao": "AirVent", "pecas-eletro": "Wrench", aspiradores: "Fan", purificadores: "Refrigerator", eletrodomesticos: "Refrigerator",
  "cozinha-eletro": "CookingPot", "cuidados-pessoais": "Sparkles", passadoria: "Shirt", eletroportateis: "CookingPot",
  // casa
  moveis: "Sofa", "cama-mesa-banho": "BedDouble", "cozinha-utilidades": "UtensilsCrossed", decoracao: "Flower2", iluminacao: "Lamp", "casa-decoracao": "Sofa",
  // ferramentas
  "ferramentas-eletricas": "Drill", "ferramentas-manuais": "Hammer", medicao: "Ruler", "eletrica-hidraulica": "Plug", "construcao-acabamento": "Paintbrush", "jardim-lazer": "Sun", "epi-seguranca": "HardHat", ferramentas: "Wrench",
  // automotivo
  "motos-equipamentos": "Shield", "pecas-auto": "Car", "pneus-rodas": "Car", "acessorios-auto": "Car", "oleos-fluidos": "Car", automotivo: "Car",
  // moda e calçados
  "moda-infantil": "Shirt", "vestidos-macacoes": "Shirt", "blusas-camisetas": "Shirt", "calcas-shorts-saias": "Shirt", conjuntos: "Shirt", "moda-intima-pijamas": "Shirt", "moda-praia": "Sun", casacos: "Shirt", "acessorios-moda": "ShoppingBag", moda: "Shirt",
  "calcados-infantis": "Footprints", tenis: "Footprints", "sapatos-sociais": "Footprints", "sandalias-chinelos": "Footprints", botas: "Footprints", calcados: "Footprints",
  // esporte
  academia: "Dumbbell", suplementos: "Dumbbell", "futebol-coletivos": "Volleyball", "ciclismo-patins": "Bike", "camping-pesca": "Tent", "lutas-natacao-raquetes": "Volleyball", "esporte-fitness": "Dumbbell",
  // bebês e brinquedos
  colecionaveis: "ToyBrick", bebes: "Baby", brinquedos: "ToyBrick", "bebes-brinquedos": "ToyBrick",
  // beleza e saúde
  perfumes: "SprayCan", maquiagem: "Sparkles", cabelos: "Sparkles", "pele-corpo": "Sparkles", higiene: "Bath", beleza: "Sparkles",
  medicamentos: "Pill", vitaminas: "Pill", "primeiros-socorros": "Pill", ortopedia: "Pill", "bem-estar-intimo": "Pill", saude: "Pill",
  // outros
  livros: "BookOpen", "hqs-mangas": "BookOpen", religiao: "BookOpen", "infantis-juvenis": "BookOpen", "didaticos-tecnicos": "BookOpen", "negocios-autoajuda": "BookOpen", literatura: "BookOpen",
  pet: "PawPrint", caes: "PawPrint", gatos: "PawPrint", "outros-pets": "PawPrint",
  alimentos: "Apple", bebidas: "Wine", "vinhos-e-destilados": "Wine", acessorios: "ShoppingBag", oculos: "Glasses", "bolsas-mochilas": "ShoppingBag", relogios: "Watch", "joias-bijuterias": "Gem", "carteiras-cintos": "Wallet", "bones-chapeus": "Shirt", "flores-presentes": "Flower2", flores: "Flower2", cestas: "Gift", "bebidas-alimentos": "Apple",
};

let byName: Map<string, string> | null = null;

/** SVG (string) da ilustração para uma categoria (nome ou slug). */
export async function illustrationFor(category?: string | null): Promise<string> {
  if (!byName) {
    const cats = await getCategories();
    const parentSlug = new Map(cats.map((c) => [c.id, c.slug]));
    byName = new Map();
    for (const c of cats) {
      const own = BY_SLUG[c.slug] ? c.slug : c.parent_id ? parentSlug.get(c.parent_id) ?? c.slug : c.slug;
      byName.set(c.name, own);
      byName.set(c.slug, own);
    }
  }
  const slug = (category && byName.get(category)) || "";
  const icon = BY_SLUG[slug] ?? "Package";
  return String(L[icon] ?? L.Package);
}
