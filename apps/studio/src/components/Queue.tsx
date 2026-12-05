import { useEffect, useState } from "react";
import { brl, FORMATS, type Post } from "../../shared/types";
import { api } from "../api";

const FILTERS: [string, string][] = [
  ["", "Todos"],
  ["aguardando", "Aguardando aprovação"],
  ["rascunho", "Rascunhos"],
  ["aprovado", "Aprovados"],
  ["agendado", "Agendados"],
  ["publicado", "Publicados"],
  ["descartado", "Descartados"],
];

const BADGE: Record<Post["status"], string> = {
  rascunho: "bg-slate-100 text-slate-700",
  aguardando: "bg-amber-100 text-amber-800",
  aprovado: "bg-emerald-100 text-emerald-800",
  agendado: "bg-violet-100 text-violet-800",
  publicando: "bg-sky-50 text-sky-700",
  publicado: "bg-sky-100 text-sky-800",
  descartado: "bg-slate-100 text-slate-400",
  erro: "bg-red-100 text-red-700",
};

export default function Queue({ onOpen }: { onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState("");
  const [posts, setPosts] = useState<Post[] | null>(null);

  useEffect(() => {
    setPosts(null);
    api.posts(filter || undefined).then((r) => setPosts(r.posts));
  }, [filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-2xl font-bold">Posts</h1>
        {FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`btn ${filter === k ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"}`}>{l}</button>
        ))}
      </div>
      {!posts ? (
        <p className="text-slate-500">Carregando…</p>
      ) : posts.length === 0 ? (
        <p className="card text-slate-500">Nenhum post aqui ainda.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {posts.map((p) => (
            <button key={p.id} onClick={() => onOpen(p.id)} className="card !p-0 overflow-hidden text-left transition hover:shadow-lg">
              <div className="relative flex aspect-[4/5] items-center justify-center bg-slate-50">
                {!p.images[0] && p.status === "aguardando" && (
                  <span className="absolute inset-x-3 top-3 rounded-lg bg-slate-900/80 px-2 py-1 text-center text-xs font-semibold text-white">
                    Gerando a arte… (até alguns minutos)
                  </span>
                )}
                {p.images[0] ? (
                  <img src={p.images[0]} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : p.product.image ? (
                  <img src={p.product.image} alt="" className="h-2/3 w-2/3 object-contain opacity-80" loading="lazy" referrerPolicy="no-referrer" />
                ) : null}
                {/* Reels: mostra se o vídeo já existe (passe o mouse para ver) */}
                {p.format === "reels" && p.video_url && (
                  <video src={p.video_url} poster={p.images[0]} muted loop playsInline preload="none" className="absolute inset-0 h-full w-full object-cover opacity-0 transition hover:opacity-100" onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.pause()} />
                )}
                {p.format === "reels" && (
                  <span className={`absolute bottom-3 left-3 rounded-full px-2 py-0.5 text-xs font-semibold ${p.video_url ? "bg-emerald-600 text-white" : "bg-amber-400 text-amber-950"}`}>
                    {p.video_url ? "▶ vídeo pronto" : p.status === "agendado" ? "gerando vídeo…" : "Reels sem vídeo"}
                  </span>
                )}
              </div>
              <div className="space-y-1 p-4">
                <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[p.status]}`}>{p.status}</span>
                <p className="line-clamp-2 text-sm font-semibold">{p.copy.headline} · {p.product.title}</p>
                <p className="text-xs text-slate-500">
                  {brl(p.product.price)} · {p.product.store.name} · {FORMATS[p.format].name} · {p.origin === "auto" ? "auto" : "manual"} ·{" "}
                  {new Date(p.created_at).toLocaleDateString("pt-BR")}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
