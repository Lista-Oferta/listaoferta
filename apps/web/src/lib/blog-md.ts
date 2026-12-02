/**
 * Corpo dos posts do banco (blog automático): Markdown + blocos de produtos ao vivo, cada um numa linha:
 *   ::ofertas{busca="air fryer" categoria="cozinha-eletro" de="100" ate="500" ordem="desconto" limite="6" titulo="..." excluir="infantil,kids"}
 *   ::barato-e-completo{busca="air fryer" categoria="cozinha-eletro" de="100" barato="slug" completo="slug"}
 *   ::produtos{slugs="slug-1,slug-2"}
 *   ::cupons{loja="kabum" limite="4"}
 *   ::dica{titulo="Dica" tipo="dica|atencao" texto="..."}
 * HTML cru no Markdown é escapado (o texto vem da IA); links externos ganham rel="nofollow noopener".
 */
import { Marked, type Tokens } from "marked";

export type Block =
  | { kind: "html"; html: string }
  | { kind: "ofertas" | "barato-e-completo" | "produtos" | "cupons" | "dica"; props: Record<string, string> };

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

const SITE_HOST = "www.listaoferta.com.br";
const BLOCK_RE = /^::(ofertas|barato-e-completo|produtos|cupons|dica)\{(.*)\}\s*$/;
const PROP_RE = /([a-z]+)="([^"]*)"/g;

function makeMarked(headings: Heading[]) {
  const used = new Map<string, number>();
  return new Marked({
    gfm: true,
    renderer: {
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return esc(text);
      },
      heading({ tokens, depth }: Tokens.Heading) {
        const inner = this.parser.parseInline(tokens);
        const text = inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
        // o H1 é o título da página: no corpo, um "#" vira H2
        const d = Math.min(6, Math.max(2, depth));
        let slug = slugify(text) || "secao";
        const n = used.get(slug) ?? 0;
        used.set(slug, n + 1);
        if (n) slug = `${slug}-${n + 1}`;
        headings.push({ depth: d, slug, text });
        return `<h${d} id="${slug}">${inner}</h${d}>\n`;
      },
      image({ href, title, text }: Tokens.Image) {
        if (!/^https:\/\//.test(href)) return "";
        const cap = title ? `<figcaption>${esc(title)}</figcaption>` : "";
        return `<figure><img src="${esc(href)}" alt="${esc(text)}" loading="lazy" decoding="async" width="1200" height="675" />${cap}</figure>`;
      },
      link({ href, title, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens);
        if (/^(javascript|data|vbscript):/i.test(href)) return inner;
        let external = false;
        try {
          external = /^https?:/i.test(href) && new URL(href).host !== SITE_HOST;
        } catch {
          return inner;
        }
        const t = title ? ` title="${esc(title)}"` : "";
        return `<a href="${esc(href)}"${t}${external ? ' rel="nofollow noopener" target="_blank"' : ""}>${inner}</a>`;
      },
    },
  });
}

/** Divide o corpo em HTML e blocos de produtos; devolve também os títulos (sumário). */
export function parseBlogBody(body: string): { blocks: Block[]; headings: Heading[] } {
  const headings: Heading[] = [];
  const md = makeMarked(headings);
  const blocks: Block[] = [];
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text) blocks.push({ kind: "html", html: md.parse(text, { async: false }) as string });
    buf = [];
  };
  for (const line of body.split(/\r?\n/)) {
    const m = line.trim().match(BLOCK_RE);
    if (!m) {
      buf.push(line);
      continue;
    }
    flush();
    const props: Record<string, string> = {};
    for (const p of m[2]!.matchAll(PROP_RE)) props[p[1]!] = p[2]!;
    blocks.push({ kind: m[1] as Exclude<Block["kind"], "html">, props });
  }
  flush();
  return { blocks, headings };
}

/** Número de palavras do texto (sem marcação nem blocos). */
export function countWords(body: string) {
  return body
    .split(/\r?\n/)
    .filter((l) => !BLOCK_RE.test(l.trim()))
    .join(" ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\]\([^)]*\)/g, " ")
    .replace(/[#*_`>|[\]()-]/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\d]/u.test(w)).length;
}
