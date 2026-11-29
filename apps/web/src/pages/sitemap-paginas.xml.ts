import type { APIRoute } from "astro";
import { categoryUrl, getCategories } from "../lib/catalog";
import { urlset, xmlResponse } from "../lib/sitemap";

export const GET: APIRoute = async ({ site }) => {
  const urls = [
    { loc: new URL("/", site).href, priority: "1.0" },
    { loc: new URL("/cupons", site).href, priority: "0.9" },
  ];
  for (const c of await getCategories()) {
    if (c.products > 0) urls.push({ loc: new URL(categoryUrl(c), site).href, priority: "0.8" });
  }
  return xmlResponse(urlset(urls));
};
