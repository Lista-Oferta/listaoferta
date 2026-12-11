// Busca os posts e as imagens fora da página do WhatsApp (o CSP do WhatsApp Web bloqueia outros domínios).
const DEFAULT_URL = "https://listaoferta-studio.listaoferta-web.workers.dev";

async function config() {
  const { studioUrl, token } = await chrome.storage.local.get(["studioUrl", "token"]);
  return { url: (studioUrl || DEFAULT_URL).replace(/\/$/, ""), token: token || "" };
}

async function api(path, init = {}) {
  const { url, token } = await config();
  if (!token) throw new Error("Configure a senha do Studio: clique no ícone da extensão.");
  const r = await fetch(`${url}/api/${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Studio respondeu ${r.status}`);
  return body;
}

async function imageData(url) {
  if (!/^https:\/\/bcavddmyxkodslzhlnzl\.supabase\.co\//.test(url)) throw new Error("imagem de endereço desconhecido");
  const r = await fetch(url);
  if (!r.ok) throw new Error(`imagem: HTTP ${r.status}`);
  const type = r.headers.get("content-type") || "image/png";
  const bytes = new Uint8Array(await r.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { type, base64: btoa(bin) };
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const run = async () => {
    if (msg.type === "posts") return api("whatsapp");
    if (msg.type === "image") return imageData(msg.url);
    if (msg.type === "sent") return api(`whatsapp/${msg.id}`, { method: "POST" });
    throw new Error("mensagem desconhecida");
  };
  run().then((data) => reply({ ok: true, data }), (e) => reply({ ok: false, error: e.message }));
  return true; // resposta assíncrona
});
