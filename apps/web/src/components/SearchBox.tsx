/**
 * Busca com sugestões em grupos (estilo Farfetch/Decathlon):
 *  - ao focar sem texto: buscas recentes (localStorage) e categorias populares
 *  - digitando: completar a busca · categorias · marcas · lojas com cupom · produtos com foto e preço
 * Navegação por teclado (↑ ↓ Enter Esc) em todos os itens; ARIA combobox.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Suggest {
  corrected?: string;
  terms?: string[];
  categories?: { name: string; path: string; products: number; parent?: string }[];
  brands?: { name: string }[];
  stores?: { name: string; slug: string; logo?: string; coupons: number }[];
  products?: { slug: string; title: string; minPrice: number | null; imageUrl?: string; offerCount?: number; discountPct?: number }[];
}
interface Popular {
  name: string;
  path: string;
}
type Item = { id: string; href: string; label: string };

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** Respostas já recebidas nesta página (apagar e voltar a digitar não consulta de novo). */
const CACHE = new Map<string, Suggest>();

/** Atalhos que não precisam do banco: cupons e, até 25/12, o guia de presentes. */
function shortcuts(t: string): { label: string; href: string }[] {
  const f = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const out: { label: string; href: string }[] = [];
  if (/^(cup|codigo|desconto)/.test(f)) {
    out.push({ label: "Cupons de desconto de hoje", href: "/cupons" }, { label: "Ofertas com cupom", href: "/ofertas-com-cupom" });
  }
  const d = new Date();
  if (d.getMonth() === 11 && d.getDate() <= 25 && /\b(presen|natal|amigo (secreto|oculto)|lembrancinha)/.test(f)) {
    out.push({ label: "Guia de presentes de Natal: descubra o presente ideal", href: "/blog/natal#quiz" });
  }
  return out;
}
const RECENT_KEY = "lo:recent";
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function loadRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]").slice(0, 6);
  } catch {
    return [];
  }
}
function saveRecent(term: string) {
  const t = term.trim();
  if (t.length < 2) return;
  const list = [t, ...loadRecent().filter((x) => fold(x) !== fold(t))].slice(0, 6);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* modo privado */
  }
}

/** Destaca o trecho digitado (sem diferenciar acento/maiúscula). */
function Hl({ text, q }: { text: string; q: string }) {
  const words = fold(q).split(/\s+/).filter((w) => w.length >= 2);
  if (!words.length) return <>{text}</>;
  const f = fold(text);
  const marks = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    let i = f.indexOf(w);
    while (i >= 0) {
      for (let k = i; k < i + w.length; k++) marks[k] = true;
      i = f.indexOf(w, i + w.length);
    }
  }
  const out: JSX.Element[] = [];
  let buf = "";
  let on = marks[0] ?? false;
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || marks[i] !== on) {
      if (buf) out.push(on ? <strong key={i} className="font-bold text-brand-900">{buf}</strong> : <span key={i}>{buf}</span>);
      buf = "";
      on = marks[i] ?? false;
    }
    if (i < text.length) buf += text[i];
  }
  return <>{out}</>;
}

export default function SearchBox({
  initialQuery = "",
  popular = [],
  trending = [],
  variant = "header",
}: {
  initialQuery?: string;
  popular?: Popular[];
  /** Buscas em alta (7 dias) */
  trending?: string[];
  /** header: compacta (topo); hero: grande, no banner da home */
  variant?: "header" | "hero";
}) {
  const hero = variant === "hero";
  const [q, setQ] = useState(initialQuery);
  const [data, setData] = useState<Suggest>({});
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const listId = useId();
  const abortRef = useRef<AbortController | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const histRef = useRef(false);
  const term = q.trim();
  const typing = term.length >= 2;
  // chave única para "PS5", "ps5" e "ps5  ": mais acertos no cache da borda e no do navegador
  const key = term.toLowerCase().replace(/\s+/g, " ");
  const quick = useMemo(() => (typing ? shortcuts(term) : []), [term, typing]);

  useEffect(() => setRecent(loadRecent()), [open]);

  useEffect(() => {
    if (!typing) {
      setData({});
      return;
    }
    const hit = CACHE.get(key);
    if (hit) {
      setData(hit);
      setActive(-1);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(key)}`, { signal: ctrl.signal });
        if (res.ok) {
          const json = (await res.json()) as Suggest;
          if (CACHE.size > 60) CACHE.delete(CACHE.keys().next().value!);
          CACHE.set(key, json);
          setData(json);
          setActive(-1);
        }
      } catch {
        /* abortado ou offline */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [key, typing]);

  // Fecha: toque/clique fora, botão "Fechar", Esc ou o "voltar" do celular. Tira o teclado da tela.
  function close() {
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    if (histRef.current) {
      histRef.current = false;
      if (history.state?.loSearch) history.back();
    }
  }
  useEffect(() => {
    const onDoc = (e: PointerEvent) => {
      // o fundo escuro fecha no próprio clique (fechar no pointerdown deixaria o toque "vazar" para o link de baixo)
      if ((e.target as HTMLElement).dataset?.searchBackdrop) return;
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) close();
    };
    const onPop = () => {
      if (!histRef.current) return;
      histRef.current = false;
      setOpen(false);
      inputRef.current?.blur();
    };
    document.addEventListener("pointerdown", onDoc);
    addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("pointerdown", onDoc);
      removeEventListener("popstate", onPop);
    };
  }, []);

  // Lista plana para o teclado
  const items: Item[] = useMemo(() => {
    const out: Item[] = [];
    if (!typing) {
      recent.forEach((r, i) => out.push({ id: `r${i}`, href: `/busca?q=${encodeURIComponent(r)}`, label: r }));
      trending.forEach((r, i) => out.push({ id: `h${i}`, href: `/busca?q=${encodeURIComponent(r)}`, label: r }));
      popular.forEach((c, i) => out.push({ id: `p${i}`, href: `/${c.path}`, label: c.name }));
      return out;
    }
    quick.forEach((k, i) => out.push({ id: `k${i}`, href: k.href, label: k.label }));
    (data.terms ?? []).forEach((t, i) => out.push({ id: `t${i}`, href: `/busca?q=${encodeURIComponent(t)}`, label: t }));
    (data.categories ?? []).forEach((c, i) => out.push({ id: `c${i}`, href: `/${c.path}`, label: c.name }));
    (data.brands ?? []).forEach((b, i) => out.push({ id: `b${i}`, href: `/busca?marca=${encodeURIComponent(b.name)}`, label: b.name }));
    (data.stores ?? []).forEach((s, i) => out.push({ id: `s${i}`, href: `/loja/${s.slug}`, label: s.name }));
    (data.products ?? []).forEach((p, i) => out.push({ id: `x${i}`, href: `/produto/${p.slug}`, label: p.title }));
    return out;
  }, [typing, data, recent, popular, trending, quick]);
  const idx = (id: string) => items.findIndex((it) => it.id === id);
  const optId = (id: string) => `${listId}-${id}`;
  const isActive = (id: string) => active >= 0 && items[active]?.id === id;

  function go(href: string, label?: string) {
    if (label) saveRecent(label);
    window.location.href = href;
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      close();
      return;
    }
    if (!open || !items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      const it = items[active]!;
      go(it.href, it.id.startsWith("x") ? undefined : it.label);
    }
  }

  const hasResults = typing && (quick.length + (data.terms?.length ?? 0) + (data.categories?.length ?? 0) + (data.brands?.length ?? 0) + (data.stores?.length ?? 0) + (data.products?.length ?? 0)) > 0;
  const showPanel = open && (typing ? hasResults || !loading : recent.length > 0 || popular.length > 0 || trending.length > 0);

  // No celular, abrir as sugestões entra no histórico: o "voltar" do aparelho fecha em vez de sair da página
  useEffect(() => {
    if (!showPanel || histRef.current || !matchMedia("(max-width: 767px)").matches) return;
    histRef.current = true;
    history.pushState({ ...(history.state ?? {}), loSearch: 1 }, "");
  }, [showPanel]);

  const row = (id: string, children: React.ReactNode, href: string, label?: string, cls = "") => (
    <li role="option" id={optId(id)} aria-selected={isActive(id)}>
      <a
        href={href}
        onMouseEnter={() => setActive(idx(id))}
        onClick={(e) => {
          e.preventDefault();
          go(href, label);
        }}
        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-900 ${isActive(id) ? "bg-brand-50" : "hover:bg-brand-50"} ${cls}`}
      >
        {children}
      </a>
    </li>
  );
  const title = (t: string) => <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{t}</p>;
  const icon = (d: string) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted" aria-hidden="true"><path d={d} /></svg>
  );

  return (
    <div ref={boxRef} className="relative">
      <form
        action="/busca"
        method="get"
        role="search"
        onSubmit={() => saveRecent(term)}
        className="relative"
      >
        <label htmlFor={`${listId}-input`} className="sr-only">Buscar produtos</label>
        <input
          id={`${listId}-input`}
          ref={inputRef}
          name="q"
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={hero ? "Air fryer, tênis, notebook…" : "Busque produtos, marcas ou lojas"}
          autoComplete="off"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && items[active] ? optId(items[active]!.id) : undefined}
          className={
            hero
              ? "w-full rounded-2xl border border-white/10 bg-white py-4 pl-12 pr-44 text-base text-brand-900 shadow-2xl shadow-black/30 outline-none placeholder:text-muted focus:ring-4 focus:ring-electric/40"
              : "w-full rounded-full border border-brand-100 bg-brand-50 px-5 py-2.5 pr-12 text-sm text-brand-900 placeholder:text-muted outline-none focus:border-brand-600 focus:bg-white focus:ring-2 focus:ring-brand-100"
          }
        />
        {hero && (
          <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        )}
        {hero ? (
          <button type="submit" className="btn-cta press absolute right-1.5 top-1/2 -translate-y-1/2 rounded-xl px-5 py-3">Comparar preços</button>
        ) : (
          <button
            type="submit"
            aria-label="Buscar"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-accent-500 p-2 text-brand-900 hover:bg-accent-600"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </button>
        )}
      </form>

      {showPanel && typeof document !== "undefined" &&
        createPortal(<div data-search-backdrop="1" className="fixed inset-0 z-40 bg-brand-900/50 md:hidden" aria-hidden="true" onClick={close} />, document.body)}
      {showPanel && (
        <div
          id={listId}
          role="listbox"
          aria-label="Sugestões"
          className={`absolute left-0 right-0 z-50 mt-2 max-h-[min(75vh,calc(100dvh-9rem))] overflow-y-auto overscroll-contain rounded-2xl border border-brand-100 bg-white text-left shadow-2xl ${hero ? "lg:right-[-40%]" : "md:-left-4 md:-right-4 lg:-left-24 lg:-right-24"}`}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-brand-50 bg-white/95 py-1 pl-4 pr-1 backdrop-blur md:hidden">
            <span className="text-xs font-semibold text-muted">{typing ? "Sugestões" : "Buscar"}</span>
            <button type="button" onClick={close} className="flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-brand-900 active:bg-brand-50">
              Fechar
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
          {!typing ? (
            <div className="grid gap-2 p-2 md:grid-cols-2">
              {recent.length > 0 && (
                <div>
                  {title("Buscas recentes")}
                  <ul>
                    {recent.map((r, i) => row(`r${i}`, <>{icon("M12 8v4l3 2M3 12a9 9 0 1 0 3-6.7L3 8")}<span className="flex-1 line-clamp-1">{r}</span></>, `/busca?q=${encodeURIComponent(r)}`, r))}
                  </ul>
                  <button
                    type="button"
                    className="px-3 py-1 text-xs font-semibold text-brand-600 hover:underline"
                    onClick={() => {
                      localStorage.removeItem(RECENT_KEY);
                      setRecent([]);
                    }}
                  >
                    Limpar histórico
                  </button>
                </div>
              )}
              {trending.length > 0 && (
                <div>
                  {title("Buscas em alta")}
                  <ul>
                    {trending.map((r, i) => row(`h${i}`, <>{icon("M3 17l6-6 4 4 8-8M14 7h7v7")}<span className="flex-1 line-clamp-1">{r}</span></>, `/busca?q=${encodeURIComponent(r)}`, r))}
                  </ul>
                </div>
              )}
              {popular.length > 0 && (
                <div>
                  {title("Categorias populares")}
                  <ul>
                    {popular.map((c, i) => row(`p${i}`, <>{icon("M4 6h16M4 12h16M4 18h10")}<span className="flex-1">{c.name}</span></>, `/${c.path}`))}
                  </ul>
                </div>
              )}
            </div>
          ) : !hasResults ? (
            <p className="p-5 text-sm text-muted">{loading ? "Buscando…" : <>Nenhuma sugestão para “{term}”. Pressione Enter para buscar.</>}</p>
          ) : (
            <>
              {data.corrected && <p className="border-b border-brand-50 px-4 py-2 text-xs text-muted">Mostrando sugestões para <strong className="text-brand-900">{data.corrected}</strong></p>}
              <div className="grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className="border-brand-50 p-2 md:border-r">
                  {quick.length > 0 && (
                    <>
                      {title("Atalhos")}
                      <ul>{quick.map((k, i) => row(`k${i}`, <>{icon("M13 2 4 14h7l-1 8 9-12h-7z")}<span className="flex-1 font-semibold text-brand-900">{k.label}</span></>, k.href))}</ul>
                    </>
                  )}
                  {(data.terms?.length ?? 0) > 0 && (
                    <>
                      {title("Sugestões")}
                      <ul>{data.terms!.map((t, i) => row(`t${i}`, <>{icon("m20 20-3.5-3.5M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z")}<span className="flex-1 line-clamp-1"><Hl text={t} q={term} /></span></>, `/busca?q=${encodeURIComponent(t)}`, t))}</ul>
                    </>
                  )}
                  {(data.categories?.length ?? 0) > 0 && (
                    <>
                      {title("Categorias")}
                      <ul>
                        {data.categories!.map((c, i) =>
                          row(
                            `c${i}`,
                            <>
                              {icon("M4 6h16M4 12h16M4 18h10")}
                              <span className="flex-1 line-clamp-1">
                                <Hl text={c.name} q={term} />
                                {c.parent && <span className="text-xs text-muted"> em {c.parent}</span>}
                              </span>
                              <span className="text-xs text-muted">{c.products.toLocaleString("pt-BR")}</span>
                            </>,
                            `/${c.path}`,
                          ),
                        )}
                      </ul>
                    </>
                  )}
                  {(data.brands?.length ?? 0) > 0 && (
                    <>
                      {title("Marcas")}
                      <ul>{data.brands!.map((b, i) => row(`b${i}`, <>{icon("M20 12 12 20 4 12V4h8z")}<span className="flex-1"><Hl text={b.name} q={term} /></span></>, `/busca?marca=${encodeURIComponent(b.name)}`))}</ul>
                    </>
                  )}
                  {(data.stores?.length ?? 0) > 0 && (
                    <>
                      {title("Lojas")}
                      <ul>
                        {data.stores!.map((s, i) =>
                          row(
                            `s${i}`,
                            <>
                              {s.logo ? <img src={s.logo} alt="" width={28} height={28} className="h-7 w-7 shrink-0 rounded object-contain" loading="lazy" /> : icon("M3 9l1-5h16l1 5M4 9v11h16V9")}
                              <span className="flex-1"><Hl text={s.name} q={term} /></span>
                              {s.coupons > 0 && <span className="rounded-full bg-accent-500 px-2 py-0.5 text-[11px] font-bold text-brand-900">{s.coupons} {s.coupons === 1 ? "cupom" : "cupons"}</span>}
                            </>,
                            `/loja/${s.slug}`,
                          ),
                        )}
                      </ul>
                    </>
                  )}
                </div>
                <div className="p-2">
                  {(data.products?.length ?? 0) > 0 && (
                    <>
                      {title("Produtos")}
                      <ul className="grid gap-0.5 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                        {data.products!.map((p, i) =>
                          row(
                            `x${i}`,
                            <>
                              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-brand-50">
                                {p.imageUrl ? <img src={p.imageUrl} alt="" width={56} height={56} className="max-h-12 max-w-12 object-contain" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).src = "/images/placeholder.svg")} /> : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="line-clamp-2 text-[13px] leading-snug"><Hl text={p.title} q={term} /></span>
                                <span className="mt-0.5 flex items-center gap-1.5">
                                  {p.minPrice != null && <span className="font-bold text-brand-700">{brl.format(Number(p.minPrice))}</span>}
                                  {p.discountPct && p.discountPct >= 5 ? <span className="rounded bg-accent-500 px-1 text-[10px] font-bold text-brand-900">-{Math.round(p.discountPct)}%</span> : null}
                                </span>
                              </span>
                            </>,
                            `/produto/${p.slug}`,
                            undefined,
                            "items-start",
                          ),
                        )}
                      </ul>
                    </>
                  )}
                </div>
              </div>
              <a
                href={`/busca?q=${encodeURIComponent(term)}`}
                onClick={() => saveRecent(term)}
                className="block border-t border-brand-50 px-4 py-3 text-center text-sm font-semibold text-brand-600 hover:bg-brand-50"
              >
                Ver todos os resultados para “{term}”
              </a>
            </>
          )}
        </div>
      )}
    </div>
  );
}
