import { legalLines, withDisclaimers } from "../../shared/disclaimers";
import { useEffect, useRef, useState } from "react";
import { extraImageUrls, FORMATS, KINDS, STYLES, TARGETS, type Brand, type Format, type Post, type PostCopy, type StyleKey, type Target } from "../../shared/types";
import { fullCaption as captionOf } from "../../shared/caption";
import { LIMITS } from "../../shared/copy-rules";
import { api, getToken } from "../api";
import { BioLink } from "./Settings";
import { ratioOf, renderSvgs, svgToJpeg, svgToPng, toDataUrl } from "../render/render";
import { storyLink } from "../render/templates";

const STATUS: Record<Post["status"], string> = {
  rascunho: "Rascunho",
  aguardando: "Aguardando aprovação",
  aprovado: "Aprovado",
  agendado: "Agendado",
  publicando: "Publicando…",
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

export default function Editor({ id, brand, ai, onClose, onOpen }: { id: string; brand: Brand; ai: { copy: boolean; background: boolean }; onClose: () => void; onOpen?: (id: string) => void }) {
  const [post, setPost] = useState<Post | null>(null);
  const [copy, setCopy] = useState<PostCopy | null>(null);
  const [style, setStyle] = useState<StyleKey>("tecnologico");
  const [format, setFormat] = useState<Format>("feed");
  const [colors, setColors] = useState({ primary: "#03183a", accent: "#f7a401" });
  const [svgs, setSvgs] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const assets = useRef<{ image: string | null; logo: string | null; logoDark: string | null; ratio: number; bg: string | null; extra: Record<string, string | null> } | null>(null);
  const [assetsVersion, setAssetsVersion] = useState(0);
  const [meta, setMeta] = useState<{ configured: boolean } | null>(null);
  const [targets, setTargets] = useState<Target[]>(["instagram", "facebook"]);
  const [when, setWhen] = useState("");

  useEffect(() => {
    api.meta().then(setMeta).catch(() => setMeta({ configured: false }));
  }, []);

  useEffect(() => {
    api.post(id).then(({ post }) => {
      setPost(post);
      setCopy(post.copy);
      setStyle(post.style);
      setFormat(post.format);
      setColors(post.colors);
    });
  }, [id]);

  // Reels: enquanto o vídeo é gerado no GitHub (2 a 5 min), consulta o post a cada 15 s e mostra o vídeo
  // assim que chega (e o resultado da publicação, quando ele estava na fila para publicar sozinho).
  // waitVideo guarda a URL do vídeo que existia ao pedir (null = não tinha): espera uma URL diferente.
  const [waitVideo, setWaitVideo] = useState<string | null | undefined>(undefined);
  const waiting = !!post && post.format === "reels" && (waitVideo !== undefined || (post.status === "agendado" && !post.video_url));
  useEffect(() => {
    if (!waiting || !post) return;
    const started = Date.now();
    const t = setInterval(async () => {
      const { post: p } = await api.post(post.id).catch(() => ({ post: null as Post | null }));
      if (!p) return;
      const arrived = !!p.video_url && p.video_url !== (waitVideo ?? null);
      if (arrived || p.status !== post.status || Date.now() - started > 12 * 60_000) {
        setPost(p);
        setWaitVideo(undefined);
        if (arrived) setMsg({ ok: true, text: p.status === "publicado" ? "Vídeo pronto e Reels publicado!" : "Vídeo do Reels pronto." });
      }
    }, 15_000);
    return () => clearInterval(t);
  }, [waiting, post?.id, post?.status, waitVideo]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Pede o vídeo ao GitHub (salva texto e estilo antes: o vídeo usa o que está gravado). */
  const requestVideo = async (p: Post) => {
    await api.genVideo(p.id);
    setWaitVideo(p.video_url ?? null);
  };

  // carrega foto, logos e fundo (data URLs) quando o post ou o fundo mudam
  useEffect(() => {
    if (!post) return;
    let alive = true;
    (async () => {
      const t = getToken();
      const urls = extraImageUrls(post);
      const [image, logo, logoDark, bg, ...extras] = await Promise.all([
        toDataUrl(post.product.image, t),
        toDataUrl(brand.logo_url, t),
        toDataUrl(brand.logo_dark_url, t),
        toDataUrl(post.background, t),
        ...urls.map((u) => toDataUrl(u, t)),
      ]);
      if (!alive) return;
      assets.current = { image, logo, logoDark, ratio: await ratioOf(logo ?? logoDark), bg, extra: Object.fromEntries(urls.map((u, n) => [u, extras[n] ?? null])) };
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
      renderSvgs({ format, style, colors, copy, image: a2.image, logo: a2.logo, logoDark: a2.logoDark, logoRatio: a2.ratio, handle: brand.handle, brandName: brand.name, background: a2.bg, kind: post?.kind ?? "oferta", extra: post?.extra, offers: post?.product.offers, assets: a2.extra, link: storyLink(brand.source?.baseUrl) })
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
        // JPEG: o Instagram só aceita JPEG
        const jpg = await svgToJpeg(svgs[n]!, dims.width, dims.height);
        p = (await api.uploadImage(post.id, n, jpg)).post;
      }
      p = (await api.update(post.id, { status: "aprovado" })).post;
      setPost(p);
      if (p.format === "reels" && !p.video_url) {
        await requestVideo(p);
        setMsg({ ok: true, text: "Aprovado. O vídeo do Reels está sendo gerado (2 a 5 min) e aparece aqui sozinho. Pode clicar em Publicar já: ele sai assim que o vídeo ficar pronto." });
      } else setMsg({ ok: true, text: "Aprovado. Imagens salvas e prontas para publicar (ou baixar)." });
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

  const fullCaption = captionOf(copy);
  const social = brand.social ?? {};
  // Regra: não duplicar. Destino já publicado fica travado.
  const done = (t: Target) => !!post.publish_results?.[t]?.id;
  const pending = targets.filter((t) => !done(t));
  const canPublish = !!meta?.configured && post.images.length > 0 && ["aprovado", "agendado", "erro"].includes(post.status);
  const publish = () =>
    run("publicar", async () => {
      const at = when ? new Date(when).toISOString() : null;
      const { post: p } = await api.publish(post.id, pending, at);
      setPost(p);
      setMsg(
        p.status === "agendado" && p.format === "reels" && !p.video_url
          ? { ok: true, text: "Gerando o vídeo (2 a 5 min). O Reels é publicado sozinho assim que ficar pronto; pode fechar esta tela." }
          : p.status === "agendado"
          ? { ok: true, text: `Agendado para ${new Date(p.scheduled_at!).toLocaleString("pt-BR")}.` }
          : p.status === "publicado"
            ? { ok: true, text: "Publicado!" }
            : { ok: false, text: p.error ?? "Falha ao publicar." },
      );
    });
  // Grupo do Facebook não tem API: copia a legenda, baixa a arte e abre o grupo para colar
  const toGroup = () =>
    run("grupo", async () => {
      await navigator.clipboard.writeText(fullCaption);
      for (let n = 0; n < svgs.length; n++) {
        const jpg = await svgToJpeg(svgs[n]!, dims.width, dims.height);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(jpg);
        a.download = `${post.product_ref.slice(0, 50)}-${n + 1}.jpg`;
        a.click();
        URL.revokeObjectURL(a.href);
      }
      window.open(social.group_url, "_blank", "noopener");
      setMsg({ ok: true, text: "Legenda copiada e arte baixada. No grupo: Escrever algo → colar (Ctrl+V) → adicionar a foto." });
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-ghost" onClick={onClose}>« Voltar</button>
        <div className="mr-auto min-w-0">
          <p className="truncate font-semibold">{post.product.title}</p>
          <p className="text-xs text-slate-500">
            {KINDS[post.kind ?? "oferta"].name} · {STATUS[post.status]} · {post.origin === "auto" ? "automático" : "manual"} ·{" "}
            <a href={post.product.url} target="_blank" rel="noreferrer" className="underline">{post.kind === "cupons" ? "ver cupons" : "ver produto"}</a>
          </p>
        </div>
        <button className="btn-ghost" onClick={() => save()} disabled={!!busy}>{busy === "salvar" ? "Salvando…" : "Salvar"}</button>
        <button className="btn-ghost" onClick={download} disabled={!!busy || !svgs.length}>{busy === "baixar" ? "Gerando…" : "Baixar PNG"}</button>
        <button className="btn-accent" onClick={approve} disabled={!!busy || !svgs.length}>{busy === "aprovar" ? "Aprovando…" : "Aprovar"}</button>
      </div>
      {msg && <p className={`rounded-xl p-3 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {post.error && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
          <p className="min-w-0 flex-1">{post.error}</p>
          {/* preço subiu, produto mudou ou saiu de estoque: cria de novo com os dados de agora da loja */}
          {post.status === "erro" && /crie o post de novo|preço subiu|estoque|saiu da loja/i.test(post.error) && (
            <button
              className="btn-dark shrink-0"
              disabled={!!busy}
              onClick={() =>
                run("recriar", async () => {
                  const { post: p } = await api.recreate(post.id);
                  setMsg({ ok: true, text: "Post recriado com o preço de agora. Revise e aprove." });
                  if (onOpen) onOpen(p.id);
                  else setPost(p);
                })
              }
            >
              {busy === "recriar" ? "Recriando…" : "Recriar"}
            </button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* Prévia */}
        <div className={`grid gap-4 ${svgs.length > 1 ? "sm:grid-cols-3" : ""}`}>
          {format === "reels" && post.format === "reels" && post.video_url ? (
            <div className="mx-auto w-full max-w-sm space-y-2">
              <video key={post.video_url} src={post.video_url} poster={post.images[0]} controls playsInline loop autoPlay muted className="w-full rounded-xl bg-black shadow-lg" />
              <p className="text-center text-xs text-slate-500">Vídeo do Reels (sem som; a trilha é escolhida no Instagram, se quiser)</p>
            </div>
          ) : svgs.length ? (
            svgs.map((s, n) => (
              <img
                key={n}
                src={"data:image/svg+xml;utf8," + encodeURIComponent(s)}
                alt={`Arte ${n + 1}`}
                className={`w-full rounded-xl shadow-lg ${svgs.length === 1 ? (format === "story" || format === "reels" ? "mx-auto max-w-sm" : "mx-auto max-w-xl") : ""}`}
              />
            ))
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center rounded-xl bg-white text-slate-400">Gerando prévia…</div>
          )}
        </div>

        {/* Controles */}
        <div className="space-y-4">
          {format === "reels" && (
            <div className="card space-y-3">
              <span className="label">Vídeo do Reels</span>
              {waiting ? (
                <p className="flex items-center gap-2 text-sm text-amber-800">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-amber-600 border-t-transparent" />
                  Gerando o vídeo no GitHub (2 a 5 min). Ele aparece aqui sozinho.
                </p>
              ) : post.video_url && post.format === "reels" ? (
                <p className="text-sm text-emerald-700">✓ Vídeo pronto (ao lado). Se mudar texto, estilo ou cor, gere de novo.</p>
              ) : (
                <p className="text-sm text-slate-600">
                  Ainda sem vídeo. Ele é gerado sozinho ao Aprovar ou ao Publicar (2 a 5 min no GitHub); a prévia ao lado é a capa (o fim da animação).
                </p>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!!post.extra?.alsoStory}
                  disabled={!!busy}
                  onChange={(e) => run("salvar", async () => setPost((await api.update(post.id, { alsoStory: e.target.checked } as Partial<Post>)).post))}
                />
                Publicar também como Story (o mesmo vídeo, no Instagram e na Página)
              </label>
              <button
                className="btn-ghost"
                disabled={!!busy || waiting}
                onClick={async () => {
                  setBusy("video");
                  setMsg(null);
                  try {
                    // salva o texto/estilo antes (o vídeo usa o que está gravado)
                    const { post: p } = await api.update(post.id, { copy, style, format, colors });
                    setPost(p);
                    await requestVideo(p);
                    setMsg({ ok: true, text: "Vídeo pedido. Ele fica pronto em 2 a 5 min e aparece aqui sozinho." });
                  } catch (e) {
                    setMsg({ ok: false, text: (e as Error).message });
                  } finally {
                    setBusy("");
                  }
                }}
              >
                {busy === "video" ? "Pedindo…" : post.video_url ? "Gerar o vídeo de novo" : "Gerar vídeo"}
              </button>
            </div>
          )}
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
              {/* Fundo com IA: desligado por enquanto (ai.background = false); volta quando for ativado */}
              {ai.background && brand.ai.background === "ia" && (
                <button
                  className="btn-ghost"
                  disabled={!!busy}
                  onClick={() =>
                    run("fundo", async () => {
                      const r = await api.background(post.id);
                      setPost(r.post);
                    })
                  }
                >
                  {busy === "fundo" ? "Gerando fundo…" : "Fundo com IA"}
                </button>
              )}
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

          <div className="card space-y-3">
            <p className="font-semibold">Publicar</p>
            {!meta?.configured ? (
              <p className="text-xs text-slate-500">Conecte a Meta em Configurações para publicar no Instagram e na Página.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-3 text-sm">
                  {(Object.keys(TARGETS) as Target[]).map((t) => (
                    <label key={t} className="flex items-center gap-2">
                      <input type="checkbox" disabled={done(t)} checked={!done(t) && targets.includes(t)} onChange={(ev) => setTargets(ev.target.checked ? [...targets, t] : targets.filter((x) => x !== t))} />
                      {TARGETS[t]}
                      {t === "instagram" && social.ig_username ? ` (@${social.ig_username})` : ""}
                      {done(t) && <span className="text-xs text-emerald-700">(já publicado)</span>}
                    </label>
                  ))}
                </div>
                <label className="block">
                  <span className="label">Quando (vazio = agora)</span>
                  <input type="datetime-local" className="field" value={when} onChange={(ev) => setWhen(ev.target.value)} />
                </label>
                <button className="btn-accent w-full" disabled={!!busy || !canPublish || !pending.length} onClick={publish}>
                  {busy === "publicar" ? "Publicando…" : post.format === "reels" && !post.video_url ? (when ? "Agendar (gera o vídeo antes)" : "Publicar (gera o vídeo e publica sozinho)") : when ? "Agendar" : "Publicar agora"}
                </button>
                {!canPublish && <p className="text-xs text-slate-500">Aprove o post antes (gera as imagens em JPEG).</p>}
              </>
            )}
            {Object.entries(post.publish_results ?? {}).map(([t, r]) => (
              <p key={t} className={`text-xs ${r?.id ? "text-emerald-700" : "text-red-700"}`}>
                {TARGETS[t as Target]}:{" "}
                {r?.id ? (
                  <a href={r.url} target="_blank" rel="noreferrer" className="underline">publicado</a>
                ) : (
                  r?.error
                )}
                {r?.story && <span className={r.story.id ? "text-emerald-700" : "text-red-700"}>{r.story.id ? " · Story publicado" : ` · Story falhou: ${r.story.error}`}</span>}
              </p>
            ))}
            {post.status === "agendado" && post.scheduled_at && (
              <p className="text-xs text-slate-600">Agendado para {new Date(post.scheduled_at).toLocaleString("pt-BR")}.</p>
            )}
            <BioLink compact />
            {social.group_url && (
              <button className="btn-ghost w-full" disabled={!!busy || !svgs.length} onClick={toGroup}>
                {busy === "grupo" ? "Preparando…" : "Postar no grupo do Facebook (manual)"}
              </button>
            )}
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
