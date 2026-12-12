/**
 * Datas sazonais da home (horário de São Paulo).
 * Natal: faixa "Presentes de Natal" (vitrine oculta `natal`) e enfeite no topo, de 01/12 até 25/12.
 */
const spDate = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now); // aaaa-mm-dd

export function isChristmasSeason(now = new Date()): boolean {
  const d = spDate(now).slice(5); // mm-dd
  return d >= "12-01" && d <= "12-25";
}
