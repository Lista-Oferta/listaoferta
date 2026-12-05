import { useEffect, useState } from "react";
import type { Brand } from "../shared/types";
import { api, getToken, setToken } from "./api";
import Create from "./components/Create";
import Editor from "./components/Editor";
import Queue from "./components/Queue";
import Settings from "./components/Settings";
import Blog from "./components/Blog";
import Amazon from "./components/Amazon";

type Tab = "criar" | "fila" | "blog" | "amazon" | "config";

function Login() {
  const [v, setV] = useState("");
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form
        className="card w-full max-w-sm"
        onSubmit={(e) => {
          e.preventDefault();
          setToken(v.trim());
          location.reload();
        }}
      >
        <h1 className="font-display text-xl font-bold">Studio</h1>
        <p className="mt-1 text-sm text-slate-600">Criador de posts com IA. Informe a senha de acesso.</p>
        <label className="label mt-4" htmlFor="tk">Senha de acesso</label>
        <input id="tk" type="password" className="field" value={v} onChange={(e) => setV(e.target.value)} autoFocus />
        <button className="btn-dark mt-4 w-full">Entrar</button>
      </form>
    </div>
  );
}

export default function App() {
  const [brand, setBrand] = useState<Brand | null>(null);
  const [ai, setAi] = useState({ copy: false, background: false });
  const [tab, setTab] = useState<Tab>("criar");
  const [editing, setEditing] = useState<string | null>(() => new URLSearchParams(location.search).get("post"));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getToken()) return;
    api.brand().then((r) => (setBrand(r.brand), setAi(r.ai))).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const u = new URL(location.href);
    if (editing) u.searchParams.set("post", editing);
    else u.searchParams.delete("post");
    history.replaceState(null, "", u);
  }, [editing]);

  if (!getToken()) return <Login />;
  if (error) return <p className="p-6 text-red-700">{error}</p>;
  if (!brand) return <p className="p-6 text-slate-500">Carregando…</p>;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3">
          <span className="font-display text-lg font-bold">Studio</span>
          <span className="mr-auto text-xs text-slate-500">· {brand.name}</span>
          {(["criar", "fila", "blog", "amazon", "config"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => (setTab(t), setEditing(null))}
              className={`btn ${tab === t && !editing ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}
            >
              {t === "criar" ? "Criar post" : t === "fila" ? "Posts" : t === "blog" ? "Blog" : t === "amazon" ? "Amazon" : "Configurações"}
            </button>
          ))}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {editing ? (
          <Editor id={editing} brand={brand} ai={ai} onClose={() => (setEditing(null), setTab("fila"))} onOpen={setEditing} />
        ) : tab === "criar" ? (
          <Create brand={brand} ai={ai} onCreated={setEditing} />
        ) : tab === "fila" ? (
          <Queue onOpen={setEditing} />
        ) : tab === "blog" ? (
          <Blog brand={brand} onSaved={setBrand} />
        ) : tab === "amazon" ? (
          <Amazon />
        ) : (
          <Settings brand={brand} ai={ai} onSaved={setBrand} />
        )}
      </main>
    </div>
  );
}
