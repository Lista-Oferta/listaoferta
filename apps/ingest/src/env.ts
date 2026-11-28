export interface IngestJob {
  type: "store-offers";
  network: string;
  networkStoreId: string;
  page: number;
}

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Opcional: a busca usa o Postgres. Configure só se voltar ao Meilisearch. */
  MEILI_HOST?: string;
  MEILI_ADMIN_KEY?: string;
  LOMADEE_API_KEY: string;
  LOMADEE_CHANNEL: string;
  /** Token para disparar tarefas manualmente via HTTP (header Authorization: Bearer ...). */
  ADMIN_TOKEN: string;
  INGEST_QUEUE: Queue<IngestJob>;
}
