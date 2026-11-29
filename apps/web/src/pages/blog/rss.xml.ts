import type { APIRoute } from "astro";
import { getPosts, postUrl } from "../../lib/blog";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const GET: APIRoute = async ({ site }) => {
  const posts = (await getPosts()).slice(0, 50);
  const items = posts
    .map(
      (p) => `<item><title>${esc(p.data.title)}</title><link>${new URL(postUrl(p), site).href}</link><guid>${new URL(postUrl(p), site).href}</guid><pubDate>${p.data.date.toUTCString()}</pubDate><description>${esc(p.data.description)}</description></item>`,
    )
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Blog ListaOferta</title><link>${new URL("/blog", site).href}</link><description>Guias de compra, comparativos e cupons de desconto.</description><language>pt-br</language>${items}</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
};
