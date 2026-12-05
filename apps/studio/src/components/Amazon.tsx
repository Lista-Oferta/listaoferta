import { useEffect, useState } from "react";
import { api, type AmazonPick } from "../api";

/** Foto pública da Amazon pelo ASIN (a mesma que o site usa quando a imagem fica vazia). */
const autoImage = (asin: string) => `https://m.media-amazon.com/images/P/${asin}.01._SCLZZZZZZZ_SX500_.jpg`;

/**
 * Destaques Amazon: você cola links de produtos do Amazon Associados (SiteStripe) e o site mostra a vitrine
 * "Destaques Amazon" na home, com foto, nome e o botão "Ver preço na Amazon" (sem preço: regra do Associados).
 */
export default function Amazon() {
  const [picks, setPicks] = useState<AmazonPick[] | null>(null);
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => api.amazon().then((r) => setPicks(r.picks)).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => void load(), []);

  const add = async () => {
    setBusy("add");
    setMsg(null);
    try {
      const { pick } = await api.addAmazon({ link: link.trim(), title: title.trim(), ...(image.trim() ? { image: image.trim() } : {}) });
      setPicks((p) => [pick, ...(p ?? []).filter((x) => x.asin !== pick.asin)]);
      setLink("");
      setTitle("");
      setImage("");
      setMsg({ ok: true, text: `Adicionado (${pick.asin}). Aparece na home em até 30 min (cache do site).` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  };

  const toggle = async (p: AmazonPick) => {
    setBusy(p.asin);
    try {
      const { pick } = await api.updateAmazon(p.asin, { active: !p.active });
      setPicks((all) => (all ?? []).map((x) => (x.asin === p.asin ? pick : x)));
    } finally {
      setBusy("");
    }
  };

  const remove = async (p: AmazonPick) => {
    setBusy(p.asin);
    try {
      await api.removeAmazon(p.asin);
      setPicks((all) => (all ?? []).filter((x) => x.asin !== p.asin));
    } finally {
      setBusy("");
    }
  };

  const toTop = async (p: AmazonPick) => {
    setBusy(p.asin);
    try {
      const top = Math.max(0, ...(picks ?? []).map((x) => x.position)) + 1;
      const { pick } = await api.updateAmazon(p.asin, { position: top });
      setPicks((all) => [pick, ...(all ?? []).filter((x) => x.asin !== p.asin)]);
    } finally {
      setBusy("");
    }
  };

  const active = (picks ?? []).filter((p) => p.active).length;

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
      <section className="card space-y-3 self-start">
        <h1 className="font-display text-xl font-bold">Destaques Amazon</h1>
        <p className="text-sm text-slate-600">
          Na Amazon, abra o produto e, na barra <b>SiteStripe</b>, clique em <b>Texto</b> e copie o link curto. Cole aqui com o nome do produto. Ele entra na vitrine
          “Destaques Amazon” da home, com o botão “Ver preço na Amazon” pelo seu link de afiliado.
        </p>
        <label className="label">Link do produto</label>
        <input className="field" placeholder="https://amzn.to/… ou https://link.amazon/…" value={link} onChange={(e) => setLink(e.target.value)} />
        <label className="label">Nome do produto</label>
        <input className="field" placeholder="Ex.: Echo Dot 5ª geração com Alexa" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        <label className="label">Foto (opcional)</label>
        <input className="field" placeholder="Endereço da imagem (SiteStripe → Imagem)" value={image} onChange={(e) => setImage(e.target.value)} />
        <p className="text-xs text-slate-500">Sem foto, o site usa a foto pública da Amazon. Se ela não aparecer na lista ao lado, cole aqui o endereço da imagem.</p>
        <button className="btn-dark w-full" disabled={busy === "add" || !link.trim() || title.trim().length < 3} onClick={add}>
          {busy === "add" ? "Adicionando…" : "Adicionar à vitrine"}
        </button>
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
        <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          <b>Por que sem preço?</b> Sem a API da Amazon, a regra do Associados não permite mostrar preço copiado (ele muda o tempo todo). Quando você tiver 3 vendas
          e a API for liberada, a vitrine pode passar a ser automática e com preço.
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Na vitrine</h2>
          <span className="text-sm text-slate-500">{active} ativo(s) · a home mostra os 12 primeiros</span>
        </div>
        {!picks ? (
          <p className="text-slate-500">Carregando…</p>
        ) : picks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">Nenhum produto ainda. Cole o primeiro link ao lado.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {picks.map((p) => (
              <li key={p.asin} className={`flex gap-3 rounded-xl border border-slate-200 bg-white p-2.5 ${p.active ? "" : "opacity-50"}`}>
                <img src={p.image || autoImage(p.asin)} alt="" referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-lg object-contain" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="line-clamp-2 text-sm font-semibold leading-snug">{p.title}</p>
                  <p className="text-[11px] text-slate-400">
                    {p.asin} · <a href={p.url} target="_blank" rel="noreferrer" className="underline">abrir link</a>
                  </p>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <button className="text-sky-700 underline" disabled={busy === p.asin} onClick={() => toTop(p)}>
                      pôr no início
                    </button>
                    <button className="text-slate-600 underline" disabled={busy === p.asin} onClick={() => toggle(p)}>
                      {p.active ? "pausar" : "voltar à vitrine"}
                    </button>
                    <button className="text-red-600 underline" disabled={busy === p.asin} onClick={() => remove(p)}>
                      apagar
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
