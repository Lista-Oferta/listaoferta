/**
 * Nome limpo do produto para H1, <title> e schema (só produtos da seleção de SEO; ver docs/seo-produtos.md).
 * Regras automáticas, sem banco. product_content.name (quando preenchido) vence esta regra.
 *   - tira o código de fábrica do fim ("… Branco - CA-9011380-WW") e devolve-o como mpn
 *   - tira ®, ™, ©, partes repetidas ("RGB, RGB"), "tam: PP" no fim
 *   - CAIXA ALTA → normal; cor em caixa alta ("PRETO") → "Preto"
 *   - Title Case com conectivos ("Fogão De Piso … Com … E …") → conectivos em minúsculas
 */
const COLORS = /\b(PRETO|PRETA|BRANCO|BRANCA|AZUL|VERDE|ROSA|CINZA|BEGE|MARROM|VERMELHO|VERMELHA|AMARELO|AMARELA|ROXO|ROXA|LIL[AÁ]S|LARANJA|DOURADO|DOURADA|PRATA|NUDE|GRAFITE|CARAMELO|VINHO|CREME|OFF WHITE|MARINHO|TRANSPARENTE|COLORIDO|ESTAMPADO|MULTICOR)\b/g;
const CONNECTORS = new Set(["de", "da", "do", "das", "dos", "e", "com", "sem", "para", "em", "no", "na", "nos", "nas", "por", "ou", "a", "o", "as", "os", "ao", "à", "às"]);
/** Código de fábrica: letras e números juntos (ou números com hífen), 5+ caracteres, sem espaço. */
const CODE = /^(?=[A-Za-z0-9./-]*\d)(?=[A-Za-z0-9./-]*([A-Za-z]|\d-\d))[A-Za-z0-9][A-Za-z0-9./-]{4,}$/;
const VOLT = /^(bivolt|110v|127v|220v|110 ?v|220 ?v)$/i;

const cap = (w: string) => w.charAt(0).toLocaleUpperCase("pt-BR") + w.slice(1).toLocaleLowerCase("pt-BR");

export function productName(raw: string): { name: string; mpn: string | null } {
  let t = raw.replace(/[®™©]/g, "").replace(/\s+/g, " ").trim();
  let mpn: string | null = null;

  // código no fim: "… - CA-9011380-WW", "… - Cfs5nab Bivolt", "…, KLK00010"
  const dash = t.match(/^(.*\S)\s+[-–]\s+(\S+)(?:\s+(\S+))?$/);
  // nome curto como "R2-D2" não é código: só tira se o título for lista de características (com vírgulas) ou o código tiver 7+
  if (dash && CODE.test(dash[2]!) && (!dash[3] || VOLT.test(dash[3])) && (dash[1]!.includes(", ") || dash[2]!.length >= 7)) {
    mpn = dash[2]!;
    t = dash[1]! + (dash[3] ? ` ${dash[3]}` : "");
  } else if (/, /.test(t) && /\s[-–]\s[A-Z0-9][A-Z0-9./-]*\d[A-Z0-9./-]*(\s[A-Z0-9./-]+)?$/.test(t)) {
    // código com espaço, todo em maiúsculas: "… Ray Tracing - GV-N5060EAGLEOC ICE-8GD"
    const m = t.match(/^(.*\S)\s+[-–]\s+([A-Z0-9][A-Z0-9./-]*(?:\s[A-Z0-9./-]+)?)$/)!;
    mpn = m[2]!;
    t = m[1]!;
  } else {
    const comma = t.match(/^(.*\S),\s*([A-Z]{2,}[A-Z0-9-]*\d[A-Z0-9-]*)$/);
    if (comma && comma[2]!.length >= 5) {
      mpn = comma[2]!;
      t = comma[1]!;
    }
  }

  // "- tam: PP" / "tam PP" no fim (o tamanho aparece na lista de tamanhos da página)
  t = t.replace(/\s*[-–]?\s*tam(anho)?\.?:?\s*[A-Z0-9]{1,4}$/i, "");

  // partes repetidas separadas por vírgula ("RGB, RGB")
  const parts = t.split(/,\s*/);
  t = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i).join(", ");

  // tudo em CAIXA ALTA → minúsculas (a 1ª letra volta no fim); cor em caixa alta → Capitalizada
  const letters = t.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letters.length > 8 && letters === letters.toUpperCase()) t = t.toLocaleLowerCase("pt-BR");
  else t = t.replace(COLORS, (w) => w.split(" ").map(cap).join(" "));

  // Title Case com conectivos: "Fogão De Piso … Com Acendimento … E Botões" → "de", "com", "e"
  const words = t.split(" ");
  const longs = words.filter((w) => /^[A-Za-zÀ-ÿ]{4,}$/.test(w));
  const titled = longs.length >= 3 && longs.filter((w) => /^[A-ZÀ-Ý]/.test(w)).length / longs.length >= 0.7;
  if (titled) {
    t = words
      .map((w, i) => (i > 0 && CONNECTORS.has(w.toLowerCase()) && /^[A-ZÀ-Ý][a-zà-ÿ]*$/.test(w) && !/[:–-]$/.test(words[i - 1]!) ? w.toLowerCase() : w))
      .join(" ");
  }

  t = t.replace(/\s+([,.;:])/g, "$1").replace(/[\s,;:–-]+$/, "").trim();
  return { name: t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1), mpn };
}
