import type { APIRoute } from "astro";
import { waitUntil } from "cloudflare:workers";
import { ASIN, amazonUrl } from "../../../lib/amazon";
import { publicDb, serviceDb } from "../../../lib/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Saída para a loja: /go/o/:offerId (oferta) ou /go/c/:couponId (cupom).
 * Só redireciona para URLs gravadas no banco (não é um redirect aberto),
 * e registra o clique em background.
 */
export const GET: APIRoute = async ({ params, request }) => {
  const { kind, id } = params;
  // Destaques Amazon: /go/a/{ASIN} → página do produto com o nosso código de afiliado (só ASIN cadastrado)
  if (kind === "a" && id && ASIN.test(id)) {
    const pdb = publicDb();
    const { data } = pdb ? await pdb.from("amazon_picks" as never).select("asin").eq("asin", id).maybeSingle() : { data: null };
    if (!data) return new Response("Not found", { status: 404 });
    return new Response(null, { status: 302, headers: { Location: amazonUrl(id), "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  }
  if ((kind !== "o" && kind !== "c") || !id || !UUID.test(id)) {
    return new Response("Not found", { status: 404 });
  }

  const db = publicDb();
  if (!db) return new Response("Indisponível", { status: 503 });

  const table = kind === "o" ? "offers" : "coupons";
  const select = kind === "o" ? "id, affiliate_url, store_id, product_id" : "id, affiliate_url, store_id";
  const { data, error } = await db.from(table).select(select).eq("id", id).maybeSingle();
  if (error || !data) return new Response("Not found", { status: 404 });

  const row = data as { id: string; affiliate_url: string; store_id: number; product_id?: string | null };
  const referer = request.headers.get("referer");
  const ua = request.headers.get("user-agent") ?? "";
  const country = request.headers.get("cf-ipcountry");

  // Robôs e prévias de link (WhatsApp, Facebook...) não contam clique: poupa escrita no banco
  // e não distorce o ranking "os que mais saem" do catálogo.
  const isBot = !ua || /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|headless|lighthouse/i.test(ua);
  // Clique real (20/12/2026): veio de uma página do site (referer do próprio domínio) ou do Brasil.
  // Robôs com user-agent de navegador (milhares por dia, dos EUA e de Singapura, sem referer) não contam.
  let fromSite = false;
  try { fromSite = !!referer && new URL(referer).host === new URL(request.url).host; } catch { /* referer inválido */ }
  const real = fromSite || country === "BR";
  if (!isBot && real) waitUntil(
    (async () => {
      const svc = serviceDb();
      if (!svc) return;
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ua));
      const uaHash = [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
      await svc.from("clicks").insert({
        offer_id: kind === "o" ? row.id : null,
        coupon_id: kind === "c" ? row.id : null,
        product_id: row.product_id ?? null,
        store_id: row.store_id,
        source_path: referer ? new URL(referer).pathname : null,
        country,
        ua_hash: uaHash,
      });
    })().catch((e) => console.error("[go] click log", e)),
  );

  return new Response(null, {
    status: 302,
    headers: {
      Location: row.affiliate_url,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
};
