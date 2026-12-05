/**
 * Modelos de arte (Satori: só flexbox e CSS inline; todo <div> com mais de um filho precisa de display:flex).
 * Mesma regra de design para todos os posts: logo no topo, selo, foto real do produto em cartão,
 * chamada, nome, preço em destaque e botão. Muda só o estilo/cores escolhidos.
 */
import type { ReactNode } from "react";
import { brl, FORMATS, type Format, type PostCopy, type PostExtra, type PostKind, type SourceProduct, type StyleKey, type Colors } from "../../shared/types";
import { kindSlides } from "./templates-kinds";
import { alpha, theme, type Theme } from "./theme";
import { legalLines } from "../../shared/disclaimers";
import { countDown, fx, idle, mix, type Anim } from "./anim";

export interface RenderInput {
  format: Format;
  style: StyleKey;
  colors: Colors;
  copy: PostCopy;
  /** data URL da foto do produto */
  image: string | null;
  /** data URL do logo (claro e escuro) */
  logo: string | null;
  logoDark: string | null;
  logoRatio: number; // largura/altura
  handle: string | null;
  brandName: string;
  /** data URL do fundo gerado por IA (opção 2) */
  background: string | null;
  /** tipo de post (padrão: oferta) e dados do tipo */
  kind?: PostKind;
  extra?: PostExtra | null;
  /** lojas e preços (comparar lojas) */
  offers?: SourceProduct["offers"];
  /** outras imagens já em data URL (fotos dos modelos, logos das lojas), pela URL original */
  assets?: Record<string, string | null>;
  /** Reels: tempo do quadro (sem isso, a arte é estática) */
  anim?: Anim;
  /** endereço mostrado na caixa de link do Story/Reels (ex.: listaoferta.com.br/links); vazio = sem caixa */
  link?: string | null;
}

/** Endereço da caixa de link: a página de links do site (cada arte publicada leva direto ao produto). */
export function storyLink(baseUrl?: string | null): string {
  const host = (baseUrl ?? "https://www.listaoferta.com.br").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  return `${host}/links`;
}

const money = (s: string) => Number(s.replace(/[^\d,]/g, "").replace(",", ".")) || 0;

export const W_FEED = 1080 - 72 * 2;
export const W_STORY = 1080 - 80 * 2;

export const headlineSize = (s: string, big: number) => (s.length <= 16 ? big : s.length <= 24 ? big * 0.84 : big * 0.72);

/** Pad = [topo, laterais, base]. No Satori, padding soma à largura; por isso o conteúdo vai numa área interna com posição e tamanho exatos. */
export function Frame({ t, w, h, bg, children, pad }: { t: Theme; w: number; h: number; bg: string | null; children: ReactNode; pad: [number, number, number] }) {
  const [pt, px, pb] = pad;
  return (
    <div
      style={{
        width: w,
        height: h,
        display: "flex",
        backgroundColor: t.bg,
        backgroundImage: bg ? `linear-gradient(180deg, ${alpha(t.dark ? "#000000" : "#ffffff", 0.15)} 0%, ${alpha(t.dark ? "#000000" : "#ffffff", 0.75)} 100%), url(${bg})` : t.bgImage,
        backgroundSize: "100% 100%",
        color: t.text,
        fontFamily: t.body,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {t.frame && <div style={{ position: "absolute", top: 28, left: 28, width: w - 56, height: h - 56, border: `2px solid ${t.frame}`, display: "flex" }} />}
      <div style={{ position: "absolute", top: pt, left: px, width: w - px * 2, height: h - pt - pb, display: "flex", flexDirection: "column" }}>{children}</div>
    </div>
  );
}

export function Logo({ i, t, height }: { i: RenderInput; t: Theme; height: number }) {
  const src = t.dark ? i.logoDark ?? i.logo : i.logo;
  if (src) return <img src={src} width={Math.round(height * i.logoRatio)} height={height} style={{ objectFit: "contain" }} />;
  return <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: height * 0.8, color: t.text }}>{i.brandName}</div>;
}

export function Badge({ text, t, size = 44 }: { text: string; t: Theme; size?: number }) {
  if (!text) return null;
  return (
    <div style={{ display: "flex", backgroundColor: t.accent, color: t.onAccent, fontFamily: "Sora", fontWeight: 800, fontSize: size, padding: `${size * 0.3}px ${size * 0.6}px`, borderRadius: 999 }}>
      {text}
    </div>
  );
}

export function ProductCard({ i, t, height, width, pad = 48 }: { i: RenderInput; t: Theme; height: number; width: number; pad?: number }) {
  return (
    <div style={{ display: "flex", width: width - pad * 2, height: height - pad * 2, backgroundColor: t.card, border: t.cardBorder ? `2px solid ${t.cardBorder}` : undefined, borderRadius: t.radius, alignItems: "center", justifyContent: "center", padding: pad, boxShadow: t.dark ? "0 30px 80px rgba(0,0,0,0.45)" : "0 20px 50px rgba(11,18,32,0.12)" }}>
      {i.image ? <img src={i.image} width={width - pad * 2} height={height - pad * 2} style={{ objectFit: "contain" }} /> : <div style={{ display: "flex", fontSize: 40, color: "#64748b" }}>Imagem do produto</div>}
    </div>
  );
}

export function Price({ c, t, size }: { c: PostCopy; t: Theme; size: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {c.oldPrice && <div style={{ display: "flex", fontSize: size * 0.36, color: t.muted, textDecoration: "line-through" }}>{`de ${c.oldPrice}`}</div>}
      <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: size, color: t.priceColor, lineHeight: 1.05, letterSpacing: -2 }}>{c.price}</div>
      {c.storeLine && <div style={{ display: "flex", fontSize: size * 0.34, color: t.muted, marginTop: 6 }}>{c.storeLine}</div>}
    </div>
  );
}

export function Cta({ text, t, size = 38 }: { text: string; t: Theme; size?: number }) {
  return (
    <div style={{ display: "flex", backgroundColor: t.accent, color: t.onAccent, fontFamily: "Sora", fontWeight: 700, fontSize: size, padding: `${size * 0.5}px ${size * 0.9}px`, borderRadius: 999 }}>
      {text}
    </div>
  );
}

/**
 * Caixa de link (Story e Reels): a API do Instagram não deixa pôr o adesivo de link clicável, então a arte
 * mostra o endereço num "box" bem visível; a legenda/bio leva o link de verdade.
 */
export function LinkBox({ i, t, size = 30 }: { i: RenderInput; t: Theme; size?: number }) {
  if (!i.link) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.4, backgroundColor: "#ffffff", color: "#0b1220", borderRadius: 999, padding: `${size * 0.42}px ${size * 0.85}px`, fontFamily: "Sora", fontWeight: 800, fontSize: size, border: `3px solid ${t.accent}`, boxShadow: "0 12px 30px rgba(0,0,0,0.22)" }}>
      <svg width={size * 1.05} height={size * 1.05} viewBox="0 0 24 24" fill="none" stroke="#0b1220" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
      <div style={{ display: "flex" }}>{i.link}</div>
    </div>
  );
}

export function Headline({ text, t, size, lines = 2 }: { text: string; t: Theme; size: number; lines?: number }) {
  return (
    <div style={{ display: "block", fontFamily: t.heading, fontWeight: t.headingWeight, fontSize: size, lineHeight: 1.06, letterSpacing: t.heading === "Playfair Display" ? 0 : -2, lineClamp: lines, overflow: "hidden" }}>
      {text}
    </div>
  );
}

/** Rodapé com @ e os avisos OBRIGATÓRIOS (estoque sempre; lote de cupons quando o post fala de cupom). Não editável. */
export function Footer({ i, t, size = 24 }: { i: RenderInput; t: Theme; size?: number }) {
  return (
    <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "flex-end", fontSize: size, color: t.muted }}>
      <div style={{ display: "flex" }}>{i.handle ?? ""}</div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", lineHeight: 1.3 }}>
        {legalLines(i.copy).map((l) => (
          <div key={l} style={{ display: "flex" }}>{l}</div>
        ))}
      </div>
    </div>
  );
}

// ---------------- Feed 4:5 ----------------
function Feed(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.feed;
  const c = i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[64, 72, 52]}>
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
        <Logo i={i} t={t} height={54} />
        <Badge text={c.badge} t={t} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 36 }}>
        <ProductCard i={i} t={t} width={W_FEED} height={540} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 36 }}>
        <Headline text={c.headline} t={t} size={headlineSize(c.headline, 88)} />
        <div style={{ display: "block", fontSize: 34, color: t.muted, marginTop: 10, lineClamp: 1, overflow: "hidden" }}>{c.subheadline}</div>
      </div>
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto" }}>
        <Price c={c} t={t} size={92} />
        <Cta text={c.cta} t={t} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

// ---------------- Story 9:16 (áreas seguras: ~250px no topo e embaixo); no Reels, animado ----------------
function Story(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.story;
  const a = i.anim;
  // Reels: o preço "cai" do valor antigo para o novo
  const from = money(i.copy.oldPrice);
  const to = money(i.copy.price);
  const c = a && from > to && to > 0 ? { ...i.copy, price: brl(countDown(a, from, to, 2.3, 1.1)) } : i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[200, 80, 230]}>
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", ...fx(a, 0, "down", 0.5, 40) }}>
          <Logo i={i} t={t} height={60} />
        </div>
        <div style={{ display: "flex", ...fx(a, 0.9, "pop", 0.5) }}>
          <Badge text={c.badge} t={t} size={50} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 48, ...mix(fx(a, 0.2, "up", 0.7, 260), idle(a, "float", 0.9)) }}>
        <ProductCard i={i} t={t} width={W_STORY} height={i.link ? 600 : 700} pad={56} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 48 }}>
        <div style={{ display: "flex", ...fx(a, 1.2, "left", 0.5, 120) }}>
          <Headline text={c.headline} t={t} size={headlineSize(c.headline, 100)} />
        </div>
        <div style={{ display: "block", fontSize: 38, color: t.muted, marginTop: 12, lineClamp: 2, overflow: "hidden", ...fx(a, 1.6, "fade") }}>{c.subheadline}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 40, ...fx(a, 2.1, "up", 0.4, 40) }}>
        <Price c={c} t={t} size={110} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: "auto", ...mix(fx(a, 3.6, "pop", 0.5), idle(a, "pulse", 4.1)) }}>
        <Cta text={c.cta} t={t} size={46} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 18, ...fx(a, 3.9, "up", 0.4, 30) }}>
        <LinkBox i={i} t={t} size={32} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 28, ...fx(a, 0.4, "fade") }}>
        <Footer i={i} t={t} size={28} />
      </div>
    </Frame>
  );
}

// ---------------- Carrossel: capa, destaques, preço ----------------
function Slide1(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.carrossel;
  const c = i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[64, 72, 52]}>
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
        <Logo i={i} t={t} height={54} />
        <Badge text={c.badge} t={t} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 44 }}>
        <Headline text={c.headline} t={t} size={headlineSize(c.headline, 112)} />
        <div style={{ display: "block", fontSize: 36, color: t.muted, marginTop: 14, lineClamp: 2, overflow: "hidden" }}>{c.subheadline}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 40 }}>
        <ProductCard i={i} t={t} width={W_FEED} height={600} />
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "auto", fontFamily: "Sora", fontWeight: 700, fontSize: 32, color: t.muted }}>Arraste para ver o preço »</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 18 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

function Slide2(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.carrossel;
  const c = i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[72, 72, 52]}>
      <div style={{ display: "flex", fontFamily: t.heading, fontWeight: t.headingWeight, fontSize: 76, letterSpacing: -1, lineHeight: 1.05 }}>Por que vale a pena</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 48, gap: 30 }}>
        {c.bullets.map((b, n) => (
          <div key={n} style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <div style={{ display: "flex", width: 76, height: 76, borderRadius: 999, backgroundColor: t.accent, color: t.onAccent, alignItems: "center", justifyContent: "center", fontFamily: "Sora", fontWeight: 800, fontSize: 38, flexShrink: 0 }}>{String(n + 1)}</div>
            <div style={{ display: "block", fontSize: 44, fontWeight: 600, lineHeight: 1.2, lineClamp: 2, overflow: "hidden", flex: 1 }}>{b}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
        <ProductCard i={i} t={t} width={W_FEED} height={430} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

export function Slide3(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.carrossel;
  const c = i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[72, 72, 52]}>
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
        <Logo i={i} t={t} height={54} />
        <Badge text={c.badge} t={t} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 90 }}>
        <div style={{ display: "block", fontSize: 44, color: t.muted, lineClamp: 2, overflow: "hidden" }}>{c.subheadline}</div>
        <div style={{ display: "flex", marginTop: 30 }}>
          <Price c={c} t={t} size={150} />
        </div>
      </div>
      {c.coupon && (
        <div style={{ display: "flex", marginTop: 56, border: `4px dashed ${t.accent}`, borderRadius: 28, padding: "28px 36px", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 34, color: t.muted }}>Cupom da loja</div>
          <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: 54, color: t.text }}>{c.coupon.replace(/^cupom\s*/i, "")}</div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", alignItems: "center", gap: 22 }}>
        <Cta text={c.cta} t={t} size={52} />
        <div style={{ display: "flex", fontSize: 30, color: t.muted }}>Compare o preço em várias lojas antes de comprar</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

/** Lista de artes (1 para feed/story, 3 para carrossel). */
export function slides(i: RenderInput) {
  const t = theme(i.style, i.colors);
  if (i.kind && i.kind !== "oferta") return kindSlides(i, t);
  if ((i.format === "story" || i.format === "reels")) return [Story(i, t)];
  if (i.format === "carrossel") return [Slide1(i, t), Slide2(i, t), Slide3(i, t)];
  return [Feed(i, t)];
}
