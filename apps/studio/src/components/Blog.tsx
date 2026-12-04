import { useEffect, useState } from "react";
import { DEFAULT_BLOG, MAX_BLOG_PER_DAY, WEEKDAYS, type BlogConfig, type BlogPostRow, type Brand } from "../../shared/types";
import { api } from "../api";

const SITE = "https://www.listaoferta.com.br";
const STATUS: Record<BlogPostRow["status"], [string, string]> = {
  publicado: ["publicado", "bg-sky-100 text-sky-800"],
  rascunho: ["rascunho", "bg-slate-100 text-slate-700"],
  descartado: ["fora do ar", "bg-slate-100 text-slate-400"],
};

/** Blog automático: dias, horário, assuntos (fila ou automáticos) e a lista de posts. */
export default function Blog({ brand, onSaved }: { brand: Brand; onSaved: (b: Brand) => void }) {
  const [cfg, setCfg] = useState<BlogConfig>({ ...DEFAULT_BLOG, ...(brand.blog ?? {}) });
  const [topicsText, setTopicsText] = useState((brand.blog?.topics ?? []).join("\n"));
  const [posts, setPosts] = useState<BlogPostRow[] | null>(null);
  const [topic, setTopic] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = () => api.blog().then((r) => setPosts(r.posts)).catch((e) => setMsg(e.message));
  useEffect(() => {
    load();
  }, []);

  const set = (p: Partial<BlogConfig>) => setCfg((c) => ({ ...c, ...p }));
  const weekOn = !!cfg.week && Object.values(cfg.week).some((h) => h.length);
  const [showWeek, setShowWeek] = useState(weekOn);
  const hoursOf = (d: number) => cfg.week?.[String(d)] ?? [];
  const setHours = (d: number, hours: number[]) => set({ week: { ...(cfg.week ?? {}), [String(d)]: [...hours].sort((a, b) => a - b).slice(0, 10) } });
  const toggleDay = (d: number) => set({ days: cfg.days.includes(d) ? cfg.days.filter((x) => x !== d) : [...cfg.days, d].sort() });

  const save = async () => {
    setBusy("salvar");
    setMsg("");
    try {
      const topics = topicsText.split("\n").map((t) => t.trim()).filter(Boolean);
      const { brand: b } = await api.saveBrand({ blog: { ...cfg, topics } });
      onSaved(b);
      setMsg("Configuração salva.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const generate = async () => {
    setBusy("gerar");
    setMsg("");
    try {
      await api.blogGenerate(topic.trim() || undefined);
      setMsg("Pedido enviado: o post fica pronto em 2 a 5 minutos e aparece na lista abaixo (atualize a página).");
      setTopic("");
    } catch (e) {
      setMsg((e as Error).message);
      const { brand: b } = await api.brand().catch(() => ({ brand: null }));
      if (b?.blog) setTopicsText((b.blog.topics ?? []).join("\n"));
    } finally {
      setBusy("");
    }
  };

  const status = async (slug: string, s: BlogPostRow["status"]) => {
    setBusy(slug);
    try {
      await api.blogStatus(slug, s);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">Blog automático</h1>

      <section className="card space-y-4">
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={cfg.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Publicar posts no blog automaticamente
        </label>

        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={showWeek}
            onChange={(e) => {
              setShowWeek(e.target.checked);
              if (e.target.checked && !weekOn) set({ week: Object.fromEntries(cfg.days.map((d) => [String(d), Array.from({ length: cfg.perDay ?? 1 }, () => cfg.hour)])) });
              if (!e.target.checked) set({ week: {} });
            }}
          />
          Horários diferentes em cada dia (quantos posts quiser)
        </label>

        {showWeek && (
          <div className="space-y-2">
            {WEEKDAYS.map((dn, d) => (
              <div key={dn} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2 text-sm">
                <span className="w-10 font-semibold">{dn}</span>
                {hoursOf(d).length === 0 && <span className="text-xs text-slate-400">sem post</span>}
                {hoursOf(d).map((h, k) => (
                  <button key={k} type="button" className="rounded-full bg-slate-900 px-3 py-1 text-xs text-white" title="Remover" onClick={() => setHours(d, hoursOf(d).filter((_, x) => x !== k))}>
                    {String(h).padStart(2, "0")}:00 ×
                  </button>
                ))}
                {hoursOf(d).length < 10 && (
                  <select className="field !w-auto !py-1 text-xs" value="" onChange={(e) => e.target.value !== "" && setHours(d, [...hoursOf(d), Number(e.target.value)])}>
                    <option value="">+ post às…</option>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                  </select>
                )}
              </div>
            ))}
            <p className="text-xs text-slate-500">Cada horário é 1 post (repita o horário para escrever mais de um naquela hora, até 5).</p>
          </div>
        )}

        <div className={showWeek ? "hidden" : ""}>
          <p className="label">Dias da semana</p>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(i)}
                className={`btn ${cfg.days.includes(i) ? "bg-slate-900 text-white" : "border border-slate-300 bg-white"}`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div className={`flex flex-wrap gap-4 ${showWeek ? "hidden" : ""}`}>
        <label className="block w-40">
          <span className="label">Posts por dia</span>
          <select className="field" value={cfg.perDay ?? 1} onChange={(e) => set({ perDay: Number(e.target.value) })}>
            {Array.from({ length: MAX_BLOG_PER_DAY }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n} {n === 1 ? "post" : "posts"}</option>
            ))}
          </select>
        </label>
        <label className="block w-40">
          <span className="label">Horário (Brasília)</span>
          <select className="field" value={cfg.hour} onChange={(e) => set({ hour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
            ))}
          </select>
        </label>
        </div>

        <label className="block">
          <span className="label">Assuntos em fila (1 por linha; o de cima é o próximo)</span>
          <textarea
            className="field min-h-32"
            value={topicsText}
            onChange={(e) => setTopicsText(e.target.value)}
            placeholder={"melhor air fryer para família\nheadset gamer barato\npresentes de Natal até R$ 200"}
          />
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cfg.autoTopics} onChange={(e) => set({ autoTopics: e.target.checked })} />
          Quando a fila acabar, a IA escolhe o assunto pelo catálogo (sempre com palavra-chave inédita)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={cfg.publish} onChange={(e) => set({ publish: e.target.checked })} />
          Publicar direto (desligado: o post fica como rascunho para você publicar aqui)
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-dark" onClick={save} disabled={!!busy}>{busy === "salvar" ? "Salvando…" : "Salvar"}</button>
          {cfg.lastRun && <span className="text-xs text-slate-500">Último automático: {cfg.lastRun.split("-").reverse().join("/")}</span>}
        </div>

        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer font-semibold">Regras que todo post segue</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Mínimo de 1.200 palavras, 5 a 8 subtítulos (H2), lista, tabela e perguntas frequentes (FAQ).</li>
            <li>Palavra-chave principal inédita (nunca repete nem faz variação quase igual de um post anterior).</li>
            <li>Palavra-chave no H1, no title (até 60 caracteres), na description (110 a 160) e na 1ª frase.</li>
            <li>Schema BlogPosting, FAQPage e Breadcrumb; link interno para a categoria.</li>
            <li>Produtos com preço ao vivo: só ativos, com foto e em estoque (somem sozinhos se saírem do ar), sempre com o mais barato e o mais completo.</li>
            <li>Fotos de banco gratuito (Pexels; sem chave, Openverse) com crédito do autor.</li>
            <li>Nada de comida, bebida ou medicamento.</li>
          </ul>
        </details>
      </section>

      <section className="card space-y-3">
        <h2 className="font-display text-lg font-bold">Gerar agora</h2>
        <p className="text-sm text-slate-600">Escreve 1 post agora, sem limite por dia. Assunto vazio usa a fila ou a escolha da IA.</p>
        <div className="flex flex-wrap gap-2">
          <input className="field max-w-md flex-1" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Assunto (opcional)" />
          <button className="btn-accent" onClick={generate} disabled={!!busy}>{busy === "gerar" ? "Enviando…" : "Gerar post"}</button>
        </div>
      </section>

      {msg && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{msg}</p>}

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold">Posts automáticos</h2>
        {!posts ? (
          <p className="text-slate-500">Carregando…</p>
        ) : posts.length === 0 ? (
          <p className="card text-slate-500">Nenhum post automático ainda.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <article key={p.slug} className="card !p-0 overflow-hidden">
                <div className="aspect-[1200/630] bg-slate-100">
                  {p.cover && <img src={p.cover} alt="" className="h-full w-full object-cover" loading="lazy" />}
                </div>
                <div className="space-y-2 p-4">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
                  <p className="line-clamp-2 text-sm font-semibold">{p.title}</p>
                  <p className="text-xs text-slate-500">
                    “{p.keyword}” · {p.word_count} palavras · {new Date(p.publish_at).toLocaleDateString("pt-BR")}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {p.status === "publicado" && (
                      <a className="btn border border-slate-300" href={`${SITE}/blog/${p.slug}`} target="_blank" rel="noreferrer">Ver no site</a>
                    )}
                    {p.status !== "publicado" && (
                      <button className="btn-dark" disabled={busy === p.slug} onClick={() => status(p.slug, "publicado")}>Publicar</button>
                    )}
                    {p.status === "publicado" && (
                      <button className="btn border border-slate-300" disabled={busy === p.slug} onClick={() => status(p.slug, "descartado")}>Tirar do ar</button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
