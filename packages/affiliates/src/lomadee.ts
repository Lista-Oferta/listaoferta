import type { AffiliateAdapter } from "./index";

export interface LomadeeConfig {
  appToken: string;
  sourceId: string;
}

/**
 * Adaptador Lomadee — esqueleto.
 * TODO (etapa 2): implementar com a API atual da Lomadee
 * (lojas, ofertas por categoria/palavra-chave e cupons), mapeando para os tipos normalizados.
 */
export function createLomadeeAdapter(config: LomadeeConfig): AffiliateAdapter {
  void config;
  return {
    network: "lomadee",
    async fetchStores() {
      throw new Error("Lomadee: fetchStores não implementado");
    },
    async fetchOffers() {
      throw new Error("Lomadee: fetchOffers não implementado");
    },
    async fetchCoupons() {
      throw new Error("Lomadee: fetchCoupons não implementado");
    },
  };
}
