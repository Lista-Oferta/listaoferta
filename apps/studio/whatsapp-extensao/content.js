// Botão "ListaOferta" no WhatsApp Web: escolhe um post do Studio, anexa a arte e escreve o texto no canal aberto.
// Não envia nada: quem publica é a pessoa (confere e dá Enter).
(() => {
  if (window.__loWhatsapp) return;
  window.__loWhatsapp = true;

  const ask = (msg) =>
    new Promise((resolve, reject) =>
      chrome.runtime.sendMessage(msg, (r) => (r?.ok ? resolve(r.data) : reject(new Error(r?.error || "sem resposta da extensão")))),
    );
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) k === "onclick" ? (e.onclick = v) : e.setAttribute(k, v);
    for (const k of kids) e.append(k);
    return e;
  };

  // ---------- interface
  const btn = el("button", { class: "lo-wa-btn", title: "Posts do ListaOferta" }, "🛒 ListaOferta");
  const panel = el("div", { class: "lo-wa-panel", hidden: "" });
  const status = el("div", { class: "lo-wa-status" });
  const list = el("div", { class: "lo-wa-list" });
  panel.append(
    el("div", { class: "lo-wa-head" }, el("strong", {}, "Posts do Studio"), el("button", { class: "lo-wa-x", onclick: () => (panel.hidden = true) }, "×")),
    el("p", { class: "lo-wa-tip" }, "Abra o seu canal, escolha o post e clique em Preparar. Depois confira e dê Enter."),
    status,
    list,
  );
  document.body.append(btn, panel);
  const say = (t, kind = "") => {
    status.textContent = t;
    status.className = `lo-wa-status ${kind}`;
  };

  btn.onclick = async () => {
    panel.hidden = !panel.hidden;
    if (panel.hidden) return;
    say("Carregando…");
    list.replaceChildren();
    try {
      const { posts } = await ask({ type: "posts" });
      say(posts.length ? "" : "Nenhum post aprovado ou publicado no Studio.");
      for (const p of posts) {
        const prep = el("button", { class: "lo-wa-prep" }, p.sentAt ? "Preparar de novo" : "Preparar");
        prep.onclick = () => prepare(p, prep);
        // miniatura: se o CSP do WhatsApp bloquear o endereço, baixa pela extensão
        const thumb = el("img", { src: p.image, alt: "" });
        thumb.onerror = () => {
          thumb.onerror = null;
          ask({ type: "image", url: p.image }).then((d) => (thumb.src = `data:${d.type};base64,${d.base64}`)).catch(() => thumb.remove());
        };
        list.append(
          el(
            "div",
            { class: `lo-wa-item${p.sentAt ? " sent" : ""}` },
            thumb,
            el("div", { class: "lo-wa-info" }, el("b", {}, p.title), el("small", {}, `${new Date(p.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${p.sentAt ? " · ✓ já preparado" : ""}`), prep),
          ),
        );
      }
    } catch (e) {
      say(e.message, "err");
    }
  };

  // ---------- WhatsApp Web
  /** Caixa de mensagem do chat/canal aberto (rodapé). */
  const composer = () => document.querySelector('footer div[contenteditable="true"]');
  const editables = () => [...document.querySelectorAll('div[contenteditable="true"]')];

  function paste(target, data) {
    target.focus();
    target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }

  async function prepare(p, button) {
    const box = composer();
    if (!box) return say("Abra o canal do WhatsApp primeiro (a caixa de mensagem precisa estar na tela).", "err");
    button.disabled = true;
    try {
      say("Baixando a arte…");
      const img = await ask({ type: "image", url: p.image });
      const bytes = Uint8Array.from(atob(img.base64), (c) => c.charCodeAt(0));
      const ext = img.type.includes("jpeg") ? "jpg" : img.type.split("/")[1] || "png";
      const file = new File([bytes], `listaoferta.${ext}`, { type: img.type });

      // 1. cola a imagem no chat: abre a tela de envio de mídia com a caixa de legenda
      const before = new Set(editables());
      const dt = new DataTransfer();
      dt.items.add(file);
      paste(box, dt);

      // 2. espera a caixa de legenda da tela de mídia aparecer
      let caption = null;
      for (let i = 0; i < 40 && !caption; i++) {
        await sleep(250);
        caption = editables().find((e) => !before.has(e) && e.offsetParent !== null) ?? null;
      }
      if (!caption) throw new Error("A tela da imagem não abriu. Clique no chat do canal e tente de novo.");

      // 3. escreve o texto (colar mantém as quebras de linha)
      const txt = new DataTransfer();
      txt.setData("text/plain", p.text);
      paste(caption, txt);
      await sleep(300);
      if (!caption.textContent.trim()) document.execCommand("insertText", false, p.text);

      await ask({ type: "sent", id: p.id }).catch(() => {});
      say("Pronto! Confira a arte e o texto e dê Enter para publicar.", "ok");
      panel.hidden = true;
    } catch (e) {
      say(e.message, "err");
    } finally {
      button.disabled = false;
    }
  }
})();
