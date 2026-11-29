/**
 * Atributos (filtros) por categoria — gera attributes.json.
 *   node packages/db/taxonomy/attributes.mjs
 *
 * Cada atributo: { key, label, categories: [slugs], options: [[valor exibido, regex]] }.
 *  - A regex é um trecho (sem barra invertida) aplicado ao título normalizado (minúsculas, sem acento),
 *    com limite de palavra nas pontas. Vale a PRIMEIRA opção que casar, na ordem da lista.
 *  - Atributo de uma principal vale para todas as subcategorias; a subcategoria pode redefinir a mesma key.
 *  - A ordem dos atributos é a ordem dos filtros na tela (os 3 primeiros são os principais).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const opts = (list) => list.map(([v, re]) => [v, re ?? v.toLowerCase()]);
const nums = (values, tpl, label = (n) => String(n)) => values.map((n) => [label(n), tpl.replaceAll("{n}", String(n))]);

// ---------- Listas reutilizadas ----------
const CORES = opts([
  ["Preto", "pret[oa]s?|black|onix"],
  ["Branco", "branc[oa]s?|white"],
  ["Off-white", "off[- ]?white|cru|creme|marfim|perola|gelo"],
  ["Cinza", "cinza|chumbo|grafite|mescla|cinza claro|cinza escuro|prata velho"],
  ["Azul", "azul|marinho|navy|jeans|indigo|turquesa|petroleo"],
  ["Verde", "verde|militar|oliva|menta|musgo|esmeralda"],
  ["Vermelho", "vermelh[oa]s?|red"],
  ["Rosa", "rosa|pink|rose|salmao|fucsia|pessego"],
  ["Roxo", "roxo|roxa|lilas|violeta|uva|lavanda"],
  ["Amarelo", "amarel[oa]s?|mostarda"],
  ["Laranja", "laranja|coral|terracota|ferrugem|tangerina"],
  ["Bege", "bege|nude|areia|kaki|caqui|camel|fendi|palha"],
  ["Marrom", "marrom|cafe|chocolate|tabaco|conhaque|caramelo|castanho|whisky|nogal|avela|freijo|carvalho|imbuia|amendoa|cumaru|nature"],
  ["Vinho", "vinho|bordo|marsala"],
  ["Dourado", "dourad[oa]|ouro|gold|bronze|cobre"],
  ["Prata", "prata|prateado|silver|inox|cromado"],
  ["Estampado", "estampad[oa]s?|floral|xadrez|listrad[oa]|poa|animal print|tie dye|camuflad[oa]"],
  ["Colorido", "colorid[oa]s?|multicolor|sortid[oa]s?|arco[- ]iris"],
]);

const GENERO = opts([
  ["Feminino", "feminin[oa]s?|mulher|women|ladies|fem"],
  ["Masculino", "masculin[oa]s?|homem|men|masc"],
  ["Unissex", "unissex|unisex"],
  ["Infantil", "infantil|infantis|menin[oa]s?|kids|juvenil|bebe|baby"],
]);

const TAMANHO_ROUPA = opts([
  ["PP", "pp$|tam(anho)? pp|xs$"],
  ["P", "p$|tam(anho)? p|s$|pequeno$"],
  ["M", "m$|tam(anho)? m|medio$"],
  ["G", "g$|tam(anho)? g|l$|grande$"],
  ["GG", "gg$|tam(anho)? gg|xl$"],
  ["XG", "xg$|eg$|xxl$|g1$|tam(anho)? xg"],
  ["XGG", "xgg$|egg$|xxg$|g2$|xxxl$|3xl$"],
  ["G3+", "g3$|g4$|g5$|exg$|exgg$|4xl$|5xl$|plus size"],
  ["Tamanho único", "tamanho unico|tam unico|unico$|u$"],
  ["34", "34$"], ["36", "36$"], ["38", "38$"], ["40", "40$"], ["42", "42$"], ["44", "44$"], ["46", "46$"], ["48", "48$"], ["50+", "5[0-6]$"],
]);

const TAMANHO_INFANTIL = [
  ["RN", "rn$|recem[- ]nascido"],
  ["P (bebê)", "p$|0[- ]3 meses|3 meses"],
  ["M (bebê)", "m$|3[- ]6 meses|6 meses"],
  ["G (bebê)", "g$|6[- ]9 meses|9 meses|gg$|12 meses"],
  ...nums([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16], "0?{n}$|{n} anos$|tam(anho)? 0?{n}", (n) => `${n}`),
];

const NUMERACAO = nums([16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46], "{n}( - [a-z ]+)?$|tam(anho)? {n}|numero {n}|n {n}|{n}/{n}");

const VOLTAGEM = opts([
  ["Bivolt", "bivolt|110[ /-]?220 ?v?|127[ /-]?220 ?v?"],
  ["127V (110V)", "110 ?v|127 ?v|110 volts|127 volts"],
  ["220V", "220 ?v|230 ?v|220 volts"],
  ["A bateria", "a bateria|sem fio|bateria [0-9]+ ?v|[0-9]+ ?v (max|lithium|li-?ion)|li-?ion"],
]);

const MARCAS = {
  celular: ["Samsung", "Motorola", "Xiaomi", "Apple", "Realme", "Honor", "Asus", "Nokia", "Positivo", "Multilaser", "LG", "Infinix", "Tecno", "OnePlus"],
  informatica: ["Dell", "Lenovo", "Asus", "Acer", "HP", "Apple", "Samsung", "Positivo", "LG", "AOC", "Philips", "Gigabyte", "MSI", "Logitech", "Redragon", "HyperX", "Razer", "Corsair", "Kingston", "Western Digital", "Seagate", "Multilaser", "Intelbras", "TP-Link", "PCYES", "Neologic", "Ryvel", "Epson", "Canon", "Brother"],
  eletro: ["Brastemp", "Consul", "Electrolux", "Samsung", "LG", "Midea", "Philco", "Panasonic", "Fischer", "Atlas", "Dako", "Esmaltec", "Continental", "Gree", "Elgin", "Springer", "Komeco", "Agratto", "TCL", "Britânia", "Mondial", "Arno", "Oster", "Philips Walita", "Black+Decker", "Cadence", "Nutribullet", "Dyson", "iRobot", "WAP", "Ventisol", "Hunter", "Tramontina", "Electrolux"],
  ferramentas: ["Bosch", "Makita", "DeWalt", "Stanley", "Black+Decker", "Vonder", "Tramontina", "WAP", "Worker", "Starrett", "Mitutoyo", "Digimess", "Beta", "Gedore", "Sparta", "Irwin", "Skil", "Einhell", "MTX", "Kala", "Tramontina Pro", "Testo", "Fluke", "Minipa", "Insize", "Belzer", "Robust", "Schulz", "Tekna", "Truper", "Vulcan", "Lynus", "SKF"],
  moda: ["Malwee", "Rovitex", "Up Baby", "Três e Já", "Select", "Aeropostale", "Hering", "Colcci", "Lacoste", "Tommy Hilfiger", "Calvin Klein", "Levi's", "Nike", "Adidas", "Puma", "Fila", "Under Armour", "Kyly", "Brandili", "Marisol", "Tip Top", "Carter's", "Lilica Ripilica", "Tigor", "Hering Kids", "Liquido", "Esbelt", "Camisaria Colombo", "Iodice", "Lupo", "Mash", "Zorba", "Scala", "Trifil", "Hope", "Duloren", "Valisere"],
  calcados: ["Nike", "Adidas", "Olympikus", "Mizuno", "Asics", "Fila", "Puma", "Vans", "Converse", "New Balance", "Under Armour", "Penalty", "Umbro", "Topper", "Vizzano", "Moleca", "Beira Rio", "Modare", "Usaflex", "Piccadilly", "Ramarim", "Dakota", "Azaleia", "Pegada", "Ferracini", "Democrata", "Kidy", "Bibi", "Klin", "Pampili", "On Running", "Hoka", "Havaianas", "Ipanema", "Grendene", "Rider", "Crocs", "Boaonda", "Molekinha", "Molekinho", "Actvitta", "Bottero", "Kildare", "Mississipi", "Comfortflex"],
  brinquedos: ["Mattel", "Hasbro", "Estrela", "Candide", "Fun", "Sunny", "Toyng", "Multikids", "Lego", "Spin Master", "Funko", "Bandai", "Fisher-Price", "Hot Wheels", "Barbie", "Our Generation", "Magic Mixies", "Baby Alive", "Nerf", "Polly", "Monster High", "Pura Diversão", "Cotiplás", "Bandeirante", "Xalingo", "Homeplay", "Elka", "Roma"],
  beleza: ["Natura", "O Boticário", "Eudora", "Avon", "L'Oréal", "Nivea", "Dove", "Neutrogena", "La Roche-Posay", "Vichy", "CeraVe", "Eucerin", "Johnson's", "Granado", "Pantene", "Elseve", "Seda", "TRESemmé", "Kérastase", "Wella", "Amakha Paris", "Adidas", "Rexona", "Monange", "Garnier", "Bioderma", "Avène", "Dermacyd", "Episol", "Sundown", "Colgate", "Oral-B", "Sensodyne", "Gillette", "Always", "Intimus", "Carolina Herrera", "Paco Rabanne", "Calvin Klein", "Lancôme", "Dior", "Chanel", "Antonio Banderas", "Azzaro", "Hugo Boss", "Jean Paul Gaultier", "Ralph Lauren", "Mahogany", "Jequiti", "Phebo"],
  moto: ["LS2", "Norisk", "Pro Tork", "X11", "Texx", "Shoei", "AGV", "MT", "Bieffe", "EBF", "Alpinestars", "ASW", "HJC", "KYT", "Givi", "Fly", "Peels", "Sol", "Race Tech", "Riffel", "Tutto", "HLX", "Forza", "Smart", "Tomate"],
  casa: ["Tramontina", "Brinox", "Oxford", "Rochedo", "Panelux", "MTA", "Coza", "Le Creuset", "Ceraflame", "Electrolux", "Germer", "Nadir", "Ruvolo", "Haus Concept", "Wolff", "Lyor", "Buddemeyer", "Santista", "Artex", "Altenburg", "Teka", "Karsten", "Döhler", "Trussardi", "Sultan", "Camesa", "Carraro", "Kappesberg", "Madesa", "Poliman", "Henn", "Itatiaia", "Bertolini", "Politorno", "Lenny Niemeyer"],
  esporte: ["Penalty", "Umbro", "Topper", "Nike", "Adidas", "Kanxa", "Mikasa", "Wilson", "Spalding", "Puma", "Speedo", "Hammerhead", "Mormaii", "Realtex", "Poker", "Vollo", "Yins", "Lance Livre", "Pangue", "Convoy", "MB Fit", "Growth", "Max Titanium", "Integralmedica", "Probiótica", "Dux Nutrition", "Black Skull"],
};
const marca = (list) => list.map((m) => [m, m.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[+]/g, " ?(and|&|[+])? ?").replace(/'/g, "'?").replace(/-/g, "[- ]?").replace(/[.]/g, "[.]?")]);

const FRANQUIAS = opts([
  ["Marvel", "marvel|homem[- ]aranha|spider[- ]?man|vingadores|avengers|x[- ]men|wolverine|deadpool|hulk|thor|homem de ferro|iron man|capitao america|pantera negra"],
  ["DC", "dc comics|batman|superman|mulher[- ]maravilha|flash|coringa|liga da justica|aquaman"],
  ["Star Wars", "star wars|mandalorian|grogu|darth|stormtrooper"],
  ["Disney", "disney|mickey|minnie|frozen|stitch|toy story|princesa|moana|pixar|encanto"],
  ["Harry Potter", "harry potter|hogwarts"],
  ["Pokémon", "pokemon|pikachu"],
  ["Dragon Ball", "dragon ball|goku"],
  ["One Piece", "one piece|luffy"],
  ["Naruto", "naruto|boruto"],
  ["Animes", "jujutsu|demon slayer|attack on titan|ataque dos titas|my hero|chainsaw|bleach|hunter x hunter|spy x family|jojo"],
  ["Super Mario", "super mario|mario bros|mario galaxy|yoshi|luigi"],
  ["Sonic", "sonic"],
  ["Minecraft", "minecraft"],
  ["Barbie", "barbie"],
  ["Hot Wheels", "hot wheels"],
  ["Patrulha Canina", "patrulha canina|paw patrol"],
  ["Peppa Pig", "peppa"],
  ["Stranger Things", "stranger things"],
]);

// ---------- Atributos ----------
const attributes = [
  // Celulares
  { key: "armazenamento", label: "Armazenamento", categories: ["smartphones", "tablets"],
    options: [...nums([1024], "1 ?tb", () => "1 TB"), ...nums([512, 256, 128, 64, 32], "{n} ?gb", (n) => `${n} GB`)] },
  { key: "memoria_ram", label: "Memória RAM", categories: ["smartphones", "tablets"],
    options: nums([16, 12, 8, 6, 4, 3, 2], "{n} ?gb (de )?(ram|memoria)|ram {n} ?gb|memoria {n} ?gb|{n} ?gb ram", (n) => `${n} GB`) },
  { key: "rede", label: "Conexão", categories: ["smartphones", "tablets"], options: opts([["5G", "5g"], ["4G", "4g"]]) },
  { key: "tela_celular", label: "Tamanho da tela", categories: ["smartphones"],
    options: opts([["Até 6,4\"", "[4-5][.,][0-9]+|6[.,][0-4][0-9]?"], ["6,5\" a 6,7\"", "6[.,][5-7][0-9]?"], ["6,8\" ou mais", "6[.,][89][0-9]?|7[.,][0-9]+"]]) },
  { key: "marca", label: "Marca", categories: ["celulares"], options: marca(MARCAS.celular).map(([v, re]) => [v, v === "Samsung" ? "samsung|galaxy" : v === "Motorola" ? "motorola|moto (g|e|edge)" : v === "Xiaomi" ? "xiaomi|redmi|poco" : v === "Apple" ? "apple|iphone|ipad" : re]) },

  // Informática
  { key: "processador", label: "Processador", categories: ["computadores", "notebooks"],
    options: opts([
      ["Intel Core i9", "i9|core i9"], ["Intel Core i7", "i7|core i7"], ["Intel Core i5", "i5|core i5"], ["Intel Core i3", "i3|core i3"],
      ["Intel Core Ultra", "core ultra"], ["AMD Ryzen 9", "ryzen 9"], ["AMD Ryzen 7", "ryzen 7"], ["AMD Ryzen 5", "ryzen 5"], ["AMD Ryzen 3", "ryzen 3"],
      ["Intel Celeron/Pentium", "celeron|pentium"], ["Apple M", "apple m[1-4]|chip m[1-4]"],
    ]) },
  { key: "memoria_ram", label: "Memória RAM", categories: ["computadores", "notebooks"],
    options: nums([128, 64, 32, 16, 8, 4], "{n} ?gb( ddr[345]| ram| [0-9]{4} ?mhz)|ram {n} ?gb|memoria {n} ?gb|{n} ?gb", (n) => `${n} GB`) },
  { key: "armazenamento", label: "Armazenamento (SSD)", categories: ["computadores", "notebooks"],
    options: [
      ["2 TB", "ssd( nvme| m[.]?2| sata)? ?2 ?tb|2 ?tb (ssd|nvme)"],
      ["1 TB", "ssd( nvme| m[.]?2| sata)? ?1 ?tb|1 ?tb (ssd|nvme)"],
      ...nums([512, 500, 480, 256, 240, 128, 120], "ssd( nvme| m[.]?2| sata)? ?{n} ?gb|{n} ?gb (ssd|nvme)", (n) => `${n} GB`),
    ] },
  { key: "placa_video", label: "Placa de vídeo", categories: ["computadores", "notebooks", "componentes"],
    options: [
      ...["5090", "5080", "5070", "5060", "5050", "4090", "4080", "4070", "4060", "3070", "3060", "3050", "2060"].map((n) => [`RTX ${n}`, `rtx ${n}( ti)?`]),
      ...["1660", "1650"].map((n) => [`GTX ${n}`, `gtx ${n}`]),
      ...["7800", "7700", "7600", "6750", "6700", "6650", "6600", "6500", "580", "550"].map((n) => [`RX ${n}`, `rx ${n}( xt)?`]),
      ["Integrada", "integrad[oa]|vega [0-9]+|uhd graphics|iris|radeon graphics"],
    ] },
  { key: "tela_monitor", label: "Tamanho da tela", categories: ["monitores", "notebooks"],
    options: opts([["Até 21\"", "1[4-9]([.,][0-9])? ?(\"|pol|polegadas|'')|2[01]([.,][0-9])? ?(\"|pol|polegadas|'')"], ["22\" a 24\"", "2[2-4]([.,][0-9])? ?(\"|pol|polegadas|'')"], ["25\" a 27\"", "2[5-7]([.,][0-9])? ?(\"|pol|polegadas|'')"], ["28\" ou mais", "(2[89]|3[0-9]|4[0-9])([.,][0-9])? ?(\"|pol|polegadas|'')"]]) },
  { key: "taxa", label: "Taxa de atualização", categories: ["monitores"], options: nums([240, 180, 165, 144, 120, 100, 75, 60], "{n} ?hz", (n) => `${n} Hz`) },
  { key: "resolucao", label: "Resolução", categories: ["monitores", "tvs"],
    options: opts([["8K", "8k"], ["4K", "4k|uhd|3840"], ["QHD / 2K", "2k|qhd|1440p|2560"], ["Full HD", "full ?hd|fhd|1080p?|1920"], ["HD", "hd|720p|1366"]]) },
  { key: "marca", label: "Marca", categories: ["informatica"], options: marca(MARCAS.informatica) },

  // TV
  { key: "tela_tv", label: "Tamanho da tela", categories: ["tvs"],
    options: nums([32, 40, 43, 50, 55, 58, 60, 65, 70, 75, 85, 98], "{n} ?(\"|pol|polegadas|'')|tv {n}|tv led {n}", (n) => `${n}"`) },
  { key: "tipo_tela", label: "Tecnologia", categories: ["tvs"], options: opts([["OLED", "oled"], ["QLED", "qled|neo qled"], ["Mini LED", "mini ?led"], ["LED", "led"]]) },

  // Eletrodomésticos / eletroportáteis / ferramentas elétricas
  { key: "btus", label: "Capacidade (BTUs)", categories: ["ar-ventilacao"],
    options: nums([7, 9, 12, 18, 22, 24, 30, 36, 48, 60], "{n}[.]?000 ?btus?|{n} ?k ?btus?", (n) => `${n}.000 BTUs`) },
  { key: "capacidade_geladeira", label: "Capacidade", categories: ["geladeiras"],
    options: opts([["Até 299 L", "([0-9]{2}|[12][0-9]{2}) ?(l|litros)"], ["300 a 449 L", "(3[0-9]{2}|4[0-4][0-9]) ?(l|litros)"], ["450 L ou mais", "(4[5-9][0-9]|[5-9][0-9]{2}) ?(l|litros)"]]) },
  { key: "frost_free", label: "Frost free", categories: ["geladeiras"], options: opts([["Sim", "frost ?free|no frost|degelo automatico"]]) },
  { key: "capacidade_lavadora", label: "Capacidade", categories: ["lavadoras"],
    options: opts([["Até 10 kg", "([0-9]|10)([.,][0-9])? ?kg"], ["11 a 13 kg", "1[1-3]([.,][0-9])? ?kg"], ["14 kg ou mais", "(1[4-9]|2[0-9])([.,][0-9])? ?kg"]]) },
  { key: "bocas", label: "Bocas", categories: ["fogoes-fornos"], options: nums([1, 2, 4, 5, 6], "{n} bocas?|{n} queimadores", (n) => `${n} bocas`) },
  { key: "voltagem", label: "Voltagem", categories: ["eletrodomesticos", "eletroportateis", "ferramentas-eletricas", "iluminacao", "aspiradores"], options: VOLTAGEM },
  { key: "marca", label: "Marca", categories: ["eletrodomesticos", "eletroportateis"], options: marca(MARCAS.eletro) },

  // Ferramentas
  { key: "tipo_medicao", label: "Tipo", categories: ["medicao"], options: opts([["Digital", "digital|eletronic[oa]|laser"], ["Analógico", "analogic[oa]|universal|mecanic[oa]|relogio"]]) },
  { key: "marca", label: "Marca", categories: ["ferramentas"], options: marca(MARCAS.ferramentas) },

  // Moto
  { key: "tipo_capacete", label: "Tipo de capacete", categories: ["motos-equipamentos"],
    options: opts([["Articulado/escamoteável", "articulado|escamoteavel|robocop|modular"], ["Off-road / cross", "off[- ]?road|cross|motocross|trilha|enduro"], ["Aberto", "aberto|jet|coquinho"], ["Fechado", "fechado|integral|capacete"]]) },
  { key: "tamanho_capacete", label: "Tamanho", categories: ["motos-equipamentos"],
    options: [...nums([54, 56, 58, 60, 62, 64], "{n}$|tam(anho)? {n}|{n} ?cm"), ...TAMANHO_ROUPA.slice(0, 8)] },
  { key: "marca", label: "Marca", categories: ["automotivo"], options: marca(MARCAS.moto) },

  // Moda
  { key: "tamanho", label: "Tamanho", categories: ["moda"], options: TAMANHO_ROUPA },
  { key: "tamanho", label: "Tamanho", categories: ["moda-infantil"], options: TAMANHO_INFANTIL },
  { key: "cor", label: "Cor", categories: ["moda", "calcados", "moveis", "cama-mesa-banho", "acessorios-moda"], options: CORES },
  { key: "genero", label: "Gênero", categories: ["moda", "calcados", "esporte-fitness", "perfumes", "acessorios-moda"], options: GENERO },
  { key: "genero", label: "Gênero", categories: ["moda-infantil", "calcados-infantis"], options: opts([["Menina", "menina|feminin[oa]|girl"], ["Menino", "menino|masculin[oa]|boy"], ["Unissex", "unissex|unisex"]]) },
  { key: "marca", label: "Marca", categories: ["moda"], options: marca(MARCAS.moda) },

  // Calçados
  { key: "numeracao", label: "Numeração", categories: ["calcados"], options: NUMERACAO },
  { key: "marca", label: "Marca", categories: ["calcados"], options: marca(MARCAS.calcados) },

  // Casa
  { key: "tamanho_cama", label: "Tamanho", categories: ["cama-mesa-banho"],
    options: opts([["King", "king|super king"], ["Queen", "queen"], ["Casal", "casal|duplo"], ["Solteiro", "solteiro|solteirao|individual"], ["Berço / infantil", "berco|mini cama|infantil"]]) },
  { key: "fios", label: "Fios", categories: ["cama-mesa-banho"],
    options: opts([["Até 200 fios", "([0-9]{2}|1[0-9]{2}|200) fios"], ["250 a 400 fios", "(2[5-9][0-9]|3[0-9]{2}|400) fios"], ["Acima de 400 fios", "(4[0-9][1-9]|4[1-9][0-9]|[5-9][0-9]{2}|1[0-9]{3}) fios"]]) },
  { key: "material_movel", label: "Material", categories: ["moveis"],
    options: opts([["Estofado", "estofad[oa]|tecido|veludo|linho|suede|courino|couro|boucle"], ["MDF / MDP", "mdf|mdp"], ["Madeira maciça", "madeira|macic[oa]|pinus|eucalipto|teca"], ["Metal", "aco|ferro|metal|aluminio"], ["Vidro", "vidro|espelhad[oa]"]]) },
  { key: "material", label: "Material", categories: ["cozinha-utilidades"],
    options: opts([["Inox", "inox|aco inoxidavel"], ["Antiaderente", "antiaderente|teflon|ceramic[oa] antiaderente"], ["Ferro fundido", "ferro fundido"], ["Vidro", "vidro|borossilicato"], ["Cerâmica / porcelana", "ceramica|porcelana|stoneware|faianca"], ["Alumínio", "aluminio"], ["Plástico", "plastico|polipropileno|policarbonato|acrilico"], ["Madeira / bambu", "madeira|bambu"], ["Silicone", "silicone"]]) },
  { key: "cor_luz", label: "Cor da luz", categories: ["iluminacao"],
    options: opts([["Branco frio", "branco frio|branca fria|6[0-9]00 ?k|5[0-9]00 ?k|luz branca|branca"], ["Branco neutro", "branco neutro|4[0-9]00 ?k"], ["Branco quente", "branco quente|amarela|3[0-9]00 ?k|2[0-9]00 ?k|quente"], ["RGB / colorida", "rgb|colorid[ao]|multicor"]]) },
  { key: "marca", label: "Marca", categories: ["casa-decoracao"], options: marca(MARCAS.casa) },

  // Brinquedos
  { key: "franquia", label: "Personagem / franquia", categories: ["bebes-brinquedos", "livros"], options: FRANQUIAS },
  { key: "tipo_colecionavel", label: "Tipo", categories: ["colecionaveis"],
    options: opts([["Funko Pop!", "funko|pop"], ["Cards / TCG", "cards?|tcg|booster|deck"], ["Estátua / busto", "estatuas?|estatuetas?|busto|diorama"], ["Action figure", "action figure|figura|figure|boneco articulado"]]) },
  { key: "marca", label: "Marca", categories: ["bebes-brinquedos"], options: marca(MARCAS.brinquedos) },

  // Livros
  { key: "formato", label: "Formato", categories: ["livros"],
    options: opts([["Box / coleção", "box|colecao|kit [0-9]+ livros"], ["Capa dura", "capa dura"], ["Edição de bolso", "bolso|pocket"], ["Volume de série", "vol(ume)? ?[0-9]+|[a-z] [0-9]{1,3}$"]]) },

  // Beleza / saúde
  { key: "tipo_perfume", label: "Concentração", categories: ["perfumes"],
    options: opts([["Eau de Parfum", "eau de parfum|edp|parfum|extrait"], ["Eau de Toilette", "eau de toilette|edt"], ["Colônia", "colonia|deo[- ]?colonia|cologne"], ["Body splash", "body splash|body mist"]]) },
  { key: "volume_ml", label: "Volume", categories: ["perfumes", "cabelos", "pele-corpo"],
    options: opts([["Até 50 ml", "([0-9]|[1-4][0-9]|50) ?ml"], ["51 a 100 ml", "(5[1-9]|[6-9][0-9]|100) ?ml"], ["101 a 250 ml", "(1[0-9][1-9]|1[1-9][0-9]|2[0-4][0-9]|250) ?ml"], ["Acima de 250 ml", "(2[5-9][1-9]|[3-9][0-9]{2}|[0-9]{4}) ?ml|[0-9]+ ?l(itros?)?"]]) },
  { key: "marca", label: "Marca", categories: ["beleza", "saude"], options: marca(MARCAS.beleza) },
  { key: "forma", label: "Apresentação", categories: ["medicamentos", "vitaminas"],
    options: opts([["Comprimidos", "comprimidos?|cpr|comp rev|drageas?|mastigave(l|is)"], ["Cápsulas", "capsulas?|caps|cps"], ["Gotas", "gotas|gts"], ["Xarope / solução", "xarope|solucao|suspensao|frasco"], ["Spray", "spray|aerossol|jato"], ["Pomada / creme / gel", "pomada|creme|gel|unguento"], ["Sachê / pó", "saches?|sache|po |em po|efervescente"]]) },
  { key: "generico", label: "Tipo", categories: ["medicamentos"], options: opts([["Genérico", "generico"]]) },

  // Esporte
  { key: "tipo_bola", label: "Modalidade", categories: ["futebol-coletivos"],
    options: opts([["Futsal", "futsal|salao"], ["Society", "society|futebol 7"], ["Campo", "campo"], ["Vôlei", "volei"], ["Basquete", "basquete"], ["Handebol", "handebol"], ["Beach soccer", "beach soccer|futebol de areia|areia"]]) },
  { key: "marca", label: "Marca", categories: ["esporte-fitness"], options: marca(MARCAS.esporte) },

  // Pet / bebidas
  { key: "porte", label: "Porte", categories: ["pet"], options: opts([["Pequeno", "porte pequeno|pequeno porte|raca pequena|racas pequenas|mini"], ["Médio", "porte medio|medio porte|raca media|racas medias"], ["Grande", "porte grande|grande porte|raca grande|racas grandes|gigante"]]) },
  { key: "tipo_vinho", label: "Tipo", categories: ["bebidas"],
    options: opts([["Espumante", "espumante|prosecco|champagne|cava|lambrusco"], ["Tinto", "tinto"], ["Branco", "branco"], ["Rosé", "rose"], ["Licoroso / sobremesa", "porto|licoroso|moscatel|sobremesa"]]) },
  { key: "uva", label: "Uva", categories: ["bebidas"],
    options: opts([["Cabernet Sauvignon", "cabernet sauvignon|cabernet"], ["Merlot", "merlot"], ["Malbec", "malbec"], ["Carménère", "carmenere"], ["Pinot Noir", "pinot noir"], ["Chardonnay", "chardonnay"], ["Sauvignon Blanc", "sauvignon blanc"], ["Tannat", "tannat"], ["Syrah", "syrah|shiraz"], ["Tempranillo", "tempranillo"], ["Moscato", "moscato|moscatel"]]) },
];

for (const a of attributes) for (const [, re] of a.options) if (re.includes("\\")) throw new Error(`barra invertida em ${a.key}: ${re}`);
fs.writeFileSync(path.join(here, "attributes.json"), JSON.stringify({ _doc: "GERADO por attributes.mjs — edite lá.", attributes }, null, 1) + "\n");

// filters.json (usado pelo site): por categoria, os filtros na ordem de exibição, com a ordem dos valores
const { compileAttrs } = await import("./attrs.mjs");
const tax = JSON.parse(fs.readFileSync(path.join(here, "taxonomy.json"), "utf8"));
const resolved = compileAttrs({ attributes }, tax);
const BY_COUNT = new Set(["marca", "cor", "franquia", "uva", "processador", "placa_video", "material", "material_movel"]);
const filters = {};
for (const [slug, list] of resolved) {
  if (!list.length) continue;
  filters[slug] = list.map((a) => ({
    key: a.key,
    label: a.label,
    sort: BY_COUNT.has(a.key) ? "count" : "options",
    values: [...new Set(a.options.map(([v]) => v))],
  }));
}
const keys = [...new Set(attributes.map((a) => a.key))];
fs.writeFileSync(path.join(here, "filters.json"), JSON.stringify({ _doc: "GERADO por attributes.mjs — filtros por categoria para o site.", keys, filters }) + "\n");
console.log(`attributes.json: ${attributes.length} atributos, ${attributes.reduce((n, a) => n + a.options.length, 0)} opções; filters.json: ${Object.keys(filters).length} categorias`);
