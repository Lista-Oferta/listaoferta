/**
 * Aciona workflows do GitHub Actions (workflow_dispatch).
 * O agendamento ("schedule") do GitHub atrasa horas ou nem roda em repositório privado; por isso o
 * cron do Worker (a cada 10 min, confiável) dispara os jobs na hora certa:
 *   - studio-auto.yml logo depois de criar um post automático (gera a arte e publica);
 *   - prices-refresh.yml a cada 3 h; links-check.yml uma vez por dia.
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

/** Rotinas do site que o GitHub deveria rodar sozinho (horário UTC; o cron do Worker passa a cada 10 min). */
export async function dispatchRoutines(env: Env, now = new Date()): Promise<string[]> {
  const h = now.getUTCHours();
  const m = now.getUTCMinutes();
  const out: string[] = [];
  if (h % 3 === 0 && m >= 45 && m < 55) out.push(`preços: ${await dispatchWorkflow(env, "prices-refresh.yml")}`);
  if (h === 7 && m >= 30 && m < 40) out.push(`links: ${await dispatchWorkflow(env, "links-check.yml")}`);
  if (h === 5 && m < 10) out.push(`awin: ${await dispatchWorkflow(env, "awin-feeds.yml")}`);
  if (h === 8 && m >= 20 && m < 30) out.push(`curadoria da home: ${await dispatchWorkflow(env, "home-curate.yml")}`);
  return out;
}
