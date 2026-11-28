import { useEffect, useId, useRef, useState } from "react";

interface Suggestion {
  slug: string;
  title: string;
  minPrice: number | null;
  imageUrl?: string;
  offerCount?: number;
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export default function SearchBox({ initialQuery = "" }: { initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setItems([]);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (res.ok) {
          setItems(await res.json());
          setActive(-1);
        }
      } catch {
        /* abortado ou offline */
      }
    }, 150);
    return () => clearTimeout(t);
  }, [q]);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || !items.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      window.location.href = `/produto/${items[active]!.slug}`;
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && items.length > 0;

  return (
    <form action="/busca" method="get" role="search" className="relative">
      <input
        type="search"
        name="q"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        placeholder="Busque produtos, marcas ou lojas"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className="w-full rounded-full border border-brand-100 bg-brand-50 px-5 py-2.5 pr-12 text-sm text-brand-900 placeholder:text-muted outline-none focus:border-brand-600 focus:bg-white focus:ring-2 focus:ring-brand-100"
      />
      <button
        type="submit"
        aria-label="Buscar"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-accent-500 p-2 text-brand-900 hover:bg-accent-600"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </button>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 mt-2 overflow-hidden rounded-xl border border-brand-100 bg-white shadow-lg"
        >
          {items.map((it, i) => (
            <li key={it.slug} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <a
                href={`/produto/${it.slug}`}
                className={`flex items-center gap-3 px-4 py-2 text-sm ${i === active ? "bg-brand-50" : "hover:bg-brand-50"}`}
              >
                {it.imageUrl ? (
                  <img src={it.imageUrl} alt="" width={36} height={36} className="h-9 w-9 object-contain" loading="lazy" />
                ) : (
                  <span className="h-9 w-9 rounded bg-brand-50" />
                )}
                <span className="flex-1 line-clamp-1">{it.title}</span>
                {it.minPrice != null && (
                  <span className="shrink-0 font-semibold text-brand-700">{brl.format(it.minPrice)}</span>
                )}
              </a>
            </li>
          ))}
          <li>
            <button type="submit" className="w-full px-4 py-2 text-left text-sm text-brand-700 hover:bg-brand-50">
              Ver todos os resultados para "{q.trim()}"
            </button>
          </li>
        </ul>
      )}
    </form>
  );
}
