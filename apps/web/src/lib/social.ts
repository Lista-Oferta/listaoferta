/** Redes sociais oficiais do ListaOferta (rodapé e schema.org sameAs). */
export const SOCIAL = [
  { key: "instagram", label: "Instagram", handle: "@listaofertas", url: "https://www.instagram.com/listaofertas/" },
  { key: "facebook", label: "Facebook", handle: "Página ListaOferta", url: "https://www.facebook.com/listaofertas/" },
  { key: "whatsapp", label: "Canal no WhatsApp", handle: "Canal de ofertas", url: "https://whatsapp.com/channel/0029VbEaadnHAdNZq4mQG71r" },
] as const;

/** Perfis oficiais (schema.org sameAs). */
export const SAME_AS = SOCIAL.map((s) => s.url);
