/**
 * Aciona workflows do GitHub Actions (workflow_dispatch).
 * O agendamento ("schedule") do GitHub atrasa horas ou nem roda em repositório privado; por isso o
 * cron do Worker (a cada 10 min, confiável) dispara os jobs na hora certa:
 *   - studio-auto.yml logo depois de criar um post automático (gera a arte e publica);
 *   - rotinas do site (preços, links, Awin, curadoria), com frequência menor quando o repositório é privado.
 * Segredo GITHUB_DISPATCH_TOKEN: token "fine-grained" só deste repositório, permissão Actions: leitura e escrita.
 */
import { clean, type Env } from "./env";

const REPO = "Lista-Oferta/listaoferta";

export async function dispatchWorkflow(env: Env, file: string, inputs?: Record<string, string>): Promise<string> {
  const token = clean(env.GITHUB_DISPATCH_TOKEN);
  if (!token) return "sem GITHUB_DISPATCH_TOKEN";
  const res = await fetch(`https://api.github.com/repos/${clean(env.GITHUB_REPO) ?? REPO}/actions/workflows/${file}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "listaoferta-studio",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main", ...(inputs ? { inputs } : {}) }),
  });
  if (res.status === 204) return "ok";
  const msg = `${file}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`;
  console.error("[studio] github", msg);
  return msg;
}

export interface Routine {
  name: string;
  file: string;
}

/**
 * Rotinas que devem rodar agora (horário UTC; o cron do Worker passa a cada 10 min).
 * economy = repositório privado, com minutos contados no plano grátis (2.000 por mês):
 * preços 2x por dia, Awin e curadoria às segundas e quintas, links aos domingos.
 * Awin espaçada depende de expire_stale_offers comparar com a última importação da loja.
 */
export function routinesDue(now: Date, economy: boolean): Routine[] {
  const h = now.getUTCHours();
  const m = now.getUTCMinutes();
  const day = now.getUTCDay();
  const twiceAWeek = !economy || day === 1 || day === 4;
  const out: Routine[] = [];
  if ((economy ? h === 9 || h === 18 : h % 3 === 0) && m >= 45 && m < 55) out.push({ name: "preços", file: "prices-refresh.yml" });
  if (h === 7 && m >= 30 && m < 40 && (!economy || day === 0)) out.push({ name: "links", file: "links-check.yml" });
  if (h === 5 && m < 10 && twiceAWeek) out.push({ name: "awin", file: "awin-feeds.yml" });
  if (h === 8 && m >= 20 && m < 30 && twiceAWeek) out.push({ name: "curadoria da home", file: "home-curate.yml" });
  return out;
}

/** Repositório privado gasta minutos do plano; público não. Na dúvida (erro da API), economiza. */
async function isPrivateRepo(env: Env): Promise<boolean> {
  try {
    const res = await fetch(`https://api.github.com/repos/${clean(env.GITHUB_REPO) ?? REPO}`, {
      headers: {
        Authorization: `Bearer ${clean(env.GITHUB_DISPATCH_TOKEN)}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "listaoferta-studio",
      },
    });
    if (!res.ok) return true;
    return ((await res.json()) as { private?: boolean }).private !== false;
  } catch {
    return true;
  }
}

/** Dispara as rotinas do horário; a frequência muda sozinha quando o repositório fica privado ou público. */
export async function dispatchRoutines(env: Env, now = new Date()): Promise<string[]> {
  if (!routinesDue(now, false).length) return []; // fora de qualquer horário: nem consulta o GitHub
  const out: string[] = [];
  for (const r of routinesDue(now, await isPrivateRepo(env))) out.push(`${r.name}: ${await dispatchWorkflow(env, r.file)}`);
  return out;
}
