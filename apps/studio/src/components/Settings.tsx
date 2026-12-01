import { useEffect, useState } from "react";
import { FORMATS, STYLES, type Brand, type Format, type Social, type StyleKey } from "../../shared/types";
import { api, type AiInfo } from "../api";

export default function Settings({ brand, ai, onSaved }: { brand: Brand; ai: AiInfo; onSaved: (b: Brand) => void }) {
  const [b, setB] = useState<Brand>(brand);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const auto = b.auto;
  const setAuto = (patch: Partial<Brand["auto"]>) => setB({ ...b, auto: { ...auto, ...patch } });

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
          <input type="checkbox" checked={auto.enabled} onChange={(e) => setAuto({ enabled: e.target.checked })} /> Criar posts automaticamente todo dia
        </label>
        <div className="grid gap-3 sm:grid-cols-4">
          <label><span className="label">Posts por dia</span><input type="number" min={1} max={10} className="field" value={auto.perDay} onChange={(e) => setAuto({ perDay: Number(e.target.value) })} /></label>
          <label><span className="label">Horário (Brasília)</span><input type="number" min={0} max={23} className="field" value={auto.hour} onChange={(e) => setAuto({ hour: Number(e.target.value) })} /></label>
          <label><span className="label">Desconto mínimo (%)</span><input type="number" min={0} max={90} className="field" value={auto.minDiscount} onChange={(e) => setAuto({ minDiscount: Number(e.target.value) })} /></label>
          <label><span className="label">Preço mínimo (R$)</span><input type="number" min={0} className="field" value={auto.minPrice} onChange={(e) => setAuto({ minPrice: Number(e.target.value) })} /></label>
        </div>
        <span className="label">Formatos (alterna entre eles)</span>
        <div className="flex flex-wrap gap-3 text-sm">
          {(Object.keys(FORMATS) as Format[]).map((f) => (
            <label key={f} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={auto.formats.includes(f)}
                onChange={(e) => setAuto({ formats: e.target.checked ? [...auto.formats, f] : auto.formats.filter((x) => x !== f) })}
              />
              {FORMATS[f].name}
            </label>
          ))}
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
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={auto.publish} onChange={(e) => setAuto({ publish: e.target.checked })} /> Postar sozinho, sem aprovação
          </label>
          <p className="mt-1 text-xs text-slate-500">
            Desligado: os posts automáticos ficam em "Aguardando aprovação". O "postar sozinho" entra quando as artes forem geradas no servidor (próxima etapa).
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
