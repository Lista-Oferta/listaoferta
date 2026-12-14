/** Ajustes de SEO sem custo de banco: corte de título/descrição em limite de palavra. */

/** Corta o texto em até `n` caracteres, no fim de uma palavra, sem pontuação solta no final. */
export function cut(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const i = t.lastIndexOf(" ", n);
  let out = t.slice(0, i > n * 0.5 ? i : n).replace(/[\s,;:/–|(+-]+$/, "");
  // sem conectivo solto no fim ("manga longa com", "kit de"): corta até a última palavra com sentido
  for (let k = 0; k < 3 && DANGLING.test(out); k++) out = out.replace(DANGLING, "").replace(/[\s,;:/–|(+-]+$/, "");
  return out;
}
const DANGLING = /\s+(com|sem|de|da|do|das|dos|e|ou|para|pra|p\/?|em|no|na|nos|nas|a|o|as|os|ao|à|por|que|c\/|s\/|\+|-|tam\.?|tamanho|cor)$/i;

/** Título de produto que veio do feed todo em minúsculas ou MAIÚSCULAS: primeira letra maiúscula, resto como veio (ou minúsculas se estava gritando). */
export function tidyTitle(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  const letters = t.replace(/[^A-Za-zÀ-ÿ]/g, "");
  const base = letters.length > 8 && letters === letters.toUpperCase() ? t.toLowerCase() : t;
  return base.charAt(0).toLocaleUpperCase("pt-BR") + base.slice(1);
}

/** Título com a marca no fim só se couber em 60 caracteres; senão a primeira opção que couber. */
export function fitTitle(...options: string[]): string {
  return options.find((t) => t.length <= 60) ?? cut(options[options.length - 1]!, 60);
}

/** Descrição de 110–160 caracteres: corta em 160 no fim de uma frase/palavra. */
export function fitDescription(s: string): string {
  return cut(s, 160);
}
