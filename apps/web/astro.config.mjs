// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

// https://astro.build/config
export default defineConfig({
  // TODO: confirmar o domínio final (usado em canonical, sitemap e JSON-LD)
  site: "https://www.listaoferta.com.br",
  output: "server",
  adapter: cloudflare(),
  integrations: [react(), mdx()],
  vite: {
    plugins: [tailwindcss()],
    // Versão do build: entra na chave do cache de borda, então cada deploy invalida o HTML antigo
    define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  },
});
