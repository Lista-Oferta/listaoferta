/**
 * Artes dos tipos de post além da oferta simples (mesmas regras do Satori: só flexbox; todo <div> com mais de um
 * filho precisa de display:flex). Mesma identidade dos modelos de oferta: logo, selo, chamada, rodapé com avisos.
 *  - comparar-lojas: o produto + tabela de lojas e preços, a mais barata em destaque;
 *  - comparar-modelos: 2–3 modelos lado a lado (no carrossel, 1 slide por modelo);
 *  - cupons: lista de cupons ativos (loja, desconto e código).
 */
import { FORMATS, brl, type PostCoupon, type PostModel } from "../../shared/types";
import { alpha, type Theme } from "./theme";
import { fx, idle, mix } from "./anim";
import { Badge, Cta, Footer, Frame, Headline, LinkBox, Logo, ProductCard, Slide3, W_FEED, W_STORY, headlineSize, type RenderInput } from "./templates";

const shadow = (t: Theme) => (t.dark ? "0 20px 50px rgba(0,0,0,0.4)" : "0 14px 36px rgba(11,18,32,0.10)");
const asset = (i: RenderInput, url: string | null | undefined) => (url ? (i.assets?.[url] ?? null) : null);

/** Logo da loja numa pílula branca (ou o nome, se o logo não carregar). */
function StoreMark({ i, store, h }: { i: RenderInput; store: { name: string; logo: string | null }; h: number }) {
  const src = asset(i, store.logo);
  return (
    <div style={{ display: "flex", width: h * 2.6, height: h, backgroundColor: "#ffffff", borderRadius: h * 0.25, alignItems: "center", justifyContent: "center", padding: h * 0.14, flexShrink: 0, border: "2px solid rgba(11,18,32,0.08)" }}>
      {src ? (
        <img src={src} width={h * 2.6 - h * 0.28} height={h - h * 0.28} style={{ objectFit: "contain" }} />
      ) : (
        <div style={{ display: "block", fontFamily: "Sora", fontWeight: 800, fontSize: h * 0.34, color: "#0b1220", lineClamp: 1, overflow: "hidden" }}>{store.name}</div>
      )}
    </div>
  );
}

function Header({ i, t, logo = 54 }: { i: RenderInput; t: Theme; logo?: number }) {
  return (
    <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
      <div style={{ display: "flex", ...fx(i.anim, 0, "down", 0.5, 40) }}>
        <Logo i={i} t={t} height={logo} />
      </div>
      <div style={{ display: "flex", ...fx(i.anim, 0.8, "pop", 0.5) }}>
        <Badge text={i.copy.badge} t={t} size={logo * 0.8} />
      </div>
    </div>
  );
}

// ---------------- comparar lojas ----------------
function StoreRows({ i, t, w, rowH, max }: { i: RenderInput; t: Theme; w: number; rowH: number; max: number }) {
  const offers = (i.offers ?? []).slice(0, max);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: rowH * 0.16, width: w }}>
      {offers.map((o, n) => {
        const best = n === 0;
        return (
          <div
            key={o.store.slug}
            style={{
              display: "flex",
              alignItems: "center",
              gap: rowH * 0.24,
              height: rowH,
              padding: `0 ${rowH * 0.28}px`,
              borderRadius: rowH * 0.3,
              backgroundColor: best ? t.accent : t.dark ? alpha("#ffffff", 0.08) : "#ffffff",
              color: best ? t.onAccent : t.text,
              border: best ? "none" : `2px solid ${t.dark ? alpha("#ffffff", 0.12) : "rgba(11,18,32,0.08)"}`,
              boxShadow: best ? shadow(t) : "none",
              ...mix(fx(i.anim, 1.8 + n * 0.35, "left", 0.45, 140), best ? idle(i.anim, "pulse", 3.4) : {}),
            }}
          >
            <StoreMark i={i} store={o.store} h={rowH * 0.62} />
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <div style={{ display: "block", fontFamily: "Sora", fontWeight: 700, fontSize: rowH * 0.3, lineClamp: 1, overflow: "hidden" }}>{o.store.name}</div>
              {best && <div style={{ display: "flex", fontSize: rowH * 0.2, fontWeight: 700, letterSpacing: 1 }}>MAIS BARATO</div>}
            </div>
            <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: rowH * (best ? 0.42 : 0.34), letterSpacing: -1, textDecoration: best ? "none" : "none" }}>{brl(o.price)}</div>
          </div>
        );
      })}
    </div>
  );
}

function StoresFeed(i: RenderInput, t: Theme, cover = false) {
  const { width: w, height: h } = FORMATS.feed;
  const c = i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[64, 72, 52]}>
      <Header i={i} t={t} />
      <div style={{ display: "flex", marginTop: 30, gap: 32, alignItems: "center" }}>
        <ProductCard i={i} t={t} width={cover ? W_FEED : 400} height={cover ? 560 : 400} pad={cover ? 48 : 32} />
        {!cover && (
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <Headline text={c.headline} t={t} size={headlineSize(c.headline, 76)} lines={3} />
            <div style={{ display: "block", fontSize: 30, color: t.muted, marginTop: 12, lineClamp: 3, overflow: "hidden" }}>{c.subheadline}</div>
          </div>
        )}
      </div>
      {cover ? (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
          <Headline text={c.headline} t={t} size={headlineSize(c.headline, 96)} />
          <div style={{ display: "block", fontSize: 36, color: t.muted, marginTop: 12, lineClamp: 2, overflow: "hidden" }}>{c.subheadline}</div>
        </div>
      ) : (
        <div style={{ display: "flex", marginTop: 34 }}>
          <StoreRows i={i} t={t} w={W_FEED} rowH={(i.offers?.length ?? 0) > 3 ? 104 : 118} max={4} />
        </div>
      )}
      <div style={{ display: "flex", justifyContent: cover ? "flex-end" : "center", marginTop: "auto" }}>
        {cover ? <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 700, fontSize: 32, color: t.muted }}>Arraste para ver as lojas »</div> : <Cta text={c.cta} t={t} />}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

function StoresTable(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.carrossel;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[72, 72, 52]}>
      <div style={{ display: "flex", fontFamily: t.heading, fontWeight: t.headingWeight, fontSize: 72, letterSpacing: -1, lineHeight: 1.05 }}>Preço em cada loja</div>
      <div style={{ display: "block", fontSize: 32, color: t.muted, marginTop: 14, lineClamp: 1, overflow: "hidden" }}>{i.copy.subheadline}</div>
      <div style={{ display: "flex", marginTop: 44 }}>
        <StoreRows i={i} t={t} w={W_FEED} rowH={128} max={5} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

function StoresStory(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.story;
  const c = i.copy;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[200, 80, 230]}>
      <Header i={i} t={t} logo={60} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 40, ...mix(fx(i.anim, 0.2, "up", 0.7, 240), idle(i.anim, "float", 0.9)) }}>
        <ProductCard i={i} t={t} width={W_STORY} height={520} pad={44} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 36, ...fx(i.anim, 1.1, "left", 0.5, 120) }}>
        <Headline text={c.headline} t={t} size={headlineSize(c.headline, 92)} />
        <div style={{ display: "block", fontSize: 36, color: t.muted, marginTop: 10, lineClamp: 1, overflow: "hidden" }}>{c.subheadline}</div>
      </div>
      <div style={{ display: "flex", marginTop: 34 }}>
        <StoreRows i={i} t={t} w={W_STORY} rowH={112} max={4} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: "auto", ...fx(i.anim, 3.6, "pop", 0.5) }}>
        <LinkBox i={i} t={t} size={34} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 26 }}>
        <Footer i={i} t={t} size={28} />
      </div>
    </Frame>
  );
}

// ---------------- comparar modelos ----------------
function ModelImg({ i, t, m, size }: { i: RenderInput; t: Theme; m: PostModel; size: number }) {
  const src = asset(i, m.image);
  return (
    <div style={{ display: "flex", width: size, height: size, backgroundColor: t.card, borderRadius: t.radius, alignItems: "center", justifyContent: "center", border: t.cardBorder ? `2px solid ${t.cardBorder}` : undefined, boxShadow: shadow(t), flexShrink: 0 }}>
      {src ? <img src={src} width={size * 0.84} height={size * 0.84} style={{ objectFit: "contain" }} /> : <div style={{ display: "flex", fontSize: 24, color: "#64748b" }}>sem foto</div>}
    </div>
  );
}

function ModelsFeed(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.feed;
  const models = (i.extra?.models ?? []).slice(0, 3);
  const n = Math.max(1, models.length);
  const gap = 24;
  const colW = (W_FEED - gap * (n - 1)) / n;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[64, 72, 52]}>
      <Header i={i} t={t} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 30 }}>
        <Headline text={i.copy.headline} t={t} size={headlineSize(i.copy.headline, 92)} />
        <div style={{ display: "block", fontSize: 34, color: t.muted, marginTop: 10, lineClamp: 1, overflow: "hidden" }}>{i.copy.subheadline}</div>
      </div>
      <div style={{ display: "flex", gap, marginTop: 36 }}>
        {models.map((m) => (
          <div key={m.slug} style={{ display: "flex", flexDirection: "column", width: colW }}>
            <ModelImg i={i} t={t} m={m} size={colW} />
            <div style={{ display: "block", fontFamily: "Sora", fontWeight: 700, fontSize: n === 3 ? 26 : 32, lineHeight: 1.2, marginTop: 16, height: (n === 3 ? 26 : 32) * 1.2 * 2, lineClamp: 2, overflow: "hidden" }}>{m.name}</div>
            <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: n === 3 ? 44 : 54, color: t.priceColor, letterSpacing: -1, marginTop: 8 }}>{brl(m.price)}</div>
            <div style={{ display: "block", fontSize: n === 3 ? 22 : 26, color: t.muted, lineClamp: 1, overflow: "hidden" }}>{`na ${m.store}`}</div>
            <div style={{ display: "block", fontSize: n === 3 ? 23 : 27, fontWeight: 600, marginTop: 12, padding: "10px 14px", borderRadius: 16, backgroundColor: alpha(t.accent, 0.16), lineClamp: 2, overflow: "hidden" }}>{m.idealFor}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: "auto" }}>
        <Cta text={i.copy.cta} t={t} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

function ModelsStory(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.story;
  const models = (i.extra?.models ?? []).slice(0, 3);
  const img = models.length === 3 ? 250 : 320;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[200, 80, 230]}>
      <Header i={i} t={t} logo={60} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 36, ...fx(i.anim, 0.3, "left", 0.5, 120) }}>
        <Headline text={i.copy.headline} t={t} size={headlineSize(i.copy.headline, 100)} />
        <div style={{ display: "block", fontSize: 36, color: t.muted, marginTop: 10, lineClamp: 1, overflow: "hidden" }}>{i.copy.subheadline}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 40 }}>
        {models.map((m, n) => (
          <div key={m.slug} style={{ display: "flex", gap: 30, alignItems: "center", ...fx(i.anim, 1.0 + n * 0.6, "up", 0.55, 120) }}>
            <ModelImg i={i} t={t} m={m} size={img} />
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <div style={{ display: "block", fontFamily: "Sora", fontWeight: 700, fontSize: 32, lineHeight: 1.2, lineClamp: 2, overflow: "hidden" }}>{m.name}</div>
              <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: 56, color: t.priceColor, letterSpacing: -1, marginTop: 6 }}>{brl(m.price)}</div>
              <div style={{ display: "block", fontSize: 26, fontWeight: 600, marginTop: 8, lineClamp: 1, overflow: "hidden" }}>{m.idealFor}</div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: "auto", ...fx(i.anim, 3.4, "pop", 0.5) }}>
        <LinkBox i={i} t={t} size={34} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 26 }}>
        <Footer i={i} t={t} size={28} />
      </div>
    </Frame>
  );
}

function ModelSlide(i: RenderInput, t: Theme, m: PostModel, n: number, total: number) {
  const { width: w, height: h } = FORMATS.carrossel;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[64, 72, 52]}>
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center" }}>
        <Logo i={i} t={t} height={50} />
        <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: 32, color: t.muted }}>{`${n} de ${total}`}</div>
      </div>
      <div style={{ display: "flex", marginTop: 30, justifyContent: "center" }}>
        <ModelImg i={i} t={t} m={m} size={500} />
      </div>
      <div style={{ display: "block", fontFamily: t.heading, fontWeight: t.headingWeight, fontSize: 52, lineHeight: 1.1, marginTop: 30, lineClamp: 2, overflow: "hidden" }}>{m.name}</div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 18, marginTop: 10 }}>
        <div style={{ display: "flex", fontFamily: "Sora", fontWeight: 800, fontSize: 72, color: t.priceColor, letterSpacing: -2 }}>{brl(m.price)}</div>
        <div style={{ display: "flex", fontSize: 30, color: t.muted }}>{`na ${m.store}`}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 18 }}>
        {m.highlights.slice(0, 3).map((hl) => (
          <div key={hl} style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", width: 16, height: 16, borderRadius: 999, backgroundColor: t.accent, flexShrink: 0 }} />
            <div style={{ display: "block", fontSize: 32, lineClamp: 1, overflow: "hidden" }}>{hl}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "block", fontSize: 32, fontWeight: 700, marginTop: "auto", padding: "16px 24px", borderRadius: 20, backgroundColor: t.accent, color: t.onAccent, lineClamp: 1, overflow: "hidden" }}>{`Ideal para: ${m.idealFor.replace(/^ideal para:?\s*/i, "")}`}</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 20 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

function ModelsCover(i: RenderInput, t: Theme) {
  const { width: w, height: h } = FORMATS.carrossel;
  const models = (i.extra?.models ?? []).slice(0, 3);
  const size = models.length === 3 ? 280 : 420;
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={[64, 72, 52]}>
      <Header i={i} t={t} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 44 }}>
        <Headline text={i.copy.headline} t={t} size={headlineSize(i.copy.headline, 120)} />
        <div style={{ display: "block", fontSize: 38, color: t.muted, marginTop: 14, lineClamp: 2, overflow: "hidden" }}>{i.copy.subheadline}</div>
      </div>
      <div style={{ display: "flex", gap: 22, marginTop: 56, justifyContent: "center" }}>
        {models.map((m) => (
          <ModelImg key={m.slug} i={i} t={t} m={m} size={size} />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "auto", fontFamily: "Sora", fontWeight: 700, fontSize: 32, color: t.muted }}>Arraste para comparar »</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 18 }}>
        <Footer i={i} t={t} />
      </div>
    </Frame>
  );
}

// ---------------- cupons ----------------
/** O título do cupom às vezes traz o código ("Use LISTA10..."): esconde, o código só aparece no site. */
function maskCode(title: string, code: string | null): string {
  const c = (code ?? "").trim();
  if (c.length < 3) return title;
  const i = title.toLowerCase().indexOf(c.toLowerCase());
  return i < 0 ? title : maskCode(title.slice(0, i) + "••••" + title.slice(i + c.length), code);
}

function CouponRows({ i, t, list, rowH }: { i: RenderInput; t: Theme; list: PostCoupon[]; rowH: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: rowH * 0.14 }}>
      {list.map((c, n) => (
        <div key={c.store.slug} style={{ ...fx(i.anim, 1.2 + n * 0.4, "left", 0.45, 140), display: "flex", alignItems: "center", gap: rowH * 0.2, height: rowH, padding: `0 ${rowH * 0.22}px`, borderRadius: rowH * 0.22, backgroundColor: t.dark ? alpha("#ffffff", 0.08) : "#ffffff", border: `2px solid ${t.dark ? alpha("#ffffff", 0.12) : "rgba(11,18,32,0.08)"}`, boxShadow: shadow(t) }}>
          <StoreMark i={i} store={c.store} h={rowH * 0.5} />
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "block", fontFamily: "Sora", fontWeight: 800, fontSize: rowH * 0.24, color: t.priceColor, lineClamp: 1, overflow: "hidden" }}>{c.discount ?? c.store.name}</div>
            <div style={{ display: "block", fontSize: rowH * 0.15, color: t.muted, lineHeight: 1.25, lineClamp: 2, overflow: "hidden" }}>{maskCode(c.title, c.code)}</div>
          </div>
          {/* o código não aparece no post (só no site, pelo link de afiliado): selo "código no link" */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", border: `3px dashed ${t.accent}`, borderRadius: rowH * 0.14, padding: `${rowH * 0.07}px ${rowH * 0.14}px`, fontFamily: "Sora", color: t.text, flexShrink: 0 }}>
            <div style={{ display: "flex", fontWeight: 800, fontSize: rowH * 0.19, letterSpacing: rowH * 0.02 }}>{c.code ? "••••••" : "ATIVAR"}</div>
            <div style={{ display: "flex", fontWeight: 700, fontSize: rowH * 0.1, color: t.muted }}>{c.code ? "código no link" : "oferta no link"}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function CouponsPage(i: RenderInput, t: Theme, fmt: "feed" | "story" | "carrossel", list: PostCoupon[], title: boolean) {
  const { width: w, height: h } = FORMATS[fmt];
  const story = fmt === "story";
  return (
    <Frame t={t} w={w} h={h} bg={i.background} pad={story ? [200, 80, 230] : [64, 72, 52]}>
      <Header i={i} t={t} logo={story ? 60 : 54} />
      {title && (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 30, ...fx(i.anim, 0.3, "left", 0.5, 120) }}>
          <Headline text={i.copy.headline} t={t} size={headlineSize(i.copy.headline, story ? 104 : 92)} />
          <div style={{ display: "block", fontSize: 34, color: t.muted, marginTop: 10, lineClamp: 1, overflow: "hidden" }}>{i.copy.subheadline}</div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
        <CouponRows i={i} t={t} list={list} rowH={story ? (list.length > 4 ? 142 : 168) : list.length > 4 ? 140 : 156} />
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: "auto", ...mix(fx(i.anim, 3.8, "pop", 0.5), idle(i.anim, "pulse", 4.3)) }}>
        <Cta text={i.copy.cta} t={t} size={story ? 44 : 38} />
      </div>
      {story && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 16, ...fx(i.anim, 4.0, "up", 0.4, 30) }}>
          <LinkBox i={i} t={t} size={30} />
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
        <Footer i={i} t={t} size={story ? 28 : 24} />
      </div>
    </Frame>
  );
}

/** Artes do tipo de post (1 para feed/story; carrossel com várias). */
export function kindSlides(i: RenderInput, t: Theme) {
  if (i.kind === "comparar-lojas") {
    if ((i.format === "story" || i.format === "reels")) return [StoresStory(i, t)];
    if (i.format === "carrossel") return [StoresFeed(i, t, true), StoresTable(i, t), Slide3(i, t)];
    return [StoresFeed(i, t)];
  }
  if (i.kind === "comparar-modelos") {
    const models = (i.extra?.models ?? []).slice(0, 3);
    if ((i.format === "story" || i.format === "reels")) return [ModelsStory(i, t)];
    if (i.format === "carrossel") return [ModelsCover(i, t), ...models.map((m, n) => ModelSlide(i, t, m, n + 1, models.length))];
    return [ModelsFeed(i, t)];
  }
  const coupons = (i.extra?.coupons ?? []).slice(0, 6);
  if ((i.format === "story" || i.format === "reels")) return [CouponsPage(i, t, "story", coupons.slice(0, 5), true)];
  if (i.format === "carrossel") return [CouponsPage(i, t, "carrossel", coupons.slice(0, 3), true), ...(coupons.length > 3 ? [CouponsPage(i, t, "carrossel", coupons.slice(3, 6), false)] : [])];
  return [CouponsPage(i, t, "feed", coupons.slice(0, 4), true)];
}
