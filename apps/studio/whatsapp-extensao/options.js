const $ = (id) => document.getElementById(id);
chrome.storage.local.get(["studioUrl", "token"]).then(({ studioUrl, token }) => {
  $("url").value = studioUrl || "https://listaoferta-studio.listaoferta-web.workers.dev";
  $("token").value = token || "";
});
$("save").onclick = async () => {
  await chrome.storage.local.set({ studioUrl: $("url").value.trim(), token: $("token").value.trim() });
  $("msg").textContent = "Salvo. Abra (ou recarregue) o WhatsApp Web.";
};
