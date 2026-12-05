import { useEffect, useMemo, useState } from "react";
import { brl, FORMATS, KINDS, type Format, type Post, type PostKind } from "../../shared/types";
import { api } from "../api";

/**
 * Posts em quadro (estilo kanban): cada coluna é uma etapa, com o que falta fazer.
 *  Para revisar → Com problema → Na fila para publicar → Publicados (e os descartados, recolhidos).
 */
type Col = "revisar" | "problema" | "fila" | "publicado";
const COLS: { key: Col; title: string; hint: string; color: string }[] = [
  { key: "revisar", title: "Para revisar", hint: "Abra, confira a arte e aprove.", color: "border-amber-300 bg-amber-50/60" },
  { key: "problema", title: "Com problema", hint: "Não foi publicado. Veja o motivo: recrie, publique de novo ou descarte.", color: "border-red-300 bg-red-50/60" },
  { key: "fila", title: "Na fila para publicar", hint: "Aprovados: falta publicar, estão agendados ou gerando o vídeo.", color: "border-violet-300 bg-violet-50/60" },
  { key: "publicado", title: "Publicados", hint: "Já no ar (os 60 mais recentes).", color: "border-emerald-300 bg-emerald-50/60" },
];
const colOf = (p: Post): Col | null =>
  p.status === "rascunho" || p.status === "aguardando" ? "revisar" : p.status === "erro" ? "problema" : p.status === "publicado" ? "publicado" : p.status === "descartado" ? null : "fila";

const fmtDate = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** O que está acontecendo com o post, em palavras simples. */
function stateLine(p: Post): { text: string; tone: string } {
  const reelsWait = p.format === "reels" && !p.video_url;
  switch (p.status) {
    case "rascunho":
      return { text: "Rascunho criado por você: falta aprovar", tone: "text-slate-600" };
    case "aguardando":
      return p.images.length
        ? { text: "Automático: arte pronta, falta sua aprovação", tone: "text-amber-700" }
        : { text: "Automático: gerando a arte…", tone: "text-amber-700" };
    case "erro":
      return { text: (p.error ?? "Falhou ao publicar").replace(/^Não publicado: /, ""), tone: "text-red-700" };
    case "aprovado":
      return reelsWait ? { text: "Aprovado: falta o vídeo (gera ao publicar)", tone: "text-violet-700" } : { text: "Aprovado: falta publicar", tone: "text-violet-700" };
    case "agendado":
      return reelsWait
        ? { text: "Gerando o vídeo; publica sozinho quando ficar pronto", tone: "text-violet-700" }
        : { text: `Agendado para ${p.scheduled_at ? fmtDate(p.scheduled_at) : "—"}`, tone: "text-violet-700" };
    case "publicando":
      return { text: "Publicando agora…", tone: "text-sky-700" };
    case "publicado":
      return { text: `Publicado em ${p.published_at ? fmtDate(p.published_at) : "—"}`, tone: "text-emerald-700" };
    default:
      return { text: "Descartado", tone: "text-slate-400" };
  }
}

export default function Queue({ onOpen }: { onOpen: (id: string) => void }) {
  const [active, setActive] = useState<Post[] | null>(null);
  const [published, setPublished] = useState<Post[]>([]);
  const [discarded, setDiscarded] = useState<Post[] | null>(null);
  const [showDiscarded, setShowDiscarded] = useState(false);
  const [format, setFormat] = useState<Format | "">("");
  const [kind, setKind] = useState<PostKind | "">("");
  const [busy, setBusy] = useState("");

  const load = () => {
    api.posts("rascunho,aguardando,erro,aprovado,agendado,publicando").then((r) => setActive(r.posts));
    api.posts("publicado").then((r) => setPublished(r.posts));
    if (showDiscarded) api.posts("descartado").then((r) => setDiscarded(r.posts));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (showDiscarded && !discarded) api.posts("descartado").then((r) => setDiscarded(r.posts));
  }, [showDiscarded]); // eslint-disable-line react-hooks/exhaustive-deps
  // atualiza sozinho enquanto há algo em andamento (arte, vídeo ou publicação)
  useEffect(() => {
    const moving = (active ?? []).some((p) => p.status === "publicando" || p.status === "agendado" || (p.status === "aguardando" && !p.images.length));
    if (!moving) return;
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const match = (p: Post) => (!format || p.format === format) && (!kind || (p.kind ?? "oferta") === kind);
  const byCol = useMemo(() => {
    const out: Record<Col, Post[]> = { revisar: [], problema: [], fila: [], publicado: [] };
    for (const p of [...(active ?? []), ...published]) {
      const c = colOf(p);
      if (c && match(p)) out[c].push(p);
    }
    return out;
  }, [active, published, format, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const discard = async (p: Post) => {
    setBusy(p.id);
    try {
      await api.update(p.id, { status: "descartado" });
      setActive((a) => (a ?? []).filter((x) => x.id !== p.id));
      setDiscarded((d) => (d ? [{ ...p, status: "descartado" }, ...d] : d));
    } finally {
      setBusy("");
    }
  };

  const Card = ({ p }: { p: Post }) => {
    const st = stateLine(p);
    const canDiscard = ["rascunho", "aguardando", "erro", "aprovado"].includes(p.status);
    return (
      <div className="group relative rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
        <button onClick={() => onOpen(p.id)} className="flex w-full gap-3 p-2.5 text-left">
          <div className="relative h-24 w-[4.8rem] shrink-0 overflow-hidden rounded-lg bg-slate-100">
            {p.images[0] ? (
              <img src={p.images[0]} alt="" className="h-full w-full object-cover" loading="lazy" />
            ) : p.product.image ? (
              <img src={p.product.image} alt="" className="h-full w-full object-contain p-2 opacity-70" loading="lazy" referrerPolicy="no-referrer" />
            ) : null}
            {p.format === "reels" && (
              <span className={`absolute bottom-1 left-1 rounded px-1 text-[10px] font-bold ${p.video_url ? "bg-emerald-600 text-white" : "bg-amber-400 text-amber-950"}`}>{p.video_url ? "▶ vídeo" : "sem vídeo"}</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap gap-1 text-[10px] font-semibold uppercase tracking-wide">
              <span className="rounded bg-slate-900 px-1.5 py-0.5 text-white">{FORMATS[p.format].name.split(" ")[0]}{p.extra?.alsoStory ? " + Story" : ""}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{KINDS[p.kind ?? "oferta"].name}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500">{p.origin === "auto" ? "auto" : "manual"}</span>
            </div>
            <p className="line-clamp-2 text-sm font-semibold leading-snug">{p.kind === "cupons" ? p.copy.headline : p.product.title}</p>
            <p className={`line-clamp-2 text-xs ${st.tone}`}>{st.text}</p>
            <p className="text-[11px] text-slate-400">
              {p.kind !== "cupons" && `${brl(p.product.price)} · ${p.product.store.name} · `}criado {fmtDate(p.created_at)}
            </p>
          </div>
        </button>
        {(p.status === "publicado" || canDiscard) && (
          <div className="flex gap-3 border-t border-slate-100 px-3 py-1.5 text-xs">
            {Object.entries(p.publish_results ?? {}).map(([t, r]) =>
              r?.id && r.url ? (
                <a key={t} href={r.url} target="_blank" rel="noreferrer" className="text-sky-700 underline">
                  {t === "instagram" ? "ver no Instagram" : "ver no Facebook"}
                </a>
              ) : null,
            )}
            {canDiscard && (
              <button className="ml-auto text-slate-500 underline hover:text-red-600" disabled={busy === p.id} onClick={() => discard(p)}>
                {busy === p.id ? "descartando…" : "descartar"}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-2xl font-bold">Posts</h1>
        <select className="field !w-auto !py-1.5 text-sm" value={format} onChange={(e) => setFormat(e.target.value as Format | "")}>
          <option value="">Todos os formatos</option>
          {(Object.keys(FORMATS) as Format[]).map((f) => <option key={f} value={f}>{FORMATS[f].name}</option>)}
        </select>
        <select className="field !w-auto !py-1.5 text-sm" value={kind} onChange={(e) => setKind(e.target.value as PostKind | "")}>
          <option value="">Todos os tipos</option>
          {(Object.keys(KINDS) as PostKind[]).map((k) => <option key={k} value={k}>{KINDS[k].name}</option>)}
        </select>
        <button className="btn border border-slate-300 bg-white text-sm" onClick={load}>Atualizar</button>
      </div>

      {!active ? (
        <p className="text-slate-500">Carregando…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLS.map((c) => (
            <section key={c.key} className={`flex min-h-40 flex-col rounded-2xl border-t-4 ${c.color} p-3`}>
              <div className="mb-2">
                <h2 className="flex items-center justify-between font-display font-bold">
                  {c.title}
                  <span className="rounded-full bg-white px-2 text-xs font-semibold text-slate-600">{byCol[c.key].length}</span>
                </h2>
                <p className="text-xs text-slate-500">{c.hint}</p>
              </div>
              <div className="space-y-2 xl:max-h-[70vh] xl:overflow-y-auto xl:pr-1">
                {byCol[c.key].length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 p-3 text-center text-xs text-slate-400">Nada aqui.</p>
                ) : (
                  byCol[c.key].map((p) => <Card key={p.id} p={p} />)
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <div>
        <button className="text-sm text-slate-500 underline" onClick={() => setShowDiscarded(!showDiscarded)}>
          {showDiscarded ? "Esconder descartados" : "Ver descartados"}
        </button>
        {showDiscarded && (
          <div className="mt-3 grid gap-2 opacity-70 sm:grid-cols-2 lg:grid-cols-4">
            {!discarded ? <p className="text-sm text-slate-500">Carregando…</p> : discarded.filter(match).map((p) => <Card key={p.id} p={p} />)}
            {discarded && discarded.filter(match).length === 0 && <p className="text-sm text-slate-400">Nenhum descartado.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
