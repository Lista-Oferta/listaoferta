/**
 * Confere se a oferta ainda existe antes de criar e antes de publicar um post automático:
 *  - a página do produto no site abre (200);
 *  - a página na loja não deu 404/410 nem caiu na home da loja (produto retirado).
 * Lojas que bloqueiam robôs (403/429) ou demoram contam como "não dá para saber" e passam.
 * Usado pelo Worker (criação) e pelo scripts/auto-render.tsx (antes de publicar).
 */
import type { SourceProduct } from "./types";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

export async function linkCheck(p: Pick<SourceProduct, "url" | "storeUrl">): Promise<{ ok: boolean; reason?: string }> {
  try {
    const site = await fetch(p.url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(12_000) });
    if (site.status === 404 || site.status === 410) return { ok: false, reason: `página do produto no site: ${site.status}` };
  } catch {
    // site lento: não bloqueia por isso
  }
  if (!p.storeUrl) return { ok: true };
  try {
    const res = await fetch(p.storeUrl, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(12_000) });
    if (res.status === 404 || res.status === 410) return { ok: false, reason: `produto saiu da loja (${res.status})` };
    const final = new URL(res.url || p.storeUrl);
    const orig = new URL(p.storeUrl);
    if (orig.pathname.length > 1 && (final.pathname === "/" || final.pathname === "")) return { ok: false, reason: "a loja redirecionou para a página inicial (produto retirado)" };
    return { ok: true };
  } catch {
    return { ok: true }; // loja lenta ou bloqueando: não dá para saber
  }
}
