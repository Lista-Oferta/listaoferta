import type { APIRoute } from "astro";
import { serviceDb } from "../../lib/db";
import { emailEnabled, emailLayout, esc, sendEmail } from "../../lib/email";
import { formatPrice } from "../../lib/format";
import { rateLimited, tooMany } from "../../lib/security";

/**
 * Cria (ou atualiza) um alerta de preço e envia o e-mail de confirmação.
 * POST JSON { email, product, target, website } — "website" é um campo isca (robôs preenchem).
 */
export const POST: APIRoute = async ({ request, site }) => {
  const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (!emailEnabled()) return json({ ok: false, error: "Alertas indisponíveis no momento." }, 503);
  // Só aceita envio do próprio site (Origin obrigatório: o navegador sempre manda em POST)
  let originHost = "";
  try {
    originHost = new URL(request.headers.get("origin") ?? "").hostname;
  } catch {
    return json({ ok: false, error: "Origem inválida." }, 403);
  }
  if (!site || (originHost !== site.hostname && originHost !== "localhost" && originHost !== "127.0.0.1")) return json({ ok: false, error: "Origem inválida." }, 403);
  // Limite por IP (Cloudflare; o IP não é gravado)
  if (await rateLimited(request, "ALERT_LIMITER")) return tooMany();

  let body: { email?: string; product?: string; target?: number | string; website?: string };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Requisição inválida." }, 400);
  }
  if (body.website) return json({ ok: true }); // robô
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 254);
  const slug = String(body.product ?? "").slice(0, 200);
  const target = Math.round(Number(String(body.target ?? "").replace(",", ".")) * 100) / 100;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: false, error: "Informe um e-mail válido." }, 400);
  if (!(target > 0)) return json({ ok: false, error: "Informe o preço que você quer pagar." }, 400);

  const db = serviceDb();
  if (!db) return json({ ok: false, error: "Indisponível." }, 503);
  const { data: product } = await db.from("products").select("id, slug, title, min_price").eq("slug", slug).maybeSingle();
  if (!product) return json({ ok: false, error: "Produto não encontrado." }, 404);

  // Limite simples contra abuso: até 30 alertas ativos por e-mail
  const { count } = await db.from("price_alerts").select("id", { count: "exact", head: true }).eq("email", email).eq("active", true);
  if ((count ?? 0) >= 30) return json({ ok: false, error: "Você já tem muitos alertas ativos." }, 429);

  const DAY = 86_400_000;
  const { data: existing } = await db.from("price_alerts").select("confirmed, confirm_sent_at").eq("email", email).eq("product_id", product.id).maybeSingle();
  // Alerta já confirmado não é alterado por aqui (quem sabe o e-mail de alguém não muda o alerta dessa pessoa)
  if (existing?.confirmed) return json({ ok: true, message: "Você já tem um alerta confirmado para este produto. Para mudar o preço, cancele pelo link do e-mail e crie de novo." });
  // Não reenviar a confirmação por 24 h
  if (existing?.confirm_sent_at && Date.now() - Date.parse(existing.confirm_sent_at) < DAY)
    return json({ ok: true, message: "Já enviamos o e-mail de confirmação. Confira sua caixa de entrada e o spam." });
  // No máximo 5 e-mails de confirmação por endereço a cada 24 h
  const { count: sentToday } = await db
    .from("price_alerts")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .gte("confirm_sent_at", new Date(Date.now() - DAY).toISOString());
  if ((sentToday ?? 0) >= 5) return json({ ok: false, error: "Limite de alertas novos por hoje atingido. Tente amanhã." }, 429);

  const { data: alert, error } = await db
    .from("price_alerts")
    .upsert({ email, product_id: product.id, target_price: target, active: true, confirm_sent_at: new Date().toISOString() }, { onConflict: "email,product_id" })
    .select("token, confirmed")
    .single();
  if (error || !alert) {
    console.error("[alerta]", error?.message);
    return json({ ok: false, error: "Não foi possível criar o alerta." }, 500);
  }

  if (alert.confirmed) return json({ ok: true, message: "Alerta atualizado. Avisaremos por e-mail quando o preço baixar." });

  const base = site?.origin ?? "https://www.listaoferta.com.br";
  const confirm = `${base}/alerta/confirmar?t=${alert.token}`;
  const cancel = `${base}/alerta/cancelar?t=${alert.token}`;
  try {
    await sendEmail(
      email,
      `Confirme seu alerta de preço: ${product.title.slice(0, 60)}`,
      emailLayout(
        "Confirme seu alerta de preço",
        `<p style="margin:0 0 12px">Vamos avisar quando <strong>${esc(product.title)}</strong> chegar a <strong>${formatPrice(target)}</strong> ou menos (hoje: ${formatPrice(product.min_price)}).</p>
         <p style="margin:20px 0"><a href="${confirm}" style="background:#f7a401;color:#03183a;padding:12px 22px;border-radius:10px;font-weight:bold;text-decoration:none">Confirmar alerta</a></p>
         <p style="margin:0;font-size:13px;color:#64748b">Se não foi você, ignore este e-mail: nada será enviado sem a confirmação.</p>`,
        `Você recebeu este e-mail porque pediu um alerta de preço no ListaOferta. <a href="${cancel}" style="color:#164e86">Cancelar alerta</a>.`,
      ),
    );
  } catch (e) {
    console.error("[alerta] envio", e);
    return json({ ok: false, error: "Não foi possível enviar o e-mail de confirmação." }, 502);
  }
  return json({ ok: true, message: "Enviamos um e-mail para confirmar o alerta. Confira sua caixa de entrada." });
};
