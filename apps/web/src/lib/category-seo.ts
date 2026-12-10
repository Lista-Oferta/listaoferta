/**
 * Conteúdo de SEO das categorias mais buscadas (texto fixo, sem consulta ao banco):
 * introdução + perguntas frequentes (FAQPage) no fim da página da categoria.
 * Chave = caminho da categoria (como em categories.path).
 */
export interface CategorySeo {
  intro: string[];
  faq: { q: string; a: string }[];
}

export const CATEGORY_SEO: Record<string, CategorySeo> = {
  acessorios: {
    intro: [
      "Óculos de sol e de grau, bolsas e mochilas, relógios, joias e bijuterias, carteiras, cintos e bonés com o preço comparado entre lojas oficiais e grandes varejistas. Cada produto mostra o menor preço, as outras lojas e o histórico de preço.",
      "Antes de comprar, confira o material (couro, aço, prata 925), as medidas e a garantia da loja, e veja se há cupom de desconto ativo.",
    ],
    faq: [
      { q: "Como saber se o óculos de sol tem proteção UV?", a: "Procure a indicação UV400 ou 100% UVA/UVB na descrição do produto. Óculos de marcas como Ray-Ban, Oakley e Vogue vendidos em lojas oficiais já vêm com proteção." },
      { q: "Qual a diferença entre joia e semijoia?", a: "A joia é feita de metal nobre (ouro ou prata 925); a semijoia tem banho de ouro ou ródio sobre outro metal, custa menos e dura bem com cuidado." },
      { q: "Bolsa ou mochila: qual comprar para o dia a dia?", a: "Para notebook e muitos itens, mochila com compartimento acolchoado; para sair, bolsa transversal ou tote. Veja as medidas internas na página da loja." },
    ],
  },
  "flores-presentes": {
    intro: [
      "Buquês de rosas, orquídeas, girassóis, cestas de café da manhã e presentes com entrega, com o preço comparado. Boas opções para aniversário, Dia das Mães, Dia dos Namorados e Natal.",
      "Confira a data e a região de entrega na página da loja antes de comprar: flores e cestas têm prazo e área de entrega próprios.",
    ],
    faq: [
      { q: "Dá para agendar a entrega das flores?", a: "Sim: lojas como a Giuliana Flores deixam escolher o dia e o período da entrega no carrinho." },
      { q: "O que dar junto com as flores?", a: "Chocolates, pelúcia, um espumante ou uma cesta de café da manhã são combinações clássicas; muitas lojas vendem kits prontos." },
      { q: "Quanto tempo duram as flores do buquê?", a: "Rosas e girassóis duram de 5 a 7 dias na água fresca; orquídeas em vaso podem florir por semanas." },
    ],
  },
  "vinhos-e-destilados": {
    intro: [
      "Vinhos tintos, brancos e rosés, espumantes, whisky, cachaça, gin e licores com o preço comparado entre lojas: boas opções para presentear no Natal, em aniversários e no amigo secreto. Aqui não entram cerveja, drinks prontos nem bebidas sem álcool.",
      "Venda proibida para menores de 18 anos. Aprecie com moderação e, se beber, não dirija.",
    ],
    faq: [
      { q: "Qual vinho dar de presente?", a: "Um tinto chileno ou argentino (Cabernet Sauvignon ou Malbec) costuma agradar a maioria. Para comemorar, um espumante brut é uma escolha segura." },
      { q: "Whisky 12 anos vale a pena para presente?", a: "Sim: whiskies 12 anos, como os Black Label e os single malts de entrada, são presentes clássicos e aparecem com desconto em datas como Black Friday e Natal." },
      { q: "Quem pode comprar bebida alcoólica pela internet?", a: "Só maiores de 18 anos. A compra é feita no site da loja, que pede a confirmação da idade." },
    ],
  },
  celulares: {
    intro: [
      "Compare o preço de celulares e smartphones de Samsung, Motorola, Apple, Xiaomi e outras marcas em várias lojas ao mesmo tempo. Cada produto mostra o menor preço, as outras lojas que vendem o mesmo modelo e o histórico de preço.",
      "Antes de comprar, confira a memória interna, a quantidade de RAM, a câmera e a bateria, e veja se a loja tem cupom de desconto ativo para pagar ainda menos.",
    ],
    faq: [
      { q: "Qual a melhor época para comprar celular mais barato?", a: "Black Friday, Dia do Consumidor (março) e o lançamento de um modelo novo, quando o anterior costuma baixar de preço. O histórico de preço de cada produto mostra se o valor de hoje está bom." },
      { q: "Quanto de memória o celular precisa ter?", a: "Para uso comum, 128 GB de armazenamento e 4 a 6 GB de RAM atendem bem. Quem guarda muitas fotos e vídeos ou joga deve preferir 256 GB e 8 GB de RAM." },
      { q: "Comprar celular pelo ListaOferta é seguro?", a: "A compra é feita direto no site da loja, com a garantia e a nota fiscal dela. O ListaOferta só compara os preços e mostra os cupons." },
    ],
  },
  informatica: {
    intro: [
      "Notebooks, PCs, monitores, periféricos e componentes com o preço comparado entre KaBuM!, Fast Shop e outras lojas de tecnologia. Veja o menor preço de cada modelo e os cupons de desconto válidos hoje.",
      "Para notebook, compare processador, memória RAM, SSD e tela. Para periféricos gamer, veja sensor do mouse, tipo de switch do teclado e conexão sem fio.",
    ],
    faq: [
      { q: "Qual notebook comprar para trabalho e estudo?", a: "Um modelo com processador Intel Core i5 ou AMD Ryzen 5, 8 GB de RAM (de preferência 16 GB) e SSD de 256 GB ou mais atende bem a maioria das tarefas." },
      { q: "SSD ou HD: qual é melhor?", a: "O SSD é muito mais rápido para ligar o computador e abrir programas. O HD só vale a pena como armazenamento extra, barato, para arquivos grandes." },
      { q: "A KaBuM! tem cupom de desconto?", a: "A KaBuM! costuma ter cupons ativos. Veja a página de cupons da loja no ListaOferta antes de finalizar a compra." },
    ],
  },
  games: {
    intro: [
      "Consoles, jogos, cadeiras e acessórios gamer com o menor preço entre as lojas. Compare PlayStation, Xbox e Nintendo Switch, veja o histórico de preço e use cupom para economizar no seu setup.",
    ],
    faq: [
      { q: "Quando os consoles ficam mais baratos?", a: "Em Black Friday, no Natal e em promoções de aniversário das lojas. Acompanhe o histórico de preço no ListaOferta e crie um alerta de preço." },
      { q: "Vale a pena comprar jogo em mídia física?", a: "A mídia física pode ser revendida e às vezes sai mais barata que a versão digital. Compare os dois preços antes de comprar." },
    ],
  },
  "tv-audio": {
    intro: [
      "Smart TVs, soundbars, fones de ouvido e caixas de som com preço comparado. Veja o tamanho de tela, a resolução 4K, o tipo de painel (LED, QLED ou OLED) e o menor preço em cada loja.",
    ],
    faq: [
      { q: "Qual o tamanho ideal de TV para a minha sala?", a: "Uma regra prática: para 2 metros de distância do sofá, 50 a 55 polegadas; para 2,5 a 3 metros, 65 polegadas ou mais em 4K." },
      { q: "OLED ou QLED: qual escolher?", a: "OLED tem preto perfeito e é ótima em ambientes escuros. QLED brilha mais e vai bem em salas claras, geralmente por um preço menor." },
    ],
  },
  eletrodomesticos: {
    intro: [
      "Geladeiras, lavadoras, fogões, ar-condicionado, aspiradores e robôs aspiradores com o preço comparado entre as lojas. Confira a capacidade, o selo Procel de consumo de energia e a voltagem antes de comprar.",
    ],
    faq: [
      { q: "Como economizar na compra de eletrodomésticos?", a: "Compare o mesmo modelo em várias lojas, confira o frete para o seu CEP e use o cupom de desconto da loja. Em itens grandes, o frete pode mudar bastante o preço final." },
      { q: "O que significa o selo Procel A?", a: "É a classificação de eficiência energética do Inmetro: aparelhos com nota A gastam menos energia e reduzem a conta de luz ao longo dos anos." },
    ],
  },
  eletroportateis: {
    intro: [
      "Air fryer, cafeteira, liquidificador, batedeira, secador e chapinha com o menor preço entre as lojas. Compare potência, capacidade e voltagem e veja os cupons de desconto válidos hoje.",
    ],
    faq: [
      { q: "Qual o melhor tamanho de air fryer?", a: "De 3 a 4 litros para 1 ou 2 pessoas e de 5 a 7 litros para famílias. Modelos com dois cestos ajudam quem cozinha porções grandes." },
      { q: "Preciso escolher a voltagem certa?", a: "Sim. Confira se o aparelho é 127 V ou 220 V (ou bivolt) de acordo com a tomada da sua casa, para não queimar o produto." },
    ],
  },
  livros: {
    intro: [
      "Livros, mangás, HQs, livros infantis e didáticos com o preço comparado entre livrarias. Encontre best-sellers, boxes e edições de colecionador pelo menor preço.",
    ],
    faq: [
      { q: "Onde comprar livro mais barato?", a: "Compare o preço do mesmo título em várias livrarias no ListaOferta: a diferença entre lojas costuma passar de 20% em lançamentos e boxes." },
      { q: "Box de livros vale a pena?", a: "Em geral, o box sai mais barato do que comprar cada volume separado, além de vir com acabamento especial." },
    ],
  },
  beleza: {
    intro: [
      "Perfumes, maquiagem, cuidados com a pele e com o cabelo de Natura, O Boticário, Eudora e perfumarias como a Sumirê, com o preço comparado. Encontre kits para presente e use o cupom da loja para pagar menos.",
    ],
    faq: [
      { q: "Qual a diferença entre perfume, eau de parfum e eau de toilette?", a: "A diferença está na concentração de essência: o parfum tem mais, depois vem o eau de parfum (EDP) e, por último, o eau de toilette (EDT). Quanto maior a concentração, mais o perfume dura na pele." },
      { q: "Como saber se o perfume é original?", a: "Compre em lojas oficiais ou grandes perfumarias, desconfie de preços muito abaixo do mercado e confira o lote e a embalagem lacrada." },
    ],
  },
  "beleza/perfumes": {
    intro: [
      "Perfumes importados e nacionais, masculinos e femininos, com o preço comparado entre Natura, O Boticário, Eudora, Sumirê e outras lojas. Veja o tamanho do frasco, a concentração (EDP ou EDT) e o menor preço de cada um.",
    ],
    faq: [
      { q: "Perfume EDP ou EDT: qual dura mais?", a: "O eau de parfum (EDP) tem mais essência e costuma durar de 6 a 8 horas. O eau de toilette (EDT) é mais leve e dura de 3 a 5 horas." },
      { q: "Qual o melhor perfume para presente?", a: "Perfumes de marcas conhecidas, em kits com hidratante ou desodorante, costumam agradar. Veja os mais vendidos e os kits na nossa lista." },
    ],
  },
  moda: {
    intro: [
      "Roupas, bolsas, relógios e acessórios de marcas como adidas, Malwee, C&A e Dafiti com o preço comparado. Encontre ofertas de camisetas, vestidos, calças e casacos e use o cupom da loja.",
    ],
    faq: [
      { q: "Como acertar o tamanho comprando roupa online?", a: "Confira a tabela de medidas da loja na página do produto e compare com uma peça que você já tem. Muitas lojas oferecem a primeira troca grátis." },
    ],
  },
  calcados: {
    intro: [
      "Tênis de corrida e casuais de Nike, adidas, New Balance, Puma, Asics, Mizuno e Olympikus, além de sandálias, sapatos e botas, com o menor preço entre Centauro, adidas, Dafiti e outras lojas.",
    ],
    faq: [
      { q: "Qual tênis comprar para corrida?", a: "Para iniciantes, um tênis com bom amortecimento, como as linhas Ultraboost, Pegasus ou Gel, é o mais indicado. Para provas, procure modelos leves de competição." },
      { q: "O tênis vendido na Centauro é original?", a: "Sim. A Centauro e a loja oficial adidas vendem produtos originais, com nota fiscal e garantia." },
    ],
  },
  "calcados/tenis": {
    intro: [
      "Tênis de marca com o menor preço: adidas Samba, Campus e Ultraboost, Nike Air Max e Pegasus, New Balance, Asics, Mizuno e mais. Compare o preço do mesmo modelo entre as lojas e veja os tamanhos disponíveis.",
    ],
    faq: [
      { q: "Como saber meu número de tênis?", a: "Meça o pé do calcanhar até a ponta do dedo maior e consulte a tabela da marca: as numerações variam entre adidas, Nike e outras." },
      { q: "Quando o tênis fica mais barato?", a: "Em liquidações de troca de coleção, Black Friday e datas como Dia do Consumidor. O histórico de preço mostra se a oferta de hoje é boa." },
    ],
  },
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: n >= 100 ? 0 : 2 });
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

/**
 * Texto e FAQ automáticos para qualquer categoria (sem texto fixo em CATEGORY_SEO), com dados reais
 * da própria busca da página (lojas, faixa de preço, produtos com cupom): nenhuma consulta extra.
 */
export function autoCategorySeo(o: {
  name: string;
  parentName?: string | null;
  products: number;
  stores: Record<string, number>;
  price: { min: number; max: number; p50: number } | null;
  couponCount: number;
}): CategorySeo {
  const n = o.name.toLowerCase();
  const top = Object.entries(o.stores).sort((a, b) => b[1] - a[1]);
  const names = top.slice(0, 4).map(([s]) => s);
  const intro = [
    `Compare preços de ${n}${o.parentName ? ` (${o.parentName.toLowerCase()})` : ""} em ${top.length > 1 ? `${top.length} lojas` : "lojas parceiras"}${names.length ? `, como ${list(names)}` : ""}. São ${o.products.toLocaleString("pt-BR")} produtos com o menor preço de cada modelo, o histórico de preço e os cupons de desconto válidos hoje.`,
    o.price
      ? `Os preços vão de ${brl(o.price.min)} a ${brl(o.price.max)}, e metade dos produtos custa até ${brl(o.price.p50)}. Use os filtros de preço, loja e desconto para achar a melhor oferta.`
      : "Use os filtros de preço, loja e desconto para achar a melhor oferta.",
  ];
  const faq: CategorySeo["faq"] = [];
  if (top[0]) faq.push({ q: `Qual loja tem mais opções de ${n}?`, a: `Hoje a ${top[0][0]} tem mais opções (${top[0][1].toLocaleString("pt-BR")} produtos)${top[1] ? `, seguida de ${top[1][0]}` : ""}. O ListaOferta compara o preço do mesmo produto entre as lojas.` });
  if (o.price) faq.push({ q: `Quanto custa ${n}?`, a: `Entre ${brl(o.price.min)} e ${brl(o.price.max)} nas lojas comparadas; o preço do meio é ${brl(o.price.p50)}. Os preços mudam ao longo do dia e são conferidos nas lojas.` });
  faq.push({
    q: `Tem cupom de desconto para ${n}?`,
    a: o.couponCount > 0
      ? `Sim: ${o.couponCount.toLocaleString("pt-BR")} produtos desta categoria são de lojas com cupom ativo (filtro "Com cupom"). Veja também a página Ofertas com cupom.`
      : "No momento não há cupom ativo nas lojas desta categoria. Confira a página de cupons, que é atualizada várias vezes ao dia.",
  });
  return { intro, faq };
}
