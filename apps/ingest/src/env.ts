/** Tarefas da fila. Cada uma é pequena para caber no limite de CPU do plano gratuito (10 ms). */
export type IngestJob =
  | { type: "stores"; network: string }
  | { type: "coupons"; network: string }
  | { type: "store-offers"; network: string; networkStoreId: string; page: number };

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Opcional: a busca usa o Postgres. Configure só se voltar ao Meilisearch. */
  MEILI_HOST?: string;
  MEILI_ADMIN_KEY?: string;
  LOMADEE_API_KEY: string;
  LOMADEE_CHANNEL: string;
  /** Awin (opcional): sem estes valores a rede fica desligada. */
  AWIN_PUBLISHER_ID?: string;
  /** Conta CNPJ (MEI): tem prioridade sobre a AWIN_PUBLISHER_ID nas lojas aprovadas nas duas. Mesmo token. */
  AWIN_PUBLISHER_ID_MEI?: string;
  AWIN_API_TOKEN?: string;
  /** Rakuten (opcional) */
  RAKUTEN_CLIENT_ID?: string;
  RAKUTEN_CLIENT_SECRET?: string;
  RAKUTEN_ACCOUNT_ID?: string;
  /** Alertas de preço por e-mail (Resend) */
  RESEND_API_KEY?: string;
  ALERT_FROM?: string;
  /** Token para disparar tarefas manualmente via HTTP (header Authorization: Bearer ...). */
  ADMIN_TOKEN: string;
  INGEST_QUEUE: Queue<IngestJob>;
}
