import { useEffect, useState } from "react";
import { autoSlots, FORMATS, KINDS, MAX_AUTO_SLOTS, STORE_CHOICES, VARIADO_DESCRIPTION, STYLES, TARGETS, WEEKDAYS, type AutoSlot, type PostKind, type WeekCell, type Brand, type Format, type Social, type StyleKey, type Target } from "../../shared/types";
import { api, type AiInfo } from "../api";

/** Cores e rótulos curtos do plano da semana (um quadrinho por dia e horário). */
const KIND_STYLE: Record<PostKind | "variado" | "off", string> = {
  oferta: "bg-sky-100 text-sky-900",
  "comparar-lojas": "bg-emerald-100 text-emerald-900",
  "comparar-modelos": "bg-violet-100 text-violet-900",
  cupons: "bg-amber-200 text-amber-950",
  variado: "bg-slate-100 text-slate-700",
  off: "bg-white text-slate-300 border border-dashed border-slate-300",
};
/** Formatos do seletor, com "Reels + Story" logo depois de Reels. */
function FormatOptions() {
  return (
    <>
      {(Object.keys(FORMATS) as Format[]).map((f) => <option key={f} value={f}>{FORMATS[f].name}</option>)}
      <option value="reels-story">Reels + Story (o mesmo vídeo nos dois)</option>
    </>
  );
}

const KIND_SHORT: Record<PostKind | "variado" | "off", string> = {
  oferta: "Oferta",
  "comparar-lojas": "Lojas",
  "comparar-modelos": "Modelos",
  cupons: "Cupons",
  variado: "Variado",
  off: "—",
};

export default function Settings({ brand, ai, onSaved }: { brand: Brand; ai: AiInfo; onSaved: (b: Brand) => void }) {
  const [b, setB] = useState<Brand>(brand);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const auto = b.auto;
  const setAuto = (patch: Partial<Brand["auto"]>) => setB({ ...b, auto: { ...auto, ...patch } });
  const slots = autoSlots(auto);
  const setSlot = (i: number, s: AutoSlot) => {
    const next = [...slots];
    next[i] = s;
    setAuto({ slots: next });
  };
  const addSlot = () => setAuto({ slots: [...slots, { enabled: true, hour: Math.min(23, (slots.at(-1)?.hour ?? 8) + 2), format: "feed", publish: false, kind: "variado" }] });
  const removeSlot = (i: number) => {
    const week = auto.week ? Object.fromEntries(Object.entries(auto.week).map(([d, cells]) => [d, cells.filter((_, k) => k !== i)])) : undefined;
    setAuto({ slots: slots.filter((_, k) => k !== i), ...(week ? { week } : {}) });
  };
  // plano da semana: célula do dia d, horário i (padrão: "variado" com o formato do horário)
  const cellOf = (d: number, i: number): WeekCell => auto.week?.[String(d)]?.[i] ?? { kind: "variado" };
  const setCell = (d: number, i: number, c: WeekCell) => {
    const week: Record<string, WeekCell[]> = { ...(auto.week ?? {}) };
    const cells = Array.from({ length: slots.length }, (_, k) => week[String(d)]?.[k] ?? { kind: "variado" as const });
    cells[i] = c;
    week[String(d)] = cells;
    setAuto({ week });
  };
  /** mesma célula em todos os dias (num setAuto só, para não perder mudanças) */
  const setColumn = (i: number, c: WeekCell) => {
    const week: Record<string, WeekCell[]> = { ...(auto.week ?? {}) };
    for (let d = 0; d < 7; d++) {
      const cells = Array.from({ length: slots.length }, (_, k) => week[String(d)]?.[k] ?? { kind: "variado" as const });
      cells[i] = c;
      week[String(d)] = cells;
    }
    setAuto({ week });
  };
  const [showWeek, setShowWeek] = useState(!!auto.week && Object.values(auto.week).some((c) => c.length));
  const [sel, setSel] = useState<{ d: number; i: number } | null>(null);
  const targets: Target[] = auto.targets?.length ? auto.targets : ["instagram", "facebook"];

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.saveBrand(b);
      onSaved(r.brand);
      setB(r.brand);
      setMsg({ ok: true, text: "Configurações salvas." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-2xl font-bold">Configurações</h1>

      <section className="card space-y-3">
        <p className="font-semibold">Marca (padrão dos posts)</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Nome</span><input className="field" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></label>
          <label><span className="label">@ do Instagram</span><input className="field" value={b.handle ?? ""} onChange={(e) => setB({ ...b, handle: e.target.value })} /></label>
          <label><span className="label">Logo (fundo claro, URL https)</span><input className="field" value={b.logo_url ?? ""} onChange={(e) => setB({ ...b, logo_url: e.target.value })} /></label>
          <label><span className="label">Logo (fundo escuro, URL https)</span><input className="field" value={b.logo_dark_url ?? ""} onChange={(e) => setB({ ...b, logo_dark_url: e.target.value })} /></label>
          <label><span className="label">Cor principal</span><input type="color" className="h-10 w-full rounded-xl border border-slate-300" value={b.primary_color} onChange={(e) => setB({ ...b, primary_color: e.target.value })} /></label>
          <label><span className="label">Cor de destaque</span><input type="color" className="h-10 w-full rounded-xl border border-slate-300" value={b.accent_color} onChange={(e) => setB({ ...b, accent_color: e.target.value })} /></label>
        </div>
        <span className="label">Estilo padrão</span>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(STYLES) as StyleKey[]).map((s) => (
            <button key={s} onClick={() => setB({ ...b, style: s })} className={`btn ${b.style === s ? "bg-slate-900 text-white" : "border border-slate-300"}`}>{STYLES[s].name}</button>
          ))}
        </div>
      </section>

      <section className="card space-y-3">
        <p className="font-semibold">Modo automático</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={auto.enabled} onChange={(e) => setAuto({ enabled: e.target.checked })} /> Criar posts automaticamente todo dia (nos horários marcados abaixo)
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Desconto mínimo (%)</span><input type="number" min={0} max={90} className="field" value={auto.minDiscount} onChange={(e) => setAuto({ minDiscount: Number(e.target.value) })} /></label>
          <label><span className="label">Preço mínimo (R$)</span><input type="number" min={0} className="field" value={auto.minPrice} onChange={(e) => setAuto({ minPrice: Number(e.target.value) })} /></label>
        </div>
        <span className="label">Horários do dia (até {MAX_AUTO_SLOTS}, horário de Brasília)</span>
        <div className="space-y-2">
          {slots.map((s, i) => {
            const kind = s.kind ?? "variado";
            return (
              <div key={i} className={`rounded-xl border p-3 text-sm ${s.enabled ? "border-slate-300" : "border-slate-200 opacity-70"}`}>
                <div className="grid items-center gap-3 sm:grid-cols-[auto_96px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <label className="flex items-center gap-2 font-semibold">
                    <input type="checkbox" checked={s.enabled} onChange={(e) => setSlot(i, { ...s, enabled: e.target.checked })} /> Post {i + 1}
                  </label>
                  <label className="flex items-center gap-2">
                    às
                    <input type="number" min={0} max={23} className="field !w-16" value={s.hour} onChange={(e) => setSlot(i, { ...s, hour: Number(e.target.value) })} />h
                  </label>
                  <select className="field" value={kind} onChange={(e) => setSlot(i, { ...s, kind: e.target.value as PostKind | "variado" })} title="Tipo de post (o que a arte mostra)">
                    <option value="variado">Variado</option>
                    {(Object.keys(KINDS) as PostKind[]).map((k) => <option key={k} value={k}>{KINDS[k].name}</option>)}
                  </select>
                  <select className="field" value={s.format === "reels" && s.story ? "reels-story" : s.format} onChange={(e) => setSlot(i, e.target.value === "reels-story" ? { ...s, format: "reels", story: true } : { ...s, format: e.target.value as Format, story: false })} title="Formato (onde e como aparece)">
                    <FormatOptions />
                  </select>
                  <select className="field" value={s.store ?? ""} onChange={(e) => setSlot(i, { ...s, store: e.target.value || undefined })} title="Loja do post deste horário">
                    <option value="">Loja: automático</option>
                    {STORE_CHOICES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </select>
                  <button className="justify-self-end text-xs text-red-600 underline" onClick={() => removeSlot(i)} title="Remover este horário">remover</button>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">{kind === "variado" ? "Variado: " + VARIADO_DESCRIPTION : `${KINDS[kind].name}: ${KINDS[kind].description}.`}</p>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <input type="checkbox" checked={s.publish} onChange={(e) => setSlot(i, { ...s, publish: e.target.checked })} />
                    Publicar sozinho
                  </label>
                </div>
              </div>
            );
          })}
        </div>
        {slots.length < MAX_AUTO_SLOTS && (
          <button className="btn-ghost text-sm" onClick={addSlot}>+ Adicionar horário</button>
        )}

        <details className="rounded-xl bg-slate-50 p-3 text-sm" open={!slots.length}>
          <summary className="cursor-pointer font-semibold">O que é cada opção?</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="label">Tipo (o que o post mostra)</p>
              <ul className="space-y-1.5 text-xs text-slate-600">
                {(Object.keys(KINDS) as PostKind[]).map((k) => (
                  <li key={k}>
                    <span className={`mr-1.5 inline-block rounded px-1.5 py-0.5 font-semibold ${KIND_STYLE[k]}`}>{KINDS[k].name}</span>
                    {KINDS[k].description}.
                  </li>
                ))}
                <li>
                  <span className={`mr-1.5 inline-block rounded px-1.5 py-0.5 font-semibold ${KIND_STYLE.variado}`}>Variado</span>
                  {VARIADO_DESCRIPTION}
                </li>
              </ul>
              <p className="mt-2 text-xs text-slate-500">Se não houver produto para o tipo escolhido (ex.: nenhum com diferença entre lojas), sai uma Oferta no lugar. Cupons com menos de 3 cupons ativos não sai.</p>
            </div>
            <div>
              <p className="label">Formato (onde e como aparece)</p>
              <ul className="space-y-1.5 text-xs text-slate-600">
                <li><b>Feed</b>: imagem quadrada/vertical no perfil e no feed (Instagram e Página).</li>
                <li><b>Story</b>: imagem em tela cheia por 24 h. No Instagram vai só a arte (a API não deixa pôr link nem legenda); na Página vira foto no feed.</li>
                <li><b>Carrossel</b>: várias imagens no mesmo post (arrasta para o lado).</li>
                <li><b>Reels</b>: vídeo animado de ~9 s, gerado no GitHub em 2 a 5 min, publicado como Reels no Instagram e na Página.</li>
                <li><b>Reels + Story</b>: o mesmo vídeo sai como Reels e também como Story (Instagram e Página), de uma vez.</li>
                <li className="text-slate-500">Story e Reels levam na arte uma caixa com o endereço da página de links do site (a API do Instagram não permite o adesivo de link clicável).</li>
              </ul>
              <p className="label mt-3">Loja</p>
              <p className="text-xs text-slate-600">“Automático”: o 1º post do dia é da KaBuM e os outros revezam lojas sem repetir no dia. Escolhendo uma loja, o post daquele horário sai dela (se ela não tiver oferta boa no momento, sai de outra loja para não ficar sem post).</p>
              <p className="label mt-3">Publicar sozinho</p>
              <p className="text-xs text-slate-600">Ligado: o post é criado, conferido na loja e publicado na hora. Desligado: fica em “Aguardando aprovação” para você revisar.</p>
            </div>
          </div>
        </details>

        <div className="rounded-xl border border-slate-200 p-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={showWeek}
              onChange={(e) => {
                setShowWeek(e.target.checked);
                setSel(null);
                if (!e.target.checked) setAuto({ week: {} });
              }}
            />
            Plano da semana (tipo e formato diferentes em cada dia)
          </label>
          {!showWeek && <p className="mt-1 text-xs text-slate-500">Desligado: todos os dias seguem os horários acima. Ligue para, por exemplo, pôr Cupons só na sexta às 18h ou não postar no domingo.</p>}
          {showWeek && (
            <div className="mt-3 space-y-3">
              <p className="text-xs text-slate-500">Clique num quadrinho para mudar o post daquele dia e horário. “Padrão” = o tipo e o formato do horário acima.</p>
              <div className="overflow-x-auto">
                <table className="w-full table-fixed border-separate border-spacing-1 text-[11px]" style={{ minWidth: 56 + slots.length * 74 }}>
                  <thead>
                    <tr>
                      <th className="w-12" />
                      {slots.map((s, i) => (
                        <th key={i} className={`truncate px-1 text-center font-semibold ${s.enabled ? "text-slate-700" : "text-slate-300"}`} title={`Post ${i + 1}`}>
                          {String(s.hour).padStart(2, "0")}h
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WEEKDAYS.map((dn, d) => (
                      <tr key={dn}>
                        <td className="pr-1 font-semibold text-slate-600">{dn}</td>
                        {slots.map((s, i) => {
                          const c = cellOf(d, i);
                          const kind = c.kind === "variado" && s.kind && s.kind !== "variado" ? s.kind : c.kind;
                          const fmt = c.format ?? s.format;
                          const withStory = fmt === "reels" && (c.format ? !!c.story : !!s.story);
                          const active = sel?.d === d && sel?.i === i;
                          return (
                            <td key={i}>
                              <button
                                type="button"
                                onClick={() => setSel(active ? null : { d, i })}
                                className={`flex h-11 w-full flex-col items-center justify-center rounded-lg leading-tight ${!s.enabled ? "opacity-30" : ""} ${KIND_STYLE[kind]} ${active ? "ring-2 ring-slate-900 ring-offset-1" : ""}`}
                                title={kind === "off" ? "Não postar" : `${kind === "variado" ? "Variado" : KINDS[kind].name} · ${FORMATS[fmt].name}`}
                              >
                                <span className="font-semibold">{KIND_SHORT[kind]}</span>
                                {kind !== "off" && <span className="opacity-70">{withStory ? "Reels+Story" : FORMATS[fmt].name.split(" ")[0]}</span>}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sel && slots[sel.i] && (() => {
                const s = slots[sel.i]!;
                const c = cellOf(sel.d, sel.i);
                return (
                  <div className="space-y-2 rounded-xl border border-slate-300 bg-white p-3 text-sm">
                    <p className="font-semibold">{WEEKDAYS[sel.d]} · {String(s.hour).padStart(2, "0")}h <span className="font-normal text-slate-500">(Post {sel.i + 1})</span></p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select className="field" value={c.kind} onChange={(e) => setCell(sel.d, sel.i, { ...c, kind: e.target.value as WeekCell["kind"] })}>
                        <option value="variado">{s.kind && s.kind !== "variado" ? `Padrão (${KINDS[s.kind].name})` : "Variado (padrão)"}</option>
                        {(Object.keys(KINDS) as PostKind[]).map((k) => <option key={k} value={k}>{KINDS[k].name}</option>)}
                        <option value="off">Não postar</option>
                      </select>
                      {c.kind !== "off" && (
                        <select className="field" value={c.format === "reels" && c.story ? "reels-story" : c.format ?? ""} onChange={(e) => setCell(sel.d, sel.i, { kind: c.kind, ...(e.target.value === "reels-story" ? { format: "reels" as Format, story: true } : e.target.value ? { format: e.target.value as Format } : {}) })}>
                          <option value="">{`Padrão (${s.format === "reels" && s.story ? "Reels + Story" : FORMATS[s.format].name})`}</option>
                          <FormatOptions />
                        </select>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs">
                      <button type="button" className="text-sky-700 underline" onClick={() => setColumn(sel.i, c)}>
                        usar em todos os dias neste horário
                      </button>
                      <button type="button" className="text-slate-500 underline" onClick={() => setCell(sel.d, sel.i, { kind: "variado" })}>
                        voltar ao padrão
                      </button>
                    </div>
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {(["oferta", "comparar-lojas", "comparar-modelos", "cupons", "variado", "off"] as const).map((k) => (
                  <span key={k} className={`rounded px-1.5 py-0.5 ${KIND_STYLE[k]}`}>
                    {KIND_SHORT[k]} = {k === "off" ? "não postar" : k === "variado" ? "variado" : KINDS[k].name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            className="btn-ghost"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              try {
                const r = await api.autoRun();
                setMsg({ ok: true, text: `Post automático criado (${r.created?.length ?? 0}). Veja em "Aguardando aprovação".` });
              } catch (e) {
                setMsg({ ok: false, text: (e as Error).message });
              } finally {
                setBusy(false);
              }
            }}
          >
            Rodar agora (teste)
          </button>
          <span className="text-xs text-slate-500">Cria 1 post agora com os critérios acima, sem esperar o horário.</span>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <span className="label">Onde publicar sozinho</span>
          <div className="flex flex-wrap gap-3">
            {(Object.keys(TARGETS) as Target[]).map((tg) => (
              <label key={tg} className="flex items-center gap-2">
                <input type="checkbox" checked={targets.includes(tg)} onChange={(e) => setAuto({ targets: e.target.checked ? [...targets, tg] : targets.filter((x) => x !== tg) })} />
                {TARGETS[tg]}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Com "Aprovar e publicar sozinho" ligado, o post daquele horário é criado, ganha a arte e é publicado sem passar por você (a arte é gerada em até 1 hora).
            Desligado, ele fica em "Aguardando aprovação", já com a arte pronta. Nunca publica o mesmo produto duas vezes na mesma rede em 7 dias.
          </p>
        </div>
      </section>

      <MetaCard />

      <section className="card space-y-3">
        <p className="font-semibold">Inteligência artificial</p>
        <p className="text-sm text-slate-600">Textos: a IA tenta os provedores na ordem; se um falhar ou a cota grátis acabar, passa para o próximo. Sem nenhum, usa as regras.</p>
        <ol className="space-y-1 text-sm">
          {(ai.providers ?? []).map((p, i) => (
            <li key={p.key} className="flex flex-wrap items-center gap-2">
              <span className="w-5 text-slate-400">{i + 1}.</span>
              <span className={p.active ? "font-semibold" : "text-slate-400"}>{p.name}</span>
              <span className={`rounded px-1.5 text-[11px] ${p.free ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{p.free ? "grátis" : "pago"}</span>
              <span className={`text-xs ${p.active ? "text-emerald-700" : "text-slate-400"}`}>{p.active ? "ativo" : p.how}</span>
            </li>
          ))}
        </ol>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={b.ai.copy !== "regras"} onChange={(e) => setB({ ...b, ai: { ...b.ai, copy: e.target.checked ? "auto" : "regras" } })} /> Usar IA para escrever os textos
        </label>
        {/* Imagem/fundo com IA: desligado por enquanto (fica pronto para ativar no futuro) */}
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer">Futuro: fundo gerado por IA (desligado)</summary>
          <p className="mt-2">Hoje as artes usam só os nossos modelos, sem custo. O fundo com IA continua no código e pode ser ligado depois.</p>
        </details>
      </section>

      <div className="flex items-center gap-3">
        <button className="btn-dark" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar configurações"}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}

/** Conexão com a Meta: Instagram + Página (automático) e grupo (atalho manual). */
function MetaCard() {
  const [meta, setMeta] = useState<{ configured: boolean; social: Social } | null>(null);
  const [group, setGroup] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api.meta().then((m) => {
      setMeta(m);
      setGroup(m.social.group_url ?? "");
    }).catch((e) => setMsg({ ok: false, text: (e as Error).message }));
  }, []);

  async function act(label: string, fn: () => Promise<{ configured: boolean; social: Social }>, ok: string) {
    setBusy(label);
    setMsg(null);
    try {
      setMeta(await fn());
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  const s = meta?.social ?? {};
  return (
    <section className="card space-y-3">
      <p className="font-semibold">Instagram e Facebook</p>
      {!meta ? (
        <p className="text-sm text-slate-500">Carregando…</p>
      ) : !meta.configured ? (
        <p className="text-sm text-amber-700">Token da Meta não configurado. Siga o passo a passo do README (usuário do sistema) e guarde o token com <code>wrangler secret put META_ACCESS_TOKEN</code>.</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            <li>Página: {s.page_name ? <b>{s.page_name}</b> : <span className="text-amber-700">não encontrada</span>}</li>
            <li>Instagram: {s.ig_username ? <b>@{s.ig_username}</b> : <span className="text-amber-700">não ligado à Página</span>}</li>
            {s.checked_at && <li className="text-xs text-slate-500">Conferido em {new Date(s.checked_at).toLocaleString("pt-BR")}</li>}
          </ul>
          <button className="btn-dark" disabled={!!busy} onClick={() => act("conectar", () => api.metaConnect(), "Conexão conferida.")}>
            {busy === "conectar" ? "Conferindo…" : s.page_id ? "Conferir de novo" : "Conectar"}
          </button>
        </>
      )}
      <BioLink />
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <label className="block">
          <span className="label">Grupo do Facebook (link)</span>
          <input className="field" placeholder="https://www.facebook.com/groups/..." value={group} onChange={(e) => setGroup(e.target.value)} />
        </label>
        <p className="mt-1 text-xs text-slate-500">A Meta não permite publicar em grupos por API desde 2024. No editor aparece um atalho: copia a legenda, baixa a arte e abre o grupo para você colar.</p>
        <button className="btn-ghost mt-2" disabled={!!busy} onClick={() => act("grupo", () => api.metaGroup(group), "Grupo salvo.")}>Salvar grupo</button>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </section>
  );
}

/** "Link na bio": página do site com as artes publicadas (atualiza sozinha). A Meta não deixa apps mudarem a bio. */
export function BioLink({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = "https://www.listaoferta.com.br/links";
  return (
    <div className={`rounded-xl border border-emerald-200 bg-emerald-50 text-sm ${compact ? "p-2" : "p-3"}`}>
      <span className="label">Link da bio (coloque uma vez no Instagram e no Facebook)</span>
      <div className="flex flex-wrap items-center gap-2">
        <a href={url} target="_blank" rel="noreferrer" className="font-mono text-xs font-semibold text-emerald-800 underline">{url}</a>
        <button className="btn-ghost !px-3 !py-1 text-xs" onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
          {copied ? "Copiado!" : "Copiar"}
        </button>
      </div>
      {!compact && <p className="mt-1 text-xs text-slate-500">Página de links (site, cupons, KaBuM!, Instagram, Facebook, grupo) com as últimas artes publicadas, cada uma direto no produto. Atualiza sozinha.</p>}
    </div>
  );
}
