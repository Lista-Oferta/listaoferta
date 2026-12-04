import { useState } from "react";
import { FORMATS, KINDS, STYLES, type Brand, type Format, type PostKind, type StyleKey } from "../../shared/types";
import { api } from "../api";

export default function Create({ brand, ai, onCreated }: { brand: Brand; ai: { copy: boolean }; onCreated: (id: string) => void }) {
  const [link, setLink] = useState("");
  const [format, setFormat] = useState<Format>("feed");
  const [kind, setKind] = useState<PostKind>("oferta");
  const [style, setStyle] = useState<StyleKey>(brand.style);
  const [busy, setBusy] = useState<"" | "link" | "auto">("");
  const [error, setError] = useState("");

  async function create(auto: boolean) {
    setBusy(auto ? "auto" : "link");
    setError("");
    try {
      const { post } = await api.create({ link: auto ? undefined : link, auto, format, style, kind });
      onCreated(post.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold">Criar post</h1>
        <p className="mt-1 text-sm text-slate-600">
          Cole o link de um produto ou deixe o Studio escolher uma oferta com bom desconto. Os textos são gerados{" "}
          {ai.copy ? "pela IA" : "por regras (a IA entra quando a chave da OpenAI for configurada)"} e você pode editar tudo depois.
        </p>
      </div>

      <div className="card space-y-4">
        <div>
          <span className="label">Tipo de post</span>
          <div className="grid gap-2 sm:grid-cols-4">
            {(Object.keys(KINDS) as PostKind[]).map((k) => (
              <button key={k} onClick={() => setKind(k)} className={`rounded-xl border p-3 text-left text-sm ${kind === k ? "border-slate-900 ring-2 ring-slate-900" : "border-slate-300 bg-white"}`}>
                <span className="block font-semibold">{KINDS[k].name}</span>
                <span className="block text-xs text-slate-500">{KINDS[k].description}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="label">Formato</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(FORMATS) as Format[]).map((f) => (
              <button key={f} onClick={() => setFormat(f)} className={`btn ${format === f ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"}`}>
                {FORMATS[f].name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="label">Estilo</span>
          <div className="grid gap-2 sm:grid-cols-4">
            {(Object.keys(STYLES) as StyleKey[]).map((s) => (
              <button key={s} onClick={() => setStyle(s)} className={`rounded-xl border p-3 text-left text-sm ${style === s ? "border-slate-900 ring-2 ring-slate-900" : "border-slate-300 bg-white"}`}>
                <span className="block font-semibold">{STYLES[s].name}</span>
                <span className="block text-xs text-slate-500">{STYLES[s].description}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {kind === "cupons" ? (
        <div className="card flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <div className="flex-1">
            <p className="font-semibold">Cupons da semana</p>
            <p className="text-sm text-slate-600">Os melhores cupons ativos agora, 1 por loja (até 6), com o aviso do lote de cupons.</p>
          </div>
          <button className="btn-accent shrink-0" onClick={() => create(true)} disabled={!!busy}>{busy === "auto" ? "Montando…" : "Criar post de cupons"}</button>
        </div>
      ) : (
      <>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (link.trim()) create(false);
        }}
      >
        <label className="label" htmlFor="link">Link do produto no ListaOferta</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="link" className="field" placeholder="https://www.listaoferta.com.br/produto/..." value={link} onChange={(e) => setLink(e.target.value)} />
          <button className="btn-dark shrink-0" disabled={!link.trim() || !!busy}>{busy === "link" ? "Criando…" : "Criar com este produto"}</button>
        </div>
      </form>

      <div className="card flex flex-col items-start gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <p className="font-semibold">Escolher uma oferta automaticamente</p>
          <p className="text-sm text-slate-600">
            Desconto de pelo menos {brand.auto.minDiscount}%, preço a partir de R$ {brand.auto.minPrice}, com foto, sem repetir produtos dos últimos 45 dias.
          </p>
        </div>
        <button className="btn-accent shrink-0" onClick={() => create(true)} disabled={!!busy}>{busy === "auto" ? "Procurando…" : "Escolher oferta"}</button>
      </div>
      </>
      )}

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}
