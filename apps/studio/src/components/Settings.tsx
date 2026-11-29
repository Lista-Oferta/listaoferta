import { useState } from "react";
import { FORMATS, STYLES, type Brand, type Format, type StyleKey } from "../../shared/types";
import { api } from "../api";

export default function Settings({ brand, ai, onSaved }: { brand: Brand; ai: { copy: boolean; background: boolean }; onSaved: (b: Brand) => void }) {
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
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={auto.publish} onChange={(e) => setAuto({ publish: e.target.checked })} /> Postar sozinho, sem aprovação
          </label>
          <p className="mt-1 text-xs text-slate-500">
            Desligado: os posts automáticos ficam em "Aguardando aprovação". O "postar sozinho" passa a valer quando o Instagram for conectado (próxima fase).
          </p>
        </div>
      </section>

      <section className="card space-y-3">
        <p className="font-semibold">Inteligência artificial</p>
        <p className="text-sm text-slate-600">
          Chave da OpenAI: {ai.copy ? <span className="font-semibold text-emerald-700">configurada</span> : <span className="font-semibold text-amber-700">não configurada (textos por regras)</span>}
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={b.ai.copy !== "regras"} onChange={(e) => setB({ ...b, ai: { ...b.ai, copy: e.target.checked ? "auto" : "regras" } })} /> Usar IA para escrever os textos (quando houver chave)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={b.ai.background === "ia"} onChange={(e) => setB({ ...b, ai: { ...b.ai, background: e.target.checked ? "ia" : "modelo" } })} /> Fundo gerado por IA (opção 2: mais variado, custa por imagem)
        </label>
      </section>

      <div className="flex items-center gap-3">
        <button className="btn-dark" onClick={save} disabled={busy}>{busy ? "Salvando…" : "Salvar configurações"}</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
