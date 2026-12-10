/** Ajustes de SEO sem custo de banco: corte de título/descrição em limite de palavra. */

/** Corta o texto em até `n` caracteres, no fim de uma palavra, sem pontuação solta no final. */
export function cut(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const i = t.lastIndexOf(" ", n);
  return t.slice(0, i > n * 0.5 ? i : n).replace(/[\s,;:/–|-]+$/, "");
}

/** Título com a marca no fim só se couber em 60 caracteres; senão a primeira opção que couber. */
export function fitTitle(...options: string[]): string {
  return options.find((t) => t.length <= 60) ?? cut(options[options.length - 1]!, 60);
}

/** Descrição de 110–160 caracteres: corta em 160 no fim de uma frase/palavra. */
export function fitDescription(s: string): string {
  return cut(s, 160);
}
