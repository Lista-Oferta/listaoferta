import { legalLines, withDisclaimers } from "../../shared/disclaimers";
import { useEffect, useRef, useState } from "react";
import { FORMATS, STYLES, type Brand, type Format, type Post, type PostCopy, type StyleKey } from "../../shared/types";
import { LIMITS } from "../../shared/copy-rules";
import { api, getToken } from "../api";
import { ratioOf, renderSvgs, svgToPng, toDataUrl } from "../render/render";

const STATUS: Record<Post["status"], string> = {
  rascunho: "Rascunho",
  aguardando: "Aguardando aprovação",
  aprovado: "Aprovado",
  publicado: "Publicado",
  descartado: "Descartado",
  erro: "Erro",
};

function Field({ label, value, max, onChange, area }: { label: string; value: string; max?: number; onChange: (v: string) => void; area?: boolean }) {
  return (
    <label className="block">
      <span className="label flex justify-between">
        {label}
        {max && <span className={value.length > max ? "text-red-600" : "text-slate-400"}>{value.length}/{max}</span>}
      </span>
      {area ? (
        <textarea className="field min-h-40 font-mono text-xs" value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="field" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

export default function Editor({ id, brand, ai, onClose }: { id: string; brand: Brand; ai: { copy: boolean; background: boolean }; onClose: () => void }) {
  const [post, setPost] = useState<Post | null>(null);
  const [copy, setCopy] = useState<PostCopy | null>(null);
  const [style, setStyle] = useState<StyleKey>("tecnologico");
  const [format, setFormat] = useState<Format>("feed");
  const [colors, setColors] = useState({ primary: "#03183a", accent: "#f7a401" });
  const [svgs, setSvgs] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const assets = useRef<{ image: string | null; logo: string | null; logoDark: string | null; ratio: number; bg: string | null } | null>(null);
  const [assetsVersion, setAssetsVersion] = useState(0);

  useEffect(() => {
    api.post(id).then(({ post }) => {
      setPost(post);
      setCopy(post.copy);
      setStyle(post.style);
      setFormat(post.format);
      setColors(post.colors);
    });
  }, [id]);

  // carrega foto, logos e fundo (data URLs) quando o post ou o fundo mudam
  useEffect(() => {
    if (!post) return;
    let alive = true;
    (async () => {
      const t = getToken();
      const [image, logo, logoDark, bg] = await Promise.all([
        toDataUrl(post.product.image, t),
        toDataUrl(brand.logo_url, t),
        toDataUrl(brand.logo_dark_url, t),
        toDataUrl(post.background, t),
      ]);
      if (!alive) return;
      assets.current = { image, logo, logoDark, ratio: await ratioOf(logo ?? logoDark), bg };
      setAssetsVersion((v) => v + 1);
    })();
    return () => {
      alive = false;
    };
  }, [post?.id, post?.background, brand.logo_url, brand.logo_dark_url]); // eslint-disable-line react-hooks/exhaustive-deps

  // prévia ao vivo (com pequeno atraso para não renderizar a cada tecla)
  useEffect(() => {
    if (!copy || !assets.current) return;
    const a2 = assets.current;
    const t = window.setTimeout(() => {
      renderSvgs({ format, style, colors, copy, image: a2.image, logo: a2.logo, logoDark: a2.logoDark, logoRatio: a2.ratio, handle: brand.handle, brandName: brand.name, background: a2.bg })
        .then(setSvgs)
        .catch((e) => setMsg({ ok: false, text: "Erro no render: " + (e as Error).message }));
    }, 150);
    return () => window.clearTimeout(t);
  }, [copy, format, style, colors, brand, assetsVersion]);

  if (!post || !copy) return <p className="text-slate-500">Carregando post…</p>;

  const set = (k: keyof PostCopy) => (v: string) => setCopy({ ...copy, [k]: v });
  const dims = FORMATS[format];

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy("");
    }
  }

  const save = (extra: Partial<Post> = {}) =>
    run("salvar", async () => {
      const { post: p } = await api.update(post.id, { copy, style, format, colors, ...extra });
      setPost(p);
      setMsg({ ok: true, text: extra.status ? `Status: ${STATUS[p.status]}` : "Salvo." });
    });

  const approve = () =>
    run("aprovar", async () => {
      await api.update(post.id, { copy, style, format, colors });
      let p = post;
      for (let n = 0; n < svgs.length; n++) {
        const png = await svgToPng(svgs[n]!, dims.width, dims.height);
        p = (await api.uploadImage(post.id, n, png)).post;
      }
      p = (await api.update(post.id, { status: "aprovado" })).post;
      setPost(p);
      setMsg({ ok: true, text: "Aprovado. Imagens salvas e prontas para publicar (ou baixar)." });
    });

  const download = () =>
    run("baixar", async () => {
      for (let n = 0; n < svgs.length; n++) {
        const png = await svgToPng(svgs[n]!, dims.width, dims.height);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(png);
        a.download = `${post.product_ref.slice(0, 50)}-${format}${svgs.length > 1 ? `-${n + 1}` : ""}.png`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
    });

  const fullCaption = `${copy.caption}\n\n${copy.hashtags.join(" ")}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost" onClick={onClose}>« Voltar</button>
        <div className="mr-auto min-w-0">
          <p className="truncate font-semibold">{post.product.title}</p>
          <p className="text-xs text-slate-500">
            {STATUS[post.status]} · {post.origin === "auto" ? "automático" : "manual"} ·{" "}
            <a href={post.product.url} target="_blank" rel="noreferrer" className="underline">ver produto</a>
          </p>
        </div>
        <button className="btn-ghost" onClick={() => save()} disabled={!!busy}>{busy === "salvar" ? "Salvando…" : "Salvar"}</button>
        <button className="btn-ghost" onClick={download} disabled={!!busy || !svgs.length}>{busy === "baixar" ? "Gerando…" : "Baixar PNG"}</button>
        <button className="btn-accent" onClick={approve} disabled={!!busy || !svgs.length}>{busy === "aprovar" ? "Aprovando…" : "Aprovar"}</button>
      </div>
      {msg && <p className={`rounded-xl p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {post.error && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{post.error}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* Prévia */}
        <div className={`grid gap-4 ${svgs.length > 1 ? "sm:grid-cols-3" : ""}`}>
          {svgs.length ? (
            svgs.map((s, n) => (
              <img
                key={n}
                src={"data:image/svg+xml;utf8," + encodeURIComponent(s)}
                alt={`Arte ${n + 1}`}
                className={`w-full rounded-xl shadow-lg ${svgs.length === 1 ? (format === "story" ? "mx-auto max-w-sm" : "mx-auto max-w-xl") : ""}`}
              />
            ))
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-white text-slate-400">Gerando prévia…</div>
          )}
        </div>

        {/* Controles */}
        <div className="space-y-4">
          <div className="card space-y-3">
            <span className="label">Formato</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(FORMATS) as Format[]).map((f) => (
                <button key={f} onClick={() => setFormat(f)} className={`btn ${format === f ? "bg-slate-900 text-white" : "border border-slate-300"}`}>{FORMATS[f].name}</button>
              ))}
            </div>
            <span className="label">Estilo</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(STYLES) as StyleKey[]).map((s) => (
                <button key={s} onClick={() => setStyle(s)} className={`btn ${style === s ? "bg-slate-900 text-white" : "border border-slate-300"}`}>{STYLES[s].name}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="label">Cor principal</span>
                <input type="color" className="h-10 w-full cursor-pointer rounded-xl border border-slate-300" value={colors.primary} onChange={(e) => setColors({ ...colors, primary: e.target.value })} />
              </label>
              <label className="block">
                <span className="label">Cor de destaque</span>
                <input type="color" className="h-10 w-full cursor-pointer rounded-xl border border-slate-300" value={colors.accent} onChange={(e) => setColors({ ...colors, accent: e.target.value })} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                className="btn-ghost"
                disabled={!!busy}
                onClick={() =>
                  run("textos", async () => {
                    const r = await api.regenCopy(post.id);
                    setPost(r.post);
                    setCopy(r.post.copy);
                    setMsg({ ok: true, text: r.copyBy === "ia" ? "Textos novos gerados pela IA." : "Textos refeitos pelas regras (sem IA)." });
                  })
                }
              >
                {busy === "textos" ? "Gerando…" : ai.copy ? "Gerar textos de novo (IA)" : "Refazer textos"}
              </button>
              <button
                className="btn-ghost"
                title={brand.ai.background !== "ia" ? "Ligue 'Fundo com IA' em Configurações" : ""}
                disabled={!!busy || brand.ai.background !== "ia" || !ai.background}
                onClick={() =>
                  run("fundo", async () => {
                    const r = await api.background(post.id);
                    setPost(r.post);
                  })
                }
              >
                {busy === "fundo" ? "Gerando fundo…" : "Fundo com IA"}
              </button>
              {post.background && (
                <button className="btn-ghost" disabled={!!busy} onClick={() => run("tirar", async () => setPost((await api.update(post.id, { background: null })).post))}>
                  Tirar fundo
                </button>
              )}
            </div>
          </div>

          <div className="card space-y-3">
            <p className="font-semibold">Textos da arte</p>
            <Field label="Chamada" value={copy.headline} max={LIMITS.headline} onChange={set("headline")} />
            <Field label="Nome do produto" value={copy.subheadline} max={LIMITS.subheadline} onChange={set("subheadline")} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Selo" value={copy.badge} max={LIMITS.badge} onChange={set("badge")} />
              <Field label="Botão" value={copy.cta} max={LIMITS.cta} onChange={set("cta")} />
              <Field label="Preço" value={copy.price} onChange={set("price")} />
              <Field label="Preço antigo (riscado)" value={copy.oldPrice} onChange={set("oldPrice")} />
            </div>
            <Field label="Linha da loja" value={copy.storeLine} max={48} onChange={set("storeLine")} />
            <Field label="Cupom (vazio = não mostra)" value={copy.coupon} onChange={set("coupon")} />
            {copy.bullets.map((b, n) => (
              <Field
                key={n}
                label={`Destaque ${n + 1} (carrossel)`}
                value={b}
                max={LIMITS.bullet}
                onChange={(v) => setCopy({ ...copy, bullets: copy.bullets.map((x, k) => (k === n ? v : x)) })}
              />
            ))}
          </div>

          <div className="card space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold">Legenda do Instagram</p>
              <button className="btn-ghost !px-3 !py-1 text-xs" onClick={() => navigator.clipboard.writeText(fullCaption).then(() => setMsg({ ok: true, text: "Legenda copiada." }))}>
                Copiar legenda
              </button>
            </div>
            <Field label="Texto" value={copy.caption} max={LIMITS.caption} onChange={set("caption")} area />
            <p className="text-xs text-slate-500">Avisos obrigatórios (sempre no fim da legenda e no rodapé da arte): {legalLines(copy).join(" ")}</p>
            <Field label="Hashtags (separe por espaço)" value={copy.hashtags.join(" ")} onChange={(v) => setCopy({ ...copy, hashtags: v.split(/\s+/).filter(Boolean) })} />
          </div>

          <div className="flex flex-wrap gap-2">
            {post.status !== "descartado" ? (
              <button className="btn-ghost text-red-700" disabled={!!busy} onClick={() => save({ status: "descartado" })}>Descartar</button>
            ) : (
              <button className="btn-ghost" disabled={!!busy} onClick={() => save({ status: "rascunho" })}>Recuperar</button>
            )}
            {post.images.length > 0 && (
              <span className="self-center text-xs text-slate-500">
                Imagens salvas: {post.images.map((u, n) => <a key={n} href={u} target="_blank" rel="noreferrer" className="mr-1 underline">{n + 1}</a>)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
