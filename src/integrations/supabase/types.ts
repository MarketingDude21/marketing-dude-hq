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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      admin_allowlist: {
        Row: {
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
        }
        Update: {
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      agent_chat_messages: {
        Row: {
          agent_id: string
          content: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          mode: string
          role: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          content: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          mode?: string
          role?: string
        }
        Update: {
          agent_id?: string
          content?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          mode?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_chat_messages_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_drive_used_files: {
        Row: {
          agent_id: string
          drive_file_id: string
          id: string
          used_at: string
          used_in_post_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          drive_file_id: string
          id?: string
          used_at?: string
          used_in_post_id?: string | null
        }
        Update: {
          agent_id?: string
          drive_file_id?: string
          id?: string
          used_at?: string
          used_in_post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_drive_used_files_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_drive_used_files_used_in_post_id_fkey"
            columns: ["used_in_post_id"]
            isOneToOne: false
            referencedRelation: "generated_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_photos: {
        Row: {
          agent_id: string
          caption: string | null
          created_at: string
          id: string
          media_type: string
          notes: string | null
          source: string
          status: string
          storage_path: string | null
          tags: string[]
          thumbnail_url: string | null
          updated_at: string
          url: string | null
          used_at: string | null
          used_in_post_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          caption?: string | null
          created_at?: string
          id?: string
          media_type?: string
          notes?: string | null
          source?: string
          status?: string
          storage_path?: string | null
          tags?: string[]
          thumbnail_url?: string | null
          updated_at?: string
          url?: string | null
          used_at?: string | null
          used_in_post_id?: string | null
        }
        Update: {
          agent_id?: string
          caption?: string | null
          created_at?: string
          id?: string
          media_type?: string
          notes?: string | null
          source?: string
          status?: string
          storage_path?: string | null
          tags?: string[]
          thumbnail_url?: string | null
          updated_at?: string
          url?: string | null
          used_at?: string | null
          used_in_post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_photos_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_photos_used_in_post_id_fkey"
            columns: ["used_in_post_id"]
            isOneToOne: false
            referencedRelation: "generated_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          brokerage: string | null
          challenge_started_at: string | null
          content_folders: NonNullable<Json>
          created_at: string
          drive_folder_id: string | null
          email: string | null
          full_name: string | null
          headshot_url: string | null
          id: string
          logo_url: string | null
          market_area: string | null
          media_upload_token: string | null
          metadata: NonNullable<Json>
          onboarding_legacy: boolean
          phone: string | null
          photo_source: string
          review_token: string | null
          stripe_access_managed: boolean
          stripe_checked_at: string | null
          stripe_customer_id: string | null
          stripe_subscription_status: string | null
          subscription_plan: string
          subscription_status: string
          updated_at: string
          voice_answers: NonNullable<Json>
          voice_summary: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          brokerage?: string | null
          challenge_started_at?: string | null
          content_folders?: NonNullable<Json>
          created_at?: string
          drive_folder_id?: string | null
          email?: string | null
          full_name?: string | null
          headshot_url?: string | null
          id: string
          logo_url?: string | null
          market_area?: string | null
          media_upload_token?: string | null
          metadata?: NonNullable<Json>
          onboarding_legacy?: boolean
          phone?: string | null
          photo_source?: string
          review_token?: string | null
          stripe_access_managed?: boolean
          stripe_checked_at?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_status?: string | null
          subscription_plan?: string
          subscription_status?: string
          updated_at?: string
          voice_answers?: NonNullable<Json>
          voice_summary?: string | null
          website?: string | null
        }
        Update: {
          brokerage?: string | null
          challenge_started_at?: string | null
          content_folders?: NonNullable<Json>
          created_at?: string
          drive_folder_id?: string | null
          email?: string | null
          full_name?: string | null
          headshot_url?: string | null
          id?: string
          logo_url?: string | null
          market_area?: string | null
          media_upload_token?: string | null
          metadata?: NonNullable<Json>
          onboarding_legacy?: boolean
          phone?: string | null
          photo_source?: string
          review_token?: string | null
          stripe_access_managed?: boolean
          stripe_checked_at?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_status?: string | null
          subscription_plan?: string
          subscription_status?: string
          updated_at?: string
          voice_answers?: NonNullable<Json>
          voice_summary?: string | null
          website?: string | null
        }
        Relationships: []
      }
      content_calendar_items: {
        Row: {
          created_at: string
          doc_type: string
          id: string
          month_id: string
          raw_text: string
          sort_order: number
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          doc_type: string
          id?: string
          month_id: string
          raw_text: string
          sort_order?: number
          title: string
        }
        Update: {
          created_at?: string
          doc_type?: string
          id?: string
          month_id?: string
          raw_text?: string
          sort_order?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_calendar_items_month_id_fkey"
            columns: ["month_id"]
            isOneToOne: false
            referencedRelation: "content_calendar_months"
            referencedColumns: ["id"]
          },
        ]
      }
      content_calendar_months: {
        Row: {
          archived: boolean
          created_at: string
          id: string
          month: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          created_at?: string
          id?: string
          month: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          id?: string
          month?: string
        }
        Relationships: []
      }
      feedback_history: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          notes: string | null
          post_id: string | null
          rating: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          notes?: string | null
          post_id?: string | null
          rating?: string | null
          updated_at?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          post_id?: string | null
          rating?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_history_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_history_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "generated_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      generated_posts: {
        Row: {
          agent_id: string
          archived: boolean
          content: string
          content_type: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          month: string | null
          platform: string | null
          scheduled_for: string | null
          status: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          archived?: boolean
          content: string
          content_type?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          month?: string | null
          platform?: string | null
          scheduled_for?: string | null
          status?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          agent_id?: string
          archived?: boolean
          content?: string
          content_type?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          month?: string | null
          platform?: string | null
          scheduled_for?: string | null
          status?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "generated_posts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_run_log: {
        Row: {
          after_counts: Json | null
          agent_id: string
          before_counts: Json | null
          finished_at: string | null
          id: string
          month: string
          note: string | null
          passes: number | null
          started_at: string
          started_by: string | null
          started_by_email: string | null
          status: string
          targets: Json | null
          unused_after: Json | null
        }
        ComputedFields: never
        Insert: {
          after_counts?: Json | null
          agent_id: string
          before_counts?: Json | null
          finished_at?: string | null
          id?: string
          month: string
          note?: string | null
          passes?: number | null
          started_at?: string
          started_by?: string | null
          started_by_email?: string | null
          status?: string
          targets?: Json | null
          unused_after?: Json | null
        }
        Update: {
          after_counts?: Json | null
          agent_id?: string
          before_counts?: Json | null
          finished_at?: string | null
          id?: string
          month?: string
          note?: string | null
          passes?: number | null
          started_at?: string
          started_by?: string | null
          started_by_email?: string | null
          status?: string
          targets?: Json | null
          unused_after?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "monthly_run_log_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      order_files: {
        Row: {
          agent_id: string
          created_at: string
          device_info: string | null
          duration_seconds: number | null
          height: number | null
          id: string
          kind: string
          mime_type: string | null
          order_id: string | null
          orientation: string | null
          selected: boolean
          size_bytes: number | null
          source_post_id: string | null
          storage_bucket: string
          storage_path: string
          submission_id: string | null
          take_number: number | null
          upload_status: string
          uploaded_at: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          device_info?: string | null
          duration_seconds?: number | null
          height?: number | null
          id?: string
          kind?: string
          mime_type?: string | null
          order_id?: string | null
          orientation?: string | null
          selected?: boolean
          size_bytes?: number | null
          source_post_id?: string | null
          storage_bucket?: string
          storage_path: string
          submission_id?: string | null
          take_number?: number | null
          upload_status?: string
          uploaded_at?: string | null
          width?: number | null
        }
        Update: {
          agent_id?: string
          created_at?: string
          device_info?: string | null
          duration_seconds?: number | null
          height?: number | null
          id?: string
          kind?: string
          mime_type?: string | null
          order_id?: string | null
          orientation?: string | null
          selected?: boolean
          size_bytes?: number | null
          source_post_id?: string | null
          storage_bucket?: string
          storage_path?: string
          submission_id?: string | null
          take_number?: number | null
          upload_status?: string
          uploaded_at?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "order_files_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_files_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_files_source_post_id_fkey"
            columns: ["source_post_id"]
            isOneToOne: false
            referencedRelation: "generated_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          agent_id: string
          approved_at: string | null
          client_notes: string | null
          created_at: string
          delivered_at: string | null
          delivered_post_id: string | null
          dude: string
          due_at: string | null
          editor_notes: string | null
          id: string
          job_type: string
          notified_at: string | null
          notify_error: string | null
          order_number: number
          payment_status: string
          price_cents: number | null
          source: string
          source_post_id: string | null
          started_at: string | null
          status: string
          stripe_payment_id: string | null
          submission_id: string
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          approved_at?: string | null
          client_notes?: string | null
          created_at?: string
          delivered_at?: string | null
          delivered_post_id?: string | null
          dude?: string
          due_at?: string | null
          editor_notes?: string | null
          id?: string
          job_type?: string
          notified_at?: string | null
          notify_error?: string | null
          order_number?: number
          payment_status?: string
          price_cents?: number | null
          source?: string
          source_post_id?: string | null
          started_at?: string | null
          status?: string
          stripe_payment_id?: string | null
          submission_id: string
          tier?: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          approved_at?: string | null
          client_notes?: string | null
          created_at?: string
          delivered_at?: string | null
          delivered_post_id?: string | null
          dude?: string
          due_at?: string | null
          editor_notes?: string | null
          id?: string
          job_type?: string
          notified_at?: string | null
          notify_error?: string | null
          order_number?: number
          payment_status?: string
          price_cents?: number | null
          source?: string
          source_post_id?: string | null
          started_at?: string | null
          status?: string
          stripe_payment_id?: string | null
          submission_id?: string
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_delivered_post_id_fkey"
            columns: ["delivered_post_id"]
            isOneToOne: false
            referencedRelation: "generated_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_source_post_id_fkey"
            columns: ["source_post_id"]
            isOneToOne: false
            referencedRelation: "generated_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      real_estate_idea_bank: {
        Row: {
          agent_guide: string
          audiences: string[]
          enabled: boolean
          formats: string[]
          id: string
          keywords: string[]
          label: string
          lender_guide: string | null
          months: number[]
          needs_research: boolean
          photo_guidance: string
          purpose: string
          question: string | null
          source_document_id: string
          source_folder: string | null
          source_title: string | null
        }
        ComputedFields: never
        Insert: {
          agent_guide: string
          audiences: string[]
          enabled?: boolean
          formats?: string[]
          id: string
          keywords?: string[]
          label: string
          lender_guide?: string | null
          months?: number[]
          needs_research?: boolean
          photo_guidance: string
          purpose: string
          question?: string | null
          source_document_id: string
          source_folder?: string | null
          source_title?: string | null
        }
        Update: {
          agent_guide?: string
          audiences?: string[]
          enabled?: boolean
          formats?: string[]
          id?: string
          keywords?: string[]
          label?: string
          lender_guide?: string | null
          months?: number[]
          needs_research?: boolean
          photo_guidance?: string
          purpose?: string
          question?: string | null
          source_document_id?: string
          source_folder?: string | null
          source_title?: string | null
        }
        Relationships: []
      }
      reel_render_jobs: {
        Row: {
          agent_id: string
          attached: boolean
          callback_token: string
          caption: string | null
          created_at: string
          error: string | null
          id: string
          media_id: string | null
          media_url: string | null
          render_id: string
          seen: boolean
          status: string
          target: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          attached?: boolean
          callback_token: string
          caption?: string | null
          created_at?: string
          error?: string | null
          id?: string
          media_id?: string | null
          media_url?: string | null
          render_id: string
          seen?: boolean
          status?: string
          target?: Json | null
          updated_at?: string
        }
        Update: {
          agent_id?: string
          attached?: boolean
          callback_token?: string
          caption?: string | null
          created_at?: string
          error?: string | null
          id?: string
          media_id?: string | null
          media_url?: string | null
          render_id?: string
          seen?: boolean
          status?: string
          target?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reel_render_jobs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      sso_nonces: {
        Row: {
          created_at: string
          nonce: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          nonce: string
        }
        Update: {
          created_at?: string
          nonce?: string
        }
        Relationships: []
      }
      sso_rate_limits: {
        Row: {
          bucket: string
          count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          count?: number
          window_start: string
        }
        Update: {
          bucket?: string
          count?: number
          window_start?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      sso_bump_rate_limit: {
        Args: { _bucket: string; _window_start: string }
        Returns: number
      }
      sso_find_auth_user: {
        Args: { _email: string }
        Returns: {
          email: string
          email_confirmed_at: string
          id: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
