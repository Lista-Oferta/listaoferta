/**
 * Teste rápido pós-deploy: abre as páginas principais e um produto real tirado da home.
 *   node apps/web/scripts/smoke.mjs [https://www.listaoferta.com.br]
 * Sai com código 1 se alguma página falhar (status diferente do esperado ou mensagem de erro na página).
 */
const base = (process.argv[2] ?? "https://www.listaoferta.com.br").replace(/\/$/, "");
const bust = `smoke=${Date.now()}`;

const checks = [
  ["/", 200],
  ["/moda", 200],
  ["/moda/moda-infantil", 200],
  ["/livros/hqs-mangas", 200],
  ["/busca?q=tenis", 200],
  ["/busca?q=teniss", 200],
  ["/cupons", 200],
  ["/c/moda", 301],
  ["/sitemap.xml", 200],
  ["/nao-existe-xyz", 404],
];

let failed = 0;
async function check(path, expected) {
  const url = `${base}${path}${path.includes("?") ? "&" : "?"}${bust}`;
  const t0 = Date.now();
  const res = await fetch(url, { redirect: "manual" });
  const body = res.status === 200 ? await res.text() : "";
  const bad = res.status !== expected || /Não foi possível buscar agora/.test(body);
  if (bad) failed++;
  console.log(`${bad ? "FALHOU" : "ok    "} ${res.status} ${Date.now() - t0}ms ${path}`);
  return body;
}

const home = await check(...checks[0]);
for (const c of checks.slice(1)) await check(...c);

const products = [...home.matchAll(/href="(\/produto\/[^"]+)"/g)].map((m) => m[1]).slice(0, 3);
if (!products.length) {
  failed++;
  console.log("FALHOU nenhum produto encontrado na home");
}
for (const p of products) await check(p, 200);

console.log(failed ? `\n${failed} falha(s)` : "\ntudo ok");
process.exit(failed ? 1 : 0);
