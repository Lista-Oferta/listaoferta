/**
 * Datas sazonais da home (horário de São Paulo).
 * Natal: faixa "Presentes de Natal" (vitrine oculta `natal`) e enfeite no topo, de 01/12 até 25/12.
 */
const spDate = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now); // aaaa-mm-dd

export function isChristmasSeason(now = new Date()): boolean {
  const d = spDate(now).slice(5); // mm-dd
  return d >= "12-01" && d <= "12-25";
}

/** Ano do Natal atual (São Paulo), para o título "Presentes de Natal 2026". */
export const seasonYear = (now = new Date()) => spDate(now).slice(0, 4);

/** Botões de filtro rápido da faixa de Natal (vitrines ocultas em home_sections). */
export const XMAS_TABS = [
  { key: "natal", label: "Presentes para todos", emoji: "🎁" },
  { key: "natal-criancas", label: "Para as crianças", emoji: "🧸" },
  { key: "natal-eles", label: "Para eles", emoji: "👔" },
  { key: "natal-elas", label: "Para elas", emoji: "💄" },
  { key: "natal-casa", label: "Para a casa", emoji: "🏠" },
  { key: "natal-pets", label: "Para os pets", emoji: "🐾" },
  { key: "natal-leitores", label: "Para leitores", emoji: "📚" },
] as const;
