export const PRODUCTS_PER_SITEMAP = 20_000;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function xmlResponse(body: string, maxAge = 21600) {
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": `public, max-age=3600, s-maxage=${maxAge}` },
  });
}

export function urlset(urls: { loc: string; lastmod?: string; priority?: string }[]) {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls
      .map((u) => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}${u.priority ? `<priority>${u.priority}</priority>` : ""}</url>`)
      .join("\n") +
    `\n</urlset>\n`
  );
}

export function sitemapindex(locs: string[]) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    locs.map((l) => `<sitemap><loc>${esc(l)}</loc><lastmod>${today}</lastmod></sitemap>`).join("\n") +
    `\n</sitemapindex>\n`
  );
}
