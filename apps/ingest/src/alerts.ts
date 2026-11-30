/**
 * Alertas de preço: envia o aviso quando o menor preço chega ao valor pedido (RPC due_price_alerts).
 * Sem RESEND_API_KEY não faz nada. Lotes pequenos (o plano gratuito tem pouca CPU por execução).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

interface Due {
  id: string;
  email: string;
  token: string;
  target_price: number;
  product_slug: string;
  product_title: string;
  min_price: number;
  image_url: string | null;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const SITE = "https://www.listaoferta.com.br";

function html(a: Due) {
  const product = `${SITE}/produto/${a.product_slug}`;
  const cancel = `${SITE}/alerta/cancelar?t=${a.token}`;
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f7fb;font-family:Arial,Helvetica,sans-serif;color:#03183a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#03183a;padding:18px 24px;color:#fff;font-size:18px;font-weight:bold">Lista<span style="color:#f7a401">Oferta</span></td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">O preço baixou!</h1>
${a.image_url ? `<p style="text-align:center;margin:0 0 16px"><img src="${esc(a.image_url)}" alt="" width="180" style="max-width:180px;height:auto"></p>` : ""}
<p style="margin:0 0 8px"><strong>${esc(a.product_title)}</strong></p>
<p style="margin:0 0 16px">Agora por <strong style="font-size:22px">${brl.format(Number(a.min_price))}</strong> (você pediu até ${brl.format(Number(a.target_price))}).</p>
<p style="margin:20px 0"><a href="${product}" style="background:#f7a401;color:#03183a;padding:12px 22px;border-radius:10px;font-weight:bold;text-decoration:none">Ver as ofertas</a></p>
<p style="margin:0;font-size:13px;color:#64748b">Oferta válida enquanto durarem os estoques. Preços mudam rápido nas lojas: confira antes de comprar.</p>
</td></tr>
<tr><td style="padding:16px 24px;background:#f5f7fb;font-size:12px;color:#64748b">Você recebeu este aviso porque criou um alerta de preço no ListaOferta. <a href="${cancel}" style="color:#164e86">Cancelar alerta</a>.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendPriceAlerts(db: SupabaseClient, apiKey: string | undefined, from: string | undefined, limit = 40) {
  if (!apiKey) return { sent: 0, skipped: "sem RESEND_API_KEY" };
  const { data, error } = await db.rpc("due_price_alerts", { p_limit: limit });
  if (error) throw new Error(`due_price_alerts: ${error.message}`);
  let sent = 0;
  for (const a of (data ?? []) as Due[]) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: from || "ListaOferta <alertas@listaoferta.com.br>",
        to: [a.email],
        subject: `Baixou: ${a.product_title.slice(0, 60)} por ${brl.format(Number(a.min_price))}`,
        html: html(a),
      }),
    });
    if (!res.ok) {
      console.error("[alertas] resend", res.status, (await res.text()).slice(0, 200));
      continue;
    }
    await db.from("price_alerts").update({ last_notified_at: new Date().toISOString() }).eq("id", a.id);
    sent++;
  }
  return { sent };
}
