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
  public: {
    Tables: {
      checkin_events: {
        Row: {
          created_at: string
          deal_id: string | null
          id: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          deal_id?: string | null
          id?: string
          venue_id: string
        }
        Update: {
          created_at?: string
          deal_id?: string | null
          id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checkin_events_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkin_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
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
          {
            foreignKeyName: "checkins_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkins_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          centre_lat: number
          centre_lng: number
          id: string
          name: string
          timezone: string
        }
        Insert: {
          centre_lat: number
          centre_lng: number
          id: string
          name: string
          timezone?: string
        }
        Update: {
          centre_lat?: number
          centre_lng?: number
          id?: string
          name?: string
          timezone?: string
        }
        Relationships: []
      }
      confirmations: {
        Row: {
          created_at: string
          deal_id: string
          id: string
          night_date: string
          still_on: boolean
          user_id: string
        }
        Insert: {
          created_at?: string
          deal_id: string
          id?: string
          night_date: string
          still_on: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          deal_id?: string
          id?: string
          night_date?: string
          still_on?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "confirmations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "confirmations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      crawl_requests: {
        Row: {
          created_at: string
          id: string
          raw_response: Json | null
          status: Database["public"]["Enums"]["extraction_status"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          raw_response?: Json | null
          status?: Database["public"]["Enums"]["extraction_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          raw_response?: Json | null
          status?: Database["public"]["Enums"]["extraction_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crawl_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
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
          {
            foreignKeyName: "deal_events_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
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
          status: Database["public"]["Enums"]["deal_status"]
          title: string
          updated_at: string
          valid_from: string
          valid_until: string | null
          venue_id: string | null
          venue_request_id: string | null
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
          status?: Database["public"]["Enums"]["deal_status"]
          title: string
          updated_at?: string
          valid_from?: string
          valid_until?: string | null
          venue_id?: string | null
          venue_request_id?: string | null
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
          status?: Database["public"]["Enums"]["deal_status"]
          title?: string
          updated_at?: string
          valid_from?: string
          valid_until?: string | null
          venue_id?: string | null
          venue_request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deals_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_extraction_job_id_fkey"
            columns: ["extraction_job_id"]
            isOneToOne: false
            referencedRelation: "extraction_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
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
          {
            foreignKeyName: "extraction_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      featured_slots: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          iso_dow: number
          starts_on: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          iso_dow: number
          starts_on: string
          venue_id: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          iso_dow?: number
          starts_on?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "featured_slots_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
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
      pub_crawls: {
        Row: {
          city_id: string
          created_at: string
          created_by: string
          generated_by: Database["public"]["Enums"]["crawl_source"]
          id: string
          is_public: boolean
          night_date: string
          preferences: Json
          safety_tips: string[]
          stops: Json
          summary: string | null
          title: string
        }
        Insert: {
          city_id: string
          created_at?: string
          created_by: string
          generated_by: Database["public"]["Enums"]["crawl_source"]
          id?: string
          is_public?: boolean
          night_date: string
          preferences?: Json
          safety_tips?: string[]
          stops: Json
          summary?: string | null
          title: string
        }
        Update: {
          city_id?: string
          created_at?: string
          created_by?: string
          generated_by?: Database["public"]["Enums"]["crawl_source"]
          id?: string
          is_public?: boolean
          night_date?: string
          preferences?: Json
          safety_tips?: string[]
          stops?: Json
          summary?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "pub_crawls_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pub_crawls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      societies: {
        Row: {
          city_id: string
          created_at: string
          description: string | null
          id: string
          instagram_handle: string | null
          is_demo: boolean
          name: string
          slug: string
          status: Database["public"]["Enums"]["society_status"]
          university: string | null
          verified: boolean
          website: string | null
        }
        Insert: {
          city_id: string
          created_at?: string
          description?: string | null
          id?: string
          instagram_handle?: string | null
          is_demo?: boolean
          name: string
          slug: string
          status?: Database["public"]["Enums"]["society_status"]
          university?: string | null
          verified?: boolean
          website?: string | null
        }
        Update: {
          city_id?: string
          created_at?: string
          description?: string | null
          id?: string
          instagram_handle?: string | null
          is_demo?: boolean
          name?: string
          slug?: string
          status?: Database["public"]["Enums"]["society_status"]
          university?: string | null
          verified?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "societies_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      society_events: {
        Row: {
          crawl_id: string | null
          created_at: string
          description: string | null
          ends_at: string | null
          id: string
          meeting_point: string | null
          society_id: string
          starts_at: string
          status: Database["public"]["Enums"]["event_status"]
          ticket_url: string | null
          title: string
          updated_at: string
          venue_id: string | null
        }
        Insert: {
          crawl_id?: string | null
          created_at?: string
          description?: string | null
          ends_at?: string | null
          id?: string
          meeting_point?: string | null
          society_id: string
          starts_at: string
          status?: Database["public"]["Enums"]["event_status"]
          ticket_url?: string | null
          title: string
          updated_at?: string
          venue_id?: string | null
        }
        Update: {
          crawl_id?: string | null
          created_at?: string
          description?: string | null
          ends_at?: string | null
          id?: string
          meeting_point?: string | null
          society_id?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["event_status"]
          ticket_url?: string | null
          title?: string
          updated_at?: string
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "society_events_crawl_id_fkey"
            columns: ["crawl_id"]
            isOneToOne: false
            referencedRelation: "pub_crawls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "society_events_society_id_fkey"
            columns: ["society_id"]
            isOneToOne: false
            referencedRelation: "societies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "society_events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      society_members: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["society_role"]
          society_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          role?: Database["public"]["Enums"]["society_role"]
          society_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["society_role"]
          society_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "society_members_society_id_fkey"
            columns: ["society_id"]
            isOneToOne: false
            referencedRelation: "societies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "society_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_staff: {
        Row: {
          created_at: string
          user_id: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
          venue_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_staff_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_staff_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_requests: {
        Row: {
          area: string | null
          city_id: string
          created_at: string
          id: string
          lat: number | null
          lng: number | null
          name: string
          requested_by: string | null
          venue_id: string | null
        }
        Insert: {
          area?: string | null
          city_id: string
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          requested_by?: string | null
          venue_id?: string | null
        }
        Update: {
          area?: string | null
          city_id?: string
          created_at?: string
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          requested_by?: string | null
          venue_id?: string | null
        }
        Relationships: []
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
          {
            foreignKeyName: "venues_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      request_venue: {
        Args: {
          p_area?: string
          p_city: string
          p_lat?: number
          p_lng?: number
          p_name: string
          p_user: string
        }
        Returns: string
      }
      approve_admin_drafts: {
        Args: { p_deal_ids: string[]; p_user: string }
        Returns: string[]
      }
      approve_deal: {
        Args: { p_deal_id: string; p_override?: boolean }
        Returns: {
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
          status: Database["public"]["Enums"]["deal_status"]
          title: string
          updated_at: string
          valid_from: string
          valid_until: string | null
          venue_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "deals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_crawl_request: { Args: { p_user_id: string }; Returns: string }
      claim_extraction_job: {
        Args: { p_image_path: string; p_user_id: string }
        Returns: string
      }
      confirm_18: { Args: never; Returns: string }
      confirm_deal: {
        Args: { p_deal_id: string; p_still_on: boolean }
        Returns: {
          ended_votes: number
          last_confirmed_at: string
          status: Database["public"]["Enums"]["deal_status"]
        }[]
      }
      crawl_candidates: {
        Args: { p_city: string; p_night: string }
        Returns: Database["public"]["CompositeTypes"]["deal_listing"][]
        SetofOptions: {
          from: "*"
          to: "deal_listing"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      deals_for_night: {
        Args: { p_city: string; p_night: string }
        Returns: Database["public"]["CompositeTypes"]["deal_listing"][]
        SetofOptions: {
          from: "*"
          to: "deal_listing"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      deals_tonight: {
        Args: { p_city: string }
        Returns: Database["public"]["CompositeTypes"]["deal_listing"][]
        SetofOptions: {
          from: "*"
          to: "deal_listing"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      log_deal_event: {
        Args: {
          p_deal_id: string
          p_type: Database["public"]["Enums"]["deal_event_type"]
        }
        Returns: undefined
      }
      match_venue: {
        Args: { p_city: string; p_name: string }
        Returns: {
          similarity: number
          venue_id: string
          venue_name: string
        }[]
      }
      moderate_society: {
        Args: {
          p_society_id: string
          p_status?: Database["public"]["Enums"]["society_status"]
          p_verified?: boolean
        }
        Returns: {
          city_id: string
          created_at: string
          description: string | null
          id: string
          instagram_handle: string | null
          is_demo: boolean
          name: string
          slug: string
          status: Database["public"]["Enums"]["society_status"]
          university: string | null
          verified: boolean
          website: string | null
        }
        SetofOptions: {
          from: "*"
          to: "societies"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      redeem_checkin: {
        Args: { p_code: string; p_venue_id: string }
        Returns: string
      }
      register_society: {
        Args: {
          p_city: string
          p_description?: string
          p_instagram?: string
          p_name: string
          p_university?: string
          p_website?: string
        }
        Returns: {
          city_id: string
          created_at: string
          description: string | null
          id: string
          instagram_handle: string | null
          is_demo: boolean
          name: string
          slug: string
          status: Database["public"]["Enums"]["society_status"]
          university: string | null
          verified: boolean
          website: string | null
        }
        SetofOptions: {
          from: "*"
          to: "societies"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_deal: {
        Args: { p_deal_id: string; p_reason: string }
        Returns: {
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
          status: Database["public"]["Enums"]["deal_status"]
          title: string
          updated_at: string
          valid_from: string
          valid_until: string | null
          venue_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "deals"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_checkin: {
        Args: { p_deal_id: string }
        Returns: {
          checkin_id: string
          code: string
          deal_title: string
          expires_at: string
          venue_name: string
        }[]
      }
      upcoming_events: {
        Args: { p_city: string; p_limit?: number; p_society_id?: string }
        Returns: {
          area: string
          crawl_id: string
          description: string
          ends_at: string
          event_id: string
          lat: number
          lng: number
          meeting_point: string
          society_id: string
          society_name: string
          society_slug: string
          society_verified: boolean
          starts_at: string
          status: Database["public"]["Enums"]["event_status"]
          ticket_url: string
          title: string
          venue_id: string
          venue_name: string
        }[]
      }
      venue_stats: {
        Args: { p_from: string; p_to: string; p_venue_id: string }
        Returns: {
          night_date: string
          redeemed: number
          saves: number
          views: number
        }[]
      }
    }
    Enums: {
      checkin_status: "pending" | "redeemed" | "expired"
      crawl_source: "ai" | "fallback"
      deal_category: "drinks" | "food" | "entry" | "other"
      deal_event_type: "view" | "save"
      deal_source: "poster" | "post_text" | "venue" | "manual"
      deal_status: "draft" | "live" | "needs_recheck" | "rejected" | "expired"
      event_status: "scheduled" | "cancelled"
      extraction_status: "pending" | "succeeded" | "failed"
      society_role: "owner" | "committee"
      society_status: "active" | "hidden"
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
  public: {
    Enums: {
      checkin_status: ["pending", "redeemed", "expired"],
      crawl_source: ["ai", "fallback"],
      deal_category: ["drinks", "food", "entry", "other"],
      deal_event_type: ["view", "save"],
      deal_source: ["poster", "post_text", "venue", "manual"],
      deal_status: ["draft", "live", "needs_recheck", "rejected", "expired"],
      event_status: ["scheduled", "cancelled"],
      extraction_status: ["pending", "succeeded", "failed"],
      society_role: ["owner", "committee"],
      society_status: ["active", "hidden"],
      user_role: ["student", "venue_staff", "admin"],
    },
  },
} as const
