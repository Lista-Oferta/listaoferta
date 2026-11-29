/**
 * Envio de e-mail (Resend). Sem RESEND_API_KEY, os alertas ficam desligados no site.
 * Configuração: docs/alertas-de-preco.md
 */
import { getEnv } from "./env";

export function emailEnabled() {
  const { RESEND_API_KEY } = getEnv();
  return !!RESEND_API_KEY;
}

export async function sendEmail(to: string, subject: string, html: string) {
  const { RESEND_API_KEY, ALERT_FROM } = getEnv();
  if (!RESEND_API_KEY) throw new Error("e-mail não configurado");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: ALERT_FROM || "ListaOferta <alertas@listaoferta.com.br>", to: [to], subject, html }),
  });
  if (!res.ok) throw new Error(`resend: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Layout simples e legível em qualquer cliente de e-mail. */
export function emailLayout(title: string, body: string, footer: string) {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f7fb;font-family:Arial,Helvetica,sans-serif;color:#03183a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#03183a;padding:18px 24px;color:#ffffff;font-size:18px;font-weight:bold">Lista<span style="color:#f7a401">Oferta</span></td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding:16px 24px;background:#f5f7fb;font-size:12px;color:#64748b">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

export { esc };
