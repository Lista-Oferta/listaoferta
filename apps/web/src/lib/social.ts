/** Redes sociais oficiais do ListaOferta (rodapé e schema.org sameAs). */
export const SOCIAL = [
  { key: "instagram", label: "Instagram", handle: "@listaofertas", url: "https://www.instagram.com/listaofertas/" },
  { key: "facebook", label: "Facebook", handle: "Página ListaOferta", url: "https://www.facebook.com/listaofertas/" },
  { key: "facebook-group", label: "Grupo no Facebook", handle: "Grupo de ofertas", url: "https://www.facebook.com/groups/listaoferta" },
] as const;

/** Páginas oficiais (grupos não entram no sameAs). */
export const SAME_AS = SOCIAL.filter((s) => s.key !== "facebook-group").map((s) => s.url);
