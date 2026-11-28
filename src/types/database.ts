// Database types for supabase-js: createClient<Database>(url, anonKey).
// Hand-written to match `supabase gen types typescript` output until the hosted project is linked.
// `npm run gen:types` regenerates (and overwrites) this file from the live schema; the helper names
// below (Tables, TablesInsert, TablesUpdate, Enums, CompositeTypes, Constants) stay the same.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type DealStatus = Database["public"]["Enums"]["deal_status"]

export type Database = {
  public: {
    Tables: {
      checkin_events: {
        Row: { created_at: string; deal_id: string | null; id: string; venue_id: string }
        Insert: { created_at?: string; deal_id?: string | null; id?: string; venue_id: string }
        Update: { created_at?: string; deal_id?: string | null; id?: string; venue_id?: string }
        Relationships: [
          { foreignKeyName: "checkin_events_deal_id_fkey"; columns: ["deal_id"]; isOneToOne: false; referencedRelation: "deals"; referencedColumns: ["id"] },
          { foreignKeyName: "checkin_events_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] },
        ]
      }
      checkins: {
        Row: {
          code: string
          created_at: string
          deal_id: string
          expires_at: string
          id: string
          redeemed_at: string | null
          status: Database["public"]["Enums"]["checkin_status"]
          user_id: string
          venue_id: string
        }
        Insert: {
          code: string
          created_at?: string
          deal_id: string
          expires_at?: string
          id?: string
          redeemed_at?: string | null
          status?: Database["public"]["Enums"]["checkin_status"]
          user_id: string
          venue_id: string
        }
        Update: {
          code?: string
          created_at?: string
          deal_id?: string
          expires_at?: string
          id?: string
          redeemed_at?: string | null
          status?: Database["public"]["Enums"]["checkin_status"]
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          { foreignKeyName: "checkins_deal_id_fkey"; columns: ["deal_id"]; isOneToOne: false; referencedRelation: "deals"; referencedColumns: ["id"] },
          { foreignKeyName: "checkins_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "checkins_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] },
        ]
      }
      cities: {
        Row: { centre_lat: number; centre_lng: number; id: string; name: string; timezone: string }
        Insert: { centre_lat: number; centre_lng: number; id: string; name: string; timezone?: string }
        Update: { centre_lat?: number; centre_lng?: number; id?: string; name?: string; timezone?: string }
        Relationships: []
      }
      confirmations: {
        Row: { created_at: string; deal_id: string; id: string; night_date: string; still_on: boolean; user_id: string }
        Insert: { created_at?: string; deal_id: string; id?: string; night_date: string; still_on: boolean; user_id: string }
        Update: { created_at?: string; deal_id?: string; id?: string; night_date?: string; still_on?: boolean; user_id?: string }
        Relationships: [
          { foreignKeyName: "confirmations_deal_id_fkey"; columns: ["deal_id"]; isOneToOne: false; referencedRelation: "deals"; referencedColumns: ["id"] },
          { foreignKeyName: "confirmations_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      deal_events: {
        Row: {
          created_at: string
          deal_id: string
          id: string
          type: Database["public"]["Enums"]["deal_event_type"]
          user_id: string | null
        }
        Insert: {
          created_at?: string
          deal_id: string
          id?: string
          type: Database["public"]["Enums"]["deal_event_type"]
          user_id?: string | null
        }
        Update: {
          created_at?: string
          deal_id?: string
          id?: string
          type?: Database["public"]["Enums"]["deal_event_type"]
          user_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "deal_events_deal_id_fkey"; columns: ["deal_id"]; isOneToOne: false; referencedRelation: "deals"; referencedColumns: ["id"] },
          { foreignKeyName: "deal_events_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      deals: {
        Row: {
          approved_by: string | null
          category: Database["public"]["Enums"]["deal_category"]
          compliance_flags: string[]
          created_at: string
          created_by: string | null
          days_of_week: number[]
          description: string | null
          end_time: string | null
          extraction_job_id: string | null
          id: string
          items: string[]
          last_confirmed_at: string | null
          price_pence: number | null
          reject_reason: string | null
          source_image_path: string | null
          source_type: Database["public"]["Enums"]["deal_source"]
          start_time: string | null
          status: DealStatus
          title: string
          updated_at: string
          valid_from: string
          valid_until: string | null
          venue_id: string | null
        }
        Insert: {
          approved_by?: string | null
          category?: Database["public"]["Enums"]["deal_category"]
          compliance_flags?: string[]
          created_at?: string
          created_by?: string | null
          days_of_week?: number[]
          description?: string | null
          end_time?: string | null
          extraction_job_id?: string | null
          id?: string
          items?: string[]
          last_confirmed_at?: string | null
          price_pence?: number | null
          reject_reason?: string | null
          source_image_path?: string | null
          source_type?: Database["public"]["Enums"]["deal_source"]
          start_time?: string | null
          status?: DealStatus
          title: string
          updated_at?: string
          valid_from?: string
          valid_until?: string | null
          venue_id?: string | null
        }
        Update: {
          approved_by?: string | null
          category?: Database["public"]["Enums"]["deal_category"]
          compliance_flags?: string[]
          created_at?: string
          created_by?: string | null
          days_of_week?: number[]
          description?: string | null
          end_time?: string | null
          extraction_job_id?: string | null
          id?: string
          items?: string[]
          last_confirmed_at?: string | null
          price_pence?: number | null
          reject_reason?: string | null
          source_image_path?: string | null
          source_type?: Database["public"]["Enums"]["deal_source"]
          start_time?: string | null
          status?: DealStatus
          title?: string
          updated_at?: string
          valid_from?: string
          valid_until?: string | null
          venue_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "deals_approved_by_fkey"; columns: ["approved_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "deals_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "deals_extraction_job_id_fkey"; columns: ["extraction_job_id"]; isOneToOne: false; referencedRelation: "extraction_jobs"; referencedColumns: ["id"] },
          { foreignKeyName: "deals_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] },
        ]
      }
      extraction_jobs: {
        Row: {
          created_at: string
          id: string
          image_path: string | null
          raw_response: Json | null
          status: Database["public"]["Enums"]["extraction_status"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          image_path?: string | null
          raw_response?: Json | null
          status?: Database["public"]["Enums"]["extraction_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          image_path?: string | null
          raw_response?: Json | null
          status?: Database["public"]["Enums"]["extraction_status"]
          user_id?: string
        }
        Relationships: [
          { foreignKeyName: "extraction_jobs_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      featured_slots: {
        Row: { created_at: string; ends_on: string; id: string; iso_dow: number; starts_on: string; venue_id: string }
        Insert: { created_at?: string; ends_on: string; id?: string; iso_dow: number; starts_on: string; venue_id: string }
        Update: { created_at?: string; ends_on?: string; id?: string; iso_dow?: number; starts_on?: string; venue_id?: string }
        Relationships: [
          { foreignKeyName: "featured_slots_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] },
        ]
      }
      profiles: {
        Row: {
          confirmed_18_at: string | null
          created_at: string
          display_name: string | null
          id: string
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          confirmed_18_at?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          confirmed_18_at?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: []
      }
      venue_staff: {
        Row: { created_at: string; user_id: string; venue_id: string }
        Insert: { created_at?: string; user_id: string; venue_id: string }
        Update: { created_at?: string; user_id?: string; venue_id?: string }
        Relationships: [
          { foreignKeyName: "venue_staff_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "venue_staff_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] },
        ]
      }
      venues: {
        Row: {
          address: string | null
          area: string | null
          city_id: string
          created_at: string
          id: string
          instagram_handle: string | null
          is_demo: boolean
          lat: number | null
          lng: number | null
          name: string
          slug: string
          website: string | null
        }
        Insert: {
          address?: string | null
          area?: string | null
          city_id: string
          created_at?: string
          id?: string
          instagram_handle?: string | null
          is_demo?: boolean
          lat?: number | null
          lng?: number | null
          name: string
          slug: string
          website?: string | null
        }
        Update: {
          address?: string | null
          area?: string | null
          city_id?: string
          created_at?: string
          id?: string
          instagram_handle?: string | null
          is_demo?: boolean
          lat?: number | null
          lng?: number | null
          name?: string
          slug?: string
          website?: string | null
        }
        Relationships: [
          { foreignKeyName: "venues_city_id_fkey"; columns: ["city_id"]; isOneToOne: false; referencedRelation: "cities"; referencedColumns: ["id"] },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      approve_deal: {
        Args: { p_deal_id: string; p_override?: boolean }
        Returns: Database["public"]["Tables"]["deals"]["Row"]
      }
      claim_extraction_job: {
        Args: { p_image_path: string | null; p_user_id: string }
        Returns: string
      }
      confirm_18: { Args: never; Returns: string }
      confirm_deal: {
        Args: { p_deal_id: string; p_still_on: boolean }
        Returns: { ended_votes: number; last_confirmed_at: string | null; status: DealStatus }[]
      }
      deals_for_night: {
        Args: { p_city: string; p_night: string }
        Returns: Database["public"]["CompositeTypes"]["deal_listing"][]
      }
      deals_tonight: {
        Args: { p_city: string }
        Returns: Database["public"]["CompositeTypes"]["deal_listing"][]
      }
      log_deal_event: {
        Args: { p_deal_id: string; p_type: Database["public"]["Enums"]["deal_event_type"] }
        Returns: undefined
      }
      match_venue: {
        Args: { p_city: string; p_name: string }
        Returns: { similarity: number; venue_id: string; venue_name: string }[]
      }
      redeem_checkin: {
        Args: { p_code: string; p_venue_id: string }
        Returns: string
      }
      reject_deal: {
        Args: { p_deal_id: string; p_reason: string }
        Returns: Database["public"]["Tables"]["deals"]["Row"]
      }
      start_checkin: {
        Args: { p_deal_id: string }
        Returns: { checkin_id: string; code: string; deal_title: string; expires_at: string; venue_name: string }[]
      }
      venue_stats: {
        Args: { p_from: string; p_to: string; p_venue_id: string }
        Returns: { night_date: string; redeemed: number; saves: number; views: number }[]
      }
    }
    Enums: {
      checkin_status: "pending" | "redeemed" | "expired"
      deal_category: "drinks" | "food" | "entry" | "other"
      deal_event_type: "view" | "save"
      deal_source: "poster" | "post_text" | "venue" | "manual"
      deal_status: "draft" | "live" | "needs_recheck" | "rejected" | "expired"
      extraction_status: "pending" | "succeeded" | "failed"
      user_role: "student" | "venue_staff" | "admin"
    }
    CompositeTypes: {
      deal_listing: {
        deal_id: string | null
        venue_id: string | null
        venue_name: string | null
        venue_slug: string | null
        area: string | null
        lat: number | null
        lng: number | null
        title: string | null
        description: string | null
        category: Database["public"]["Enums"]["deal_category"] | null
        price_pence: number | null
        items: string[] | null
        days_of_week: number[] | null
        start_time: string | null
        end_time: string | null
        valid_from: string | null
        valid_until: string | null
        last_confirmed_at: string | null
        live_now: boolean | null
        days_since_confirmed: number | null
        featured: boolean | null
      }
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
export type CompositeTypes<T extends keyof PublicSchema["CompositeTypes"]> = PublicSchema["CompositeTypes"][T]

export const Constants = {
  public: {
    Enums: {
      checkin_status: ["pending", "redeemed", "expired"],
      deal_category: ["drinks", "food", "entry", "other"],
      deal_event_type: ["view", "save"],
      deal_source: ["poster", "post_text", "venue", "manual"],
      deal_status: ["draft", "live", "needs_recheck", "rejected", "expired"],
      extraction_status: ["pending", "succeeded", "failed"],
      user_role: ["student", "venue_staff", "admin"],
    },
  },
} as const
