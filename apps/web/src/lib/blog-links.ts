/**
 * Linkagem interna automática dos posts do blog (banco e MDX renderizado): a 1ª menção de cada termo
 * vira link para a categoria ou a página da marca. Fora de títulos e de links que já existem;
 * cada destino uma vez só e no máximo MAX_LINKS por post (sem exagero, que o Google penaliza).
 */
const MAX_LINKS = 8;

/** termo (regex, sem acento-sensível) → destino. A ordem é a prioridade. */
const TERMS: [RegExp, string][] = [
  [/\bofertas com cupom\b|\bcupons? de desconto\b/i, "/ofertas-com-cupom"],
  [/\bperfumes?\b/i, "/beleza/perfumes"],
  [/\btênis\b/i, "/calcados/tenis"],
  [/\bnotebooks?\b/i, "/informatica/notebooks"],
  [/\bsmartphones?\b|\bcelulares?\b/i, "/celulares/smartphones"],
  [/\bsmartwatch(es)?\b|\brelógios? inteligentes?\b/i, "/celulares/smartwatches"],
  [/\bfones? de ouvido\b|\bfones? (sem fio|bluetooth)\b/i, "/tv-audio/fones"],
  [/\bheadsets?\b|\bmouses? gamer\b|\bteclados? mecânicos?\b|\bperiféricos\b/i, "/informatica/perifericos"],
  [/\bconsoles?\b|\bvideogames?\b/i, "/games/consoles"],
  [/\bjogos? de (videogame|ps5|playstation|xbox|switch)\b/i, "/games/jogos-games"],
  [/\bair ?fryers?\b|\bfritadeiras? elétricas?\b/i, "/eletroportateis/cozinha-eletro"],
  [/\bchuteiras?\b/i, "/esporte-fitness/futebol-coletivos"],
  [/\bmaquiagem\b/i, "/beleza/maquiagem"],
  [/\blivros?\b/i, "/livros"],
  [/\bbrinquedos?\b/i, "/bebes-brinquedos/brinquedos"],
  [/\bfunko( pop)?\b/i, "/loja/funko"],
  [/\bvinhos?\b|\bespumantes?\b|\bwhisky\b/i, "/vinhos-e-destilados"],
  [/\bKaBuM!?/, "/loja/kabum"],
  [/\badidas\b/, "/loja/adidas"],
  [/\bLEGO\b/i, "/loja/lego"],
  [/\bCentauro\b/, "/loja/centauro"],
  // [/\bFast Shop\b/, "/loja/fastshop"], // pausada (12/12/2026): volta quando a Awin aprovar o PJ
  [/\bNatura\b/, "/loja/natura"],
  [/\bO Boticário\b|\boBoticário\b/, "/loja/oboticario"],
  [/\bEudora\b/, "/loja/eudora"],
  [/\bSumirê\b|\bPerfumaria Sumire\b/, "/loja/perfumaria-sumire"],
  [/\bDafiti\b/, "/loja/dafiti"],
  [/\bC&amp;A\b/, "/loja/c-a"],
  [/\bOlympikus\b/, "/loja/olympikus"],
  [/\bGiuliana Flores\b/, "/loja/giuliana-flores"],
  [/\bMotorola\b/, "/loja/motorola"],
  [/\bConsul\b/, "/loja/consul"],
];

/**
 * Recebe o HTML de um bloco do post e devolve com os links. `used` guarda os destinos já linkados
 * (compartilhado entre os blocos do mesmo post).
 */
export function autoLink(html: string, used: Set<string>): string {
  if (used.size >= MAX_LINKS) return html;
  // destinos já presentes no HTML contam como usados
  for (const m of html.matchAll(/href="(\/[^"#?]*)/g)) used.add(m[1]!);
  // divide em tags e texto; pula o texto dentro de <a>, <h1-6>, <figcaption>, <code>
  const parts = html.split(/(<[^>]+>)/);
  let skip = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (p.startsWith("<")) {
      if (/^<(a|h[1-6]|figcaption|code|button)\b/i.test(p)) skip++;
      else if (/^<\/(a|h[1-6]|figcaption|code|button)>/i.test(p)) skip = Math.max(0, skip - 1);
      continue;
    }
    if (skip || !p.trim()) continue;
    let text = p;
    for (const [re, href] of TERMS) {
      if (used.size >= MAX_LINKS) break;
      if (used.has(href)) continue;
      const m = re.exec(text);
      if (!m) continue;
      used.add(href);
      text = `${text.slice(0, m.index)}<a href="${href}">${m[0]}</a>${text.slice(m.index + m[0].length)}`;
      // o texto depois do link continua elegível; o link em si não é revisitado porque split já aconteceu
    }
    parts[i] = text;
  }
  return parts.join("");
}
