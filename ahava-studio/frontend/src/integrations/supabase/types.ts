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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          batch_close_minutes: number
          created_at: string
          default_cover_rule: string
          id: string
          max_retries: number
          notify_manager_telegram: boolean
          singleton: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_close_minutes?: number
          created_at?: string
          default_cover_rule?: string
          id?: string
          max_retries?: number
          notify_manager_telegram?: boolean
          singleton?: number
          updated_at?: string
        }
        Update: {
          batch_close_minutes?: number
          created_at?: string
          default_cover_rule?: string
          id?: string
          max_retries?: number
          notify_manager_telegram?: boolean
          singleton?: number
          updated_at?: string
        }
        Relationships: []
      }
      batch_exceptions: {
        Row: {
          batch_id: string
          created_at: string
          exception_type: Database["public"]["Enums"]["exception_type"]
          id: string
          message: string
          notified_at: string | null
          photo_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          exception_type: Database["public"]["Enums"]["exception_type"]
          id?: string
          message: string
          notified_at?: string | null
          photo_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          exception_type?: Database["public"]["Enums"]["exception_type"]
          id?: string
          message?: string
          notified_at?: string | null
          photo_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_exceptions_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "photo_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_exceptions_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_exceptions_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      brokers: {
        Row: {
          created_at: string
          full_name: string
          id: string
          is_active: boolean
          telegram_user_id: number
          telegram_username: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          is_active?: boolean
          telegram_user_id: number
          telegram_username?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          is_active?: boolean
          telegram_user_id?: number
          telegram_username?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      editing_standards: {
        Row: {
          ai_model: string
          approved_at: string | null
          approved_by: string | null
          created_at: string
          fix_colors: boolean
          fix_lighting: boolean
          id: string
          is_active: boolean
          name: string
          prompt: string
          remove_clutter: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_model?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          fix_colors?: boolean
          fix_lighting?: boolean
          id?: string
          is_active?: boolean
          name: string
          prompt: string
          remove_clutter?: boolean
          updated_at?: string
        }
        Update: {
          ai_model?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          fix_colors?: boolean
          fix_lighting?: boolean
          id?: string
          is_active?: boolean
          name?: string
          prompt?: string
          remove_clutter?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "editing_standards_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      imoview_accounts: {
        Row: {
          api_base_url: string
          api_key_secret_name: string
          created_at: string
          id: string
          is_default: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_base_url: string
          api_key_secret_name: string
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          api_base_url?: string
          api_key_secret_name?: string
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      imoview_sync_logs: {
        Row: {
          batch_id: string
          created_at: string
          http_status: number | null
          id: string
          operation: string
          property_id: string
          response: Json | null
          success: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          http_status?: number | null
          id?: string
          operation: string
          property_id: string
          response?: Json | null
          success: boolean
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          http_status?: number | null
          id?: string
          operation?: string
          property_id?: string
          response?: Json | null
          success?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imoview_sync_logs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "photo_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imoview_sync_logs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      photo_batches: {
        Row: {
          broker_id: string | null
          closed_at: string | null
          cover_photo_id: string | null
          cover_source: string
          created_at: string
          detected_property_code: string | null
          edited_zip_path: string | null
          editing_standard_id: string | null
          expected_photo_count: number
          id: string
          intake_finalized_at: string | null
          integrity_verified_at: string | null
          media_group_id: string | null
          original_zip_manifest: Json | null
          original_zip_path: string | null
          original_zip_sha256: string | null
          original_zip_size_bytes: number | null
          property_id: string | null
          received_photo_count: number | null
          retry_count: number
          status: Database["public"]["Enums"]["batch_status"]
          telegram_chat_id: number
          telegram_topic_id: number
          telegram_user_id: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          broker_id?: string | null
          closed_at?: string | null
          cover_photo_id?: string | null
          cover_source?: string
          created_at?: string
          detected_property_code?: string | null
          edited_zip_path?: string | null
          editing_standard_id?: string | null
          expected_photo_count?: number
          id?: string
          intake_finalized_at?: string | null
          integrity_verified_at?: string | null
          media_group_id?: string | null
          original_zip_manifest?: Json | null
          original_zip_path?: string | null
          original_zip_sha256?: string | null
          original_zip_size_bytes?: number | null
          property_id?: string | null
          received_photo_count?: number | null
          retry_count?: number
          status?: Database["public"]["Enums"]["batch_status"]
          telegram_chat_id: number
          telegram_topic_id?: number
          telegram_user_id?: number | null
          updated_at?: string
        }
        Update: {
          broker_id?: string | null
          closed_at?: string | null
          cover_photo_id?: string | null
          cover_source?: string
          created_at?: string
          detected_property_code?: string | null
          edited_zip_path?: string | null
          editing_standard_id?: string | null
          expected_photo_count?: number
          id?: string
          intake_finalized_at?: string | null
          integrity_verified_at?: string | null
          media_group_id?: string | null
          original_zip_manifest?: Json | null
          original_zip_path?: string | null
          original_zip_sha256?: string | null
          original_zip_size_bytes?: number | null
          property_id?: string | null
          received_photo_count?: number | null
          retry_count?: number
          status?: Database["public"]["Enums"]["batch_status"]
          telegram_chat_id?: number
          telegram_topic_id?: number
          telegram_user_id?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "photo_batches_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "brokers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photo_batches_editing_standard_id_fkey"
            columns: ["editing_standard_id"]
            isOneToOne: false
            referencedRelation: "editing_standards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photo_batches_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      photos: {
        Row: {
          batch_id: string
          created_at: string
          display_order: number
          download_attempts: number
          duplicate_of_photo_id: string | null
          edit_attempts: number
          edited_path: string | null
          file_size_bytes: number | null
          height: number | null
          id: string
          imoview_photo_id: string | null
          integrity_verified_at: string | null
          last_error: string | null
          original_path: string | null
          original_sha256: string | null
          sequence_number: number
          status: Database["public"]["Enums"]["photo_status"]
          telegram_file_id: string
          telegram_file_unique_id: string
          telegram_message_id: string | null
          updated_at: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          display_order: number
          download_attempts?: number
          duplicate_of_photo_id?: string | null
          edit_attempts?: number
          edited_path?: string | null
          file_size_bytes?: number | null
          height?: number | null
          id?: string
          imoview_photo_id?: string | null
          integrity_verified_at?: string | null
          last_error?: string | null
          original_path?: string | null
          original_sha256?: string | null
          sequence_number: number
          status?: Database["public"]["Enums"]["photo_status"]
          telegram_file_id: string
          telegram_file_unique_id: string
          telegram_message_id?: string | null
          updated_at?: string
          width?: number | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          display_order?: number
          download_attempts?: number
          duplicate_of_photo_id?: string | null
          edit_attempts?: number
          edited_path?: string | null
          file_size_bytes?: number | null
          height?: number | null
          id?: string
          imoview_photo_id?: string | null
          integrity_verified_at?: string | null
          last_error?: string | null
          original_path?: string | null
          original_sha256?: string | null
          sequence_number?: number
          status?: Database["public"]["Enums"]["photo_status"]
          telegram_file_id?: string
          telegram_file_unique_id?: string
          telegram_message_id?: string | null
          updated_at?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "photos_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "photo_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_duplicate_of_photo_id_fkey"
            columns: ["duplicate_of_photo_id"]
            isOneToOne: false
            referencedRelation: "photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "photos_telegram_message_id_fkey"
            columns: ["telegram_message_id"]
            isOneToOne: false
            referencedRelation: "telegram_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      processing_jobs: {
        Row: {
          attempts: number
          batch_id: string
          created_at: string
          id: string
          job_type: string
          last_error: string | null
          lease_token: string | null
          locked_at: string | null
          max_attempts: number
          photo_id: string | null
          run_after: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id: string
          created_at?: string
          id?: string
          job_type: string
          last_error?: string | null
          lease_token?: string | null
          locked_at?: string | null
          max_attempts?: number
          photo_id?: string | null
          run_after?: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          batch_id?: string
          created_at?: string
          id?: string
          job_type?: string
          last_error?: string | null
          lease_token?: string | null
          locked_at?: string | null
          max_attempts?: number
          photo_id?: string | null
          run_after?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "processing_jobs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "photo_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processing_jobs_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "photos"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          telegram_chat_id: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          telegram_chat_id?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          telegram_chat_id?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      properties: {
        Row: {
          cover_confirmed: boolean
          created_at: string
          current_stage: Database["public"]["Enums"]["property_stage"]
          id: string
          imoview_account_id: string
          imoview_property_id: string | null
          last_confirmed_at: string | null
          property_code: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_confirmed?: boolean
          created_at?: string
          current_stage?: Database["public"]["Enums"]["property_stage"]
          id?: string
          imoview_account_id: string
          imoview_property_id?: string | null
          last_confirmed_at?: string | null
          property_code: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          cover_confirmed?: boolean
          created_at?: string
          current_stage?: Database["public"]["Enums"]["property_stage"]
          id?: string
          imoview_account_id?: string
          imoview_property_id?: string | null
          last_confirmed_at?: string | null
          property_code?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "properties_imoview_account_id_fkey"
            columns: ["imoview_account_id"]
            isOneToOne: false
            referencedRelation: "imoview_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      stage_history: {
        Row: {
          actor: string
          actor_user_id: string | null
          batch_id: string
          created_at: string
          from_status: Database["public"]["Enums"]["batch_status"] | null
          id: string
          note: string | null
          property_id: string | null
          to_status: Database["public"]["Enums"]["batch_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          actor_user_id?: string | null
          batch_id: string
          created_at?: string
          from_status?: Database["public"]["Enums"]["batch_status"] | null
          id?: string
          note?: string | null
          property_id?: string | null
          to_status: Database["public"]["Enums"]["batch_status"]
          updated_at?: string
        }
        Update: {
          actor?: string
          actor_user_id?: string | null
          batch_id?: string
          created_at?: string
          from_status?: Database["public"]["Enums"]["batch_status"] | null
          id?: string
          note?: string | null
          property_id?: string | null
          to_status?: Database["public"]["Enums"]["batch_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stage_history_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stage_history_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "photo_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stage_history_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_messages: {
        Row: {
          batch_id: string | null
          broker_id: string | null
          created_at: string
          detected_property_code: string | null
          has_photo: boolean
          id: string
          media_group_id: string | null
          message_text: string | null
          processed: boolean
          raw_payload: NonNullable<Json>
          sent_at: string
          telegram_chat_id: number
          telegram_message_id: number
          telegram_update_id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          broker_id?: string | null
          created_at?: string
          detected_property_code?: string | null
          has_photo?: boolean
          id?: string
          media_group_id?: string | null
          message_text?: string | null
          processed?: boolean
          raw_payload: NonNullable<Json>
          sent_at: string
          telegram_chat_id: number
          telegram_message_id: number
          telegram_update_id: number
          updated_at?: string
        }
        Update: {
          batch_id?: string | null
          broker_id?: string | null
          created_at?: string
          detected_property_code?: string | null
          has_photo?: boolean
          id?: string
          media_group_id?: string | null
          message_text?: string | null
          processed?: boolean
          raw_payload?: NonNullable<Json>
          sent_at?: string
          telegram_chat_id?: number
          telegram_message_id?: number
          telegram_update_id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_messages_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "photo_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telegram_messages_broker_id_fkey"
            columns: ["broker_id"]
            isOneToOne: false
            referencedRelation: "brokers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_download_job: { Args: { p_job_id?: string }; Returns: Json }
      claim_preparation_job: {
        Args: { p_job_id?: string; p_job_type: string }
        Returns: Json
      }
      close_due_batches: { Args: { p_limit?: number }; Returns: Json }
      complete_download_job: {
        Args: {
          p_height: number
          p_job_id: string
          p_lease_token: string
          p_original_path: string
          p_sha256: string
          p_size: number
          p_width: number
        }
        Returns: Json
      }
      complete_integrity_job: {
        Args: { p_job_id: string; p_lease_token: string; p_report: Json }
        Returns: Json
      }
      complete_package_job: {
        Args: {
          p_job_id: string
          p_lease_token: string
          p_manifest: Json
          p_path: string
          p_sha256: string
          p_size: number
        }
        Returns: Json
      }
      fail_download_job: {
        Args: { p_error_code: string; p_job_id: string; p_lease_token: string }
        Returns: Json
      }
      fail_preparation_job: {
        Args: { p_error_code: string; p_job_id: string; p_lease_token: string }
        Returns: Json
      }
      ingest_telegram_update: { Args: { p_update: Json }; Returns: Json }
      is_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
    }
    Enums: {
      batch_status:
        | "received"
        | "downloaded"
        | "awaiting_edit"
        | "edited"
        | "ready_to_send"
        | "sent"
        | "confirmed"
        | "pending_identification"
        | "failed"
      exception_type:
        | "missing_property_code"
        | "ambiguous_batch"
        | "unrecoverable_photo"
        | "edit_failed"
        | "property_not_found_imoview"
        | "upload_failed"
        | "cover_not_confirmed"
        | "count_mismatch"
      photo_status:
        | "pending_download"
        | "downloaded"
        | "corrupted"
        | "editing"
        | "edited"
        | "edit_failed"
        | "uploaded"
      property_stage:
        | "received"
        | "downloaded"
        | "awaiting_edit"
        | "edited"
        | "ready_to_send"
        | "sent"
        | "confirmed"
      user_role: "owner" | "manager"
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
      batch_status: [
        "received",
        "downloaded",
        "awaiting_edit",
        "edited",
        "ready_to_send",
        "sent",
        "confirmed",
        "pending_identification",
        "failed",
      ],
      exception_type: [
        "missing_property_code",
        "ambiguous_batch",
        "unrecoverable_photo",
        "edit_failed",
        "property_not_found_imoview",
        "upload_failed",
        "cover_not_confirmed",
        "count_mismatch",
      ],
      photo_status: [
        "pending_download",
        "downloaded",
        "corrupted",
        "editing",
        "edited",
        "edit_failed",
        "uploaded",
      ],
      property_stage: [
        "received",
        "downloaded",
        "awaiting_edit",
        "edited",
        "ready_to_send",
        "sent",
        "confirmed",
      ],
      user_role: ["owner", "manager"],
    },
  },
} as const
