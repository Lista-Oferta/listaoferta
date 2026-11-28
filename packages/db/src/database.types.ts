export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      brands: {
        Row: {
          id: number
          name: string
          slug: string
        }
        Insert: {
          id?: never
          name: string
          slug: string
        }
        Update: {
          id?: never
          name?: string
          slug?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          id: number
          name: string
          parent_id: number | null
          path: string
          slug: string
          sort_order: number
        }
        Insert: {
          id?: never
          name: string
          parent_id?: number | null
          path: string
          slug: string
          sort_order?: number
        }
        Update: {
          id?: never
          name?: string
          parent_id?: number | null
          path?: string
          slug?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      clicks: {
        Row: {
          country: string | null
          coupon_id: string | null
          created_at: string
          id: number
          offer_id: string | null
          product_id: string | null
          source_path: string | null
          store_id: number | null
          ua_hash: string | null
        }
        Insert: {
          country?: string | null
          coupon_id?: string | null
          created_at?: string
          id?: never
          offer_id?: string | null
          product_id?: string | null
          source_path?: string | null
          store_id?: number | null
          ua_hash?: string | null
        }
        Update: {
          country?: string | null
          coupon_id?: string | null
          created_at?: string
          id?: never
          offer_id?: string | null
          product_id?: string | null
          source_path?: string | null
          store_id?: number | null
          ua_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clicks_coupon_id_fkey"
            columns: ["coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clicks_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
        ]
      }
      coupons: {
        Row: {
          affiliate_url: string
          code: string | null
          created_at: string
          description: string | null
          discount_type: Database["public"]["Enums"]["discount_type"]
          discount_value: number | null
          expires_at: string | null
          external_id: string | null
          id: string
          is_active: boolean
          min_purchase: number | null
          network: string
          starts_at: string | null
          store_id: number
          title: string
          updated_at: string
        }
        Insert: {
          affiliate_url: string
          code?: string | null
          created_at?: string
          description?: string | null
          discount_type?: Database["public"]["Enums"]["discount_type"]
          discount_value?: number | null
          expires_at?: string | null
          external_id?: string | null
          id?: string
          is_active?: boolean
          min_purchase?: number | null
          network: string
          starts_at?: string | null
          store_id: number
          title: string
          updated_at?: string
        }
        Update: {
          affiliate_url?: string
          code?: string | null
          created_at?: string
          description?: string | null
          discount_type?: Database["public"]["Enums"]["discount_type"]
          discount_value?: number | null
          expires_at?: string | null
          external_id?: string | null
          id?: string
          is_active?: boolean
          min_purchase?: number | null
          network?: string
          starts_at?: string | null
          store_id?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupons_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          affiliate_url: string
          external_id: string
          first_seen_at: string
          gtin: string | null
          id: string
          image_url: string | null
          in_stock: boolean
          installments: Json | null
          last_seen_at: string
          list_price: number | null
          price: number
          product_id: string | null
          raw: Json | null
          shipping_price: number | null
          store_id: number
          title: string
          url: string
        }
        Insert: {
          affiliate_url: string
          external_id: string
          first_seen_at?: string
          gtin?: string | null
          id?: string
          image_url?: string | null
          in_stock?: boolean
          installments?: Json | null
          last_seen_at?: string
          list_price?: number | null
          price: number
          product_id?: string | null
          raw?: Json | null
          shipping_price?: number | null
          store_id: number
          title: string
          url: string
        }
        Update: {
          affiliate_url?: string
          external_id?: string
          first_seen_at?: string
          gtin?: string | null
          id?: string
          image_url?: string | null
          in_stock?: boolean
          installments?: Json | null
          last_seen_at?: string
          list_price?: number | null
          price?: number
          product_id?: string | null
          raw?: Json | null
          shipping_price?: number | null
          store_id?: number
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "offers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history: {
        Row: {
          captured_at: string
          offer_id: string
          price: number
        }
        Insert: {
          captured_at?: string
          offer_id: string
          price: number
        }
        Update: {
          captured_at?: string
          offer_id?: string
          price?: number
        }
        Relationships: [
          {
            foreignKeyName: "price_history_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          attributes: Json
          brand_id: number | null
          category_id: number | null
          created_at: string
          description: string | null
          discount_pct: number | null
          gtin: string | null
          id: string
          image_url: string | null
          max_price: number | null
          min_price: number | null
          model: string | null
          offer_count: number
          search_vector: unknown
          slug: string
          store_names: string[]
          title: string
          updated_at: string
        }
        Insert: {
          attributes?: Json
          brand_id?: number | null
          category_id?: number | null
          created_at?: string
          description?: string | null
          discount_pct?: number | null
          gtin?: string | null
          id?: string
          image_url?: string | null
          max_price?: number | null
          min_price?: number | null
          model?: string | null
          offer_count?: number
          search_vector?: unknown
          slug: string
          store_names?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          attributes?: Json
          brand_id?: number | null
          category_id?: number | null
          created_at?: string
          description?: string | null
          discount_pct?: number | null
          gtin?: string | null
          id?: string
          image_url?: string | null
          max_price?: number | null
          min_price?: number | null
          model?: string | null
          offer_count?: number
          search_vector?: unknown
          slug?: string
          store_names?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      search_synonyms: {
        Row: {
          synonyms: string[]
          term: string
        }
        Insert: {
          synonyms: string[]
          term: string
        }
        Update: {
          synonyms?: string[]
          term?: string
        }
        Relationships: []
      }
      stores: {
        Row: {
          created_at: string
          id: number
          is_active: boolean
          logo_url: string | null
          name: string
          network: string
          network_store_id: string | null
          slug: string
          website_url: string | null
        }
        Insert: {
          created_at?: string
          id?: never
          is_active?: boolean
          logo_url?: string | null
          name: string
          network: string
          network_store_id?: string | null
          slug: string
          website_url?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          is_active?: boolean
          logo_url?: string | null
          name?: string
          network?: string
          network_store_id?: string | null
          slug?: string
          website_url?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      build_search_query: { Args: { p_q: string }; Returns: unknown }
      expire_stale_offers: { Args: { p_hours?: number }; Returns: string[] }
      f_unaccent: { Args: { "": string }; Returns: string }
      match_offers: { Args: { p_offer_ids: string[] }; Returns: string[] }
      norm: { Args: { t: string }; Returns: string }
      product_docs: { Args: { p_ids: string[] }; Returns: Json[] }
      product_ids_after: {
        Args: { p_after: string; p_limit?: number }
        Returns: string[]
      }
      refresh_product_stats: { Args: { p_id: string }; Returns: undefined }
      search_products: {
        Args: {
          p_brands?: string[]
          p_categories?: string[]
          p_max_price?: number
          p_min_price?: number
          p_page?: number
          p_page_size?: number
          p_q?: string
          p_sort?: string
          p_stores?: string[]
        }
        Returns: Json
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      slugify: { Args: { t: string }; Returns: string }
      suggest_products: {
        Args: { p_limit?: number; p_q: string }
        Returns: Json
      }
      unaccent: { Args: { "": string }; Returns: string }
    }
    Enums: {
      discount_type: "percent" | "fixed" | "free_shipping" | "other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      discount_type: ["percent", "fixed", "free_shipping", "other"],
    },
  },
} as const
