/** Legenda final publicada (Instagram e Facebook): texto (já com os avisos obrigatórios) + hashtags. */
import type { PostCopy } from "./types";

/** O Instagram aceita até 2.200 caracteres e 30 hashtags. */
export function fullCaption(c: Pick<PostCopy, "caption" | "hashtags">) {
  const tags = c.hashtags.filter(Boolean).slice(0, 30).join(" ");
  return `${c.caption.trim()}${tags ? `\n\n${tags}` : ""}`.slice(0, 2200);
}
