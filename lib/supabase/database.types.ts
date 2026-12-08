export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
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
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          data: Json
          entity: string
          entity_id: string | null
          id: number
          workspace_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          data?: Json
          entity: string
          entity_id?: string | null
          id?: never
          workspace_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          data?: Json
          entity?: string
          entity_id?: string | null
          id?: never
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_connections: {
        Row: {
          account_email: string | null
          account_id: string | null
          calendar_id: string | null
          connected_at: string
          last_error: string | null
          last_sync_at: string | null
          reminder_min: number | null
          sync_error: string | null
          user_id: string
          workspace_id: string
        }
        Insert: {
          account_email?: string | null
          account_id?: string | null
          calendar_id?: string | null
          connected_at?: string
          last_error?: string | null
          last_sync_at?: string | null
          reminder_min?: number | null
          sync_error?: string | null
          user_id: string
          workspace_id: string
        }
        Update: {
          account_email?: string | null
          account_id?: string | null
          calendar_id?: string | null
          connected_at?: string
          last_error?: string | null
          last_sync_at?: string | null
          reminder_min?: number | null
          sync_error?: string | null
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_credentials: {
        Row: {
          token_ciphertext: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          token_ciphertext: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          token_ciphertext?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_credentials_workspace_id_user_id_fkey"
            columns: ["workspace_id", "user_id"]
            isOneToOne: true
            referencedRelation: "calendar_connections"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          body_hash: string
          event_key: string
          google_event_id: string
          lesson_ids: string[]
          starts_at: string
          synced_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          body_hash: string
          event_key: string
          google_event_id: string
          lesson_ids: string[]
          starts_at: string
          synced_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          body_hash?: string
          event_key?: string
          google_event_id?: string
          lesson_ids?: string[]
          starts_at?: string
          synced_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_workspace_id_user_id_fkey"
            columns: ["workspace_id", "user_id"]
            isOneToOne: false
            referencedRelation: "calendar_connections"
            referencedColumns: ["workspace_id", "user_id"]
          },
        ]
      }
      calendar_sync_state: {
        Row: {
          dirty_at: string | null
          last_run_at: string | null
          running_until: string | null
          workspace_id: string
        }
        Insert: {
          dirty_at?: string | null
          last_run_at?: string | null
          running_until?: string | null
          workspace_id: string
        }
        Update: {
          dirty_at?: string | null
          last_run_at?: string | null
          running_until?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_sync_state_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      charges: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          id: string
          idempotency_key: string | null
          kind: Database["public"]["Enums"]["charge_kind"]
          lesson_id: string | null
          period_month: string | null
          student_id: string
          student_package_id: string | null
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          created_by?: string | null
          description: string
          due_date: string
          id?: string
          idempotency_key?: string | null
          kind: Database["public"]["Enums"]["charge_kind"]
          lesson_id?: string | null
          period_month?: string | null
          student_id: string
          student_package_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          id?: string
          idempotency_key?: string | null
          kind?: Database["public"]["Enums"]["charge_kind"]
          lesson_id?: string | null
          period_month?: string | null
          student_id?: string
          student_package_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charges_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "charges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_student_package_fk"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_package_balances"
            referencedColumns: ["student_package_id"]
          },
          {
            foreignKeyName: "charges_student_package_fk"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      confirmation_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          lesson_id: string
          response: string | null
          response_note: string | null
          token_hash: string
          used_at: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          lesson_id: string
          response?: string | null
          response_note?: string | null
          token_hash: string
          used_at?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          lesson_id?: string
          response?: string | null
          response_note?: string | null
          token_hash?: string
          used_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "confirmation_tokens_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "confirmation_tokens_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          created_at: string
          email: string | null
          id: string
          ip_hash: string | null
          message: string | null
          name: string
          notes: string | null
          phone: string | null
          source: string
          status: Database["public"]["Enums"]["lead_status"]
          student_id: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          ip_hash?: string | null
          message?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          source?: string
          status?: Database["public"]["Enums"]["lead_status"]
          student_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          ip_hash?: string | null
          message?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          source?: string
          status?: Database["public"]["Enums"]["lead_status"]
          student_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_student_fk"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "leads_student_fk"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          billing: Database["public"]["Enums"]["lesson_billing"] | null
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          confirmation_status: Database["public"]["Enums"]["confirmation_status"]
          confirmed_at: string | null
          created_at: string
          duration_min: number
          ends_at: string
          group_id: string | null
          id: string
          lesson_type: string
          meeting_url: string | null
          notes: string | null
          original_start: string | null
          price_cents: number
          series_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["lesson_status"]
          student_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          billing?: Database["public"]["Enums"]["lesson_billing"] | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          confirmation_status?: Database["public"]["Enums"]["confirmation_status"]
          confirmed_at?: string | null
          created_at?: string
          duration_min: number
          ends_at: string
          group_id?: string | null
          id?: string
          lesson_type?: string
          meeting_url?: string | null
          notes?: string | null
          original_start?: string | null
          price_cents: number
          series_id?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["lesson_status"]
          student_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          billing?: Database["public"]["Enums"]["lesson_billing"] | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          confirmation_status?: Database["public"]["Enums"]["confirmation_status"]
          confirmed_at?: string | null
          created_at?: string
          duration_min?: number
          ends_at?: string
          group_id?: string | null
          id?: string
          lesson_type?: string
          meeting_url?: string | null
          notes?: string | null
          original_start?: string | null
          price_cents?: number
          series_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["lesson_status"]
          student_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lessons_series_id_fkey"
            columns: ["series_id"]
            isOneToOne: false
            referencedRelation: "recurrence_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "lessons_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_participations: {
        Row: {
          created_at: string
          display_name: string | null
          external_meeting_id: string
          id: string
          is_host: boolean
          joined_at: string
          left_at: string | null
          participant_key: string
          provider: Database["public"]["Enums"]["video_provider"]
          student_id: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          external_meeting_id: string
          id?: string
          is_host?: boolean
          joined_at: string
          left_at?: string | null
          participant_key: string
          provider: Database["public"]["Enums"]["video_provider"]
          student_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          external_meeting_id?: string
          id?: string
          is_host?: boolean
          joined_at?: string
          left_at?: string | null
          participant_key?: string
          provider?: Database["public"]["Enums"]["video_provider"]
          student_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_participations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "meeting_participations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_participations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      message_logs: {
        Row: {
          body: string
          channel: string
          created_at: string
          external_id: string | null
          id: string
          lesson_id: string | null
          status: Database["public"]["Enums"]["message_status"]
          student_id: string | null
          template_key: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          body: string
          channel?: string
          created_at?: string
          external_id?: string | null
          id?: string
          lesson_id?: string | null
          status?: Database["public"]["Enums"]["message_status"]
          student_id?: string | null
          template_key?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          body?: string
          channel?: string
          created_at?: string
          external_id?: string | null
          id?: string
          lesson_id?: string | null
          status?: Database["public"]["Enums"]["message_status"]
          student_id?: string | null
          template_key?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_logs_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "message_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          id: string
          key: string
          name: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          body: string
          id?: string
          key: string
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          body?: string
          id?: string
          key?: string
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      operation_keys: {
        Row: {
          created_at: string
          key: string
          operation: string
          result: Json
          workspace_id: string
        }
        Insert: {
          created_at?: string
          key: string
          operation: string
          result: Json
          workspace_id: string
        }
        Update: {
          created_at?: string
          key?: string
          operation?: string
          result?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operation_keys_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      package_movements: {
        Row: {
          created_at: string
          delta: number
          id: string
          kind: string
          lesson_id: string | null
          note: string | null
          reverted_at: string | null
          student_package_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          delta: number
          id?: string
          kind: string
          lesson_id?: string | null
          note?: string | null
          reverted_at?: string | null
          student_package_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          delta?: number
          id?: string
          kind?: string
          lesson_id?: string | null
          note?: string | null
          reverted_at?: string | null
          student_package_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_movements_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_movements_student_package_id_fkey"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_package_balances"
            referencedColumns: ["student_package_id"]
          },
          {
            foreignKeyName: "package_movements_student_package_id_fkey"
            columns: ["student_package_id"]
            isOneToOne: false
            referencedRelation: "student_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_movements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      packages: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          price_cents: number
          sessions: number
          valid_days: number | null
          workspace_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          price_cents: number
          sessions: number
          valid_days?: number | null
          workspace_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          price_cents?: number
          sessions?: number
          valid_days?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "packages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_allocations: {
        Row: {
          amount_cents: number
          charge_id: string
          created_at: string
          id: string
          payment_id: string
          workspace_id: string
        }
        Insert: {
          amount_cents: number
          charge_id: string
          created_at?: string
          id?: string
          payment_id: string
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          charge_id?: string
          created_at?: string
          id?: string
          payment_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charge_balances"
            referencedColumns: ["charge_id"]
          },
          {
            foreignKeyName: "payment_allocations_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_balances"
            referencedColumns: ["payment_id"]
          },
          {
            foreignKeyName: "payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_allocations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_cents: number
          created_at: string
          created_by: string | null
          id: string
          idempotency_key: string | null
          lesson_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          received_at: string
          student_id: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        Insert: {
          amount_cents: number
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string | null
          lesson_id?: string | null
          method: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          received_at?: string
          student_id: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          created_by?: string | null
          id?: string
          idempotency_key?: string | null
          lesson_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          received_at?: string
          student_id?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      recurrence_rules: {
        Row: {
          active: boolean
          created_at: string
          duration_min: number
          freq: Database["public"]["Enums"]["recurrence_freq"]
          generated_until: string | null
          group_id: string | null
          id: string
          interval_weeks: number
          lesson_type: string
          local_time: string
          price_cents: number
          starts_on: string
          student_id: string
          timezone: string
          until: string | null
          updated_at: string
          weekdays: number[]
          workspace_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          duration_min: number
          freq?: Database["public"]["Enums"]["recurrence_freq"]
          generated_until?: string | null
          group_id?: string | null
          id?: string
          interval_weeks?: number
          lesson_type?: string
          local_time: string
          price_cents: number
          starts_on: string
          student_id: string
          timezone?: string
          until?: string | null
          updated_at?: string
          weekdays: number[]
          workspace_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          duration_min?: number
          freq?: Database["public"]["Enums"]["recurrence_freq"]
          generated_until?: string | null
          group_id?: string | null
          id?: string
          interval_weeks?: number
          lesson_type?: string
          local_time?: string
          price_cents?: number
          starts_on?: string
          student_id?: string
          timezone?: string
          until?: string | null
          updated_at?: string
          weekdays?: number[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurrence_rules_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "recurrence_rules_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurrence_rules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          auto_meeting_provider:
            | Database["public"]["Enums"]["video_provider"]
            | null
          business_name: string
          cash_collector_name: string | null
          cash_collector_phone: string | null
          cash_summary_sent_on: string | null
          default_country_code: string
          default_duration_min: number
          default_meeting_url: string | null
          default_price_cents: number
          low_package_threshold: number
          teacher_name: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          auto_meeting_provider?:
            | Database["public"]["Enums"]["video_provider"]
            | null
          business_name?: string
          cash_collector_name?: string | null
          cash_collector_phone?: string | null
          cash_summary_sent_on?: string | null
          default_country_code?: string
          default_duration_min?: number
          default_meeting_url?: string | null
          default_price_cents?: number
          low_package_threshold?: number
          teacher_name?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          auto_meeting_provider?:
            | Database["public"]["Enums"]["video_provider"]
            | null
          business_name?: string
          cash_collector_name?: string | null
          cash_collector_phone?: string | null
          cash_summary_sent_on?: string | null
          default_country_code?: string
          default_duration_min?: number
          default_meeting_url?: string | null
          default_price_cents?: number
          low_package_threshold?: number
          teacher_name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      student_packages: {
        Row: {
          created_at: string
          expires_on: string | null
          id: string
          name: string
          package_id: string | null
          price_cents: number
          purchased_on: string
          sessions_total: number
          student_id: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          expires_on?: string | null
          id?: string
          name: string
          package_id?: string | null
          price_cents: number
          purchased_on?: string
          sessions_total: number
          student_id: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          expires_on?: string | null
          id?: string
          name?: string
          package_id?: string | null
          price_cents?: number
          purchased_on?: string
          sessions_total?: number
          student_id?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_packages_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_packages_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "student_packages_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_packages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          archived_at: string | null
          billing_mode: Database["public"]["Enums"]["billing_mode"]
          color: string | null
          created_at: string
          default_duration_min: number
          default_price_cents: number
          email: string | null
          erased_at: string | null
          first_name: string
          goals: string | null
          id: string
          last_name: string
          lead_id: string | null
          level: string | null
          meeting_external_id: string | null
          meeting_provider: Database["public"]["Enums"]["video_provider"] | null
          meeting_url: string | null
          monthly_fee_cents: number | null
          payer_name: string | null
          payer_phone: string | null
          phone: string | null
          preferred_payment_method:
            | Database["public"]["Enums"]["payment_method"]
            | null
          private_notes: string | null
          school_town: string | null
          status: Database["public"]["Enums"]["student_status"]
          teacher_id: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          archived_at?: string | null
          billing_mode?: Database["public"]["Enums"]["billing_mode"]
          color?: string | null
          created_at?: string
          default_duration_min?: number
          default_price_cents?: number
          email?: string | null
          erased_at?: string | null
          first_name: string
          goals?: string | null
          id?: string
          last_name?: string
          lead_id?: string | null
          level?: string | null
          meeting_external_id?: string | null
          meeting_provider?:
            | Database["public"]["Enums"]["video_provider"]
            | null
          meeting_url?: string | null
          monthly_fee_cents?: number | null
          payer_name?: string | null
          payer_phone?: string | null
          phone?: string | null
          preferred_payment_method?:
            | Database["public"]["Enums"]["payment_method"]
            | null
          private_notes?: string | null
          school_town?: string | null
          status?: Database["public"]["Enums"]["student_status"]
          teacher_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          billing_mode?: Database["public"]["Enums"]["billing_mode"]
          color?: string | null
          created_at?: string
          default_duration_min?: number
          default_price_cents?: number
          email?: string | null
          erased_at?: string | null
          first_name?: string
          goals?: string | null
          id?: string
          last_name?: string
          lead_id?: string | null
          level?: string | null
          meeting_external_id?: string | null
          meeting_provider?:
            | Database["public"]["Enums"]["video_provider"]
            | null
          meeting_url?: string | null
          monthly_fee_cents?: number | null
          payer_name?: string | null
          payer_phone?: string | null
          phone?: string | null
          preferred_payment_method?:
            | Database["public"]["Enums"]["payment_method"]
            | null
          private_notes?: string | null
          school_town?: string | null
          status?: Database["public"]["Enums"]["student_status"]
          teacher_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      time_off: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          reason: string
          starts_on: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          reason?: string
          starts_on: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          reason?: string
          starts_on?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_off_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      video_connections: {
        Row: {
          account_email: string | null
          account_id: string | null
          connected_at: string
          connected_by: string | null
          last_error: string | null
          last_sync_at: string | null
          provider: Database["public"]["Enums"]["video_provider"]
          workspace_id: string
        }
        Insert: {
          account_email?: string | null
          account_id?: string | null
          connected_at?: string
          connected_by?: string | null
          last_error?: string | null
          last_sync_at?: string | null
          provider: Database["public"]["Enums"]["video_provider"]
          workspace_id: string
        }
        Update: {
          account_email?: string | null
          account_id?: string | null
          connected_at?: string
          connected_by?: string | null
          last_error?: string | null
          last_sync_at?: string | null
          provider?: Database["public"]["Enums"]["video_provider"]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_connections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      video_credentials: {
        Row: {
          provider: Database["public"]["Enums"]["video_provider"]
          token_ciphertext: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          provider: Database["public"]["Enums"]["video_provider"]
          token_ciphertext: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          provider?: Database["public"]["Enums"]["video_provider"]
          token_ciphertext?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_credentials_workspace_id_provider_fkey"
            columns: ["workspace_id", "provider"]
            isOneToOne: true
            referencedRelation: "video_connections"
            referencedColumns: ["workspace_id", "provider"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          disabled_at: string | null
          display_name: string | null
          role: Database["public"]["Enums"]["member_role"]
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          disabled_at?: string | null
          display_name?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          disabled_at?: string | null
          display_name?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          currency: string
          id: string
          name: string
          timezone: string
        }
        Insert: {
          created_at?: string
          currency?: string
          id?: string
          name: string
          timezone?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          name?: string
          timezone?: string
        }
        Relationships: []
      }
    }
    Views: {
      charge_balances: {
        Row: {
          allocated_cents: number | null
          amount_cents: number | null
          charge_id: string | null
          due_date: string | null
          kind: Database["public"]["Enums"]["charge_kind"] | null
          lesson_id: string | null
          open_cents: number | null
          student_id: string | null
          voided_at: string | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "charges_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "charges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_balances: {
        Row: {
          allocated_cents: number | null
          amount_cents: number | null
          payment_id: string | null
          student_id: string | null
          unallocated_cents: number | null
          voided_at: string | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      student_balances: {
        Row: {
          balance_cents: number | null
          charged_cents: number | null
          credit_cents: number | null
          open_cents: number | null
          overdue_cents: number | null
          paid_cents: number | null
          student_id: string | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "students_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      student_package_balances: {
        Row: {
          expires_on: string | null
          name: string | null
          purchased_on: string | null
          sessions_remaining: number | null
          sessions_total: number | null
          sessions_used: number | null
          student_id: string | null
          student_package_id: string | null
          voided_at: string | null
          workspace_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_packages_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_balances"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "student_packages_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_packages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_adjustment: {
        Args: {
          p_amount_cents: number
          p_idempotency_key?: string
          p_opening_balance?: boolean
          p_reason: string
          p_student_id: string
        }
        Returns: Json
      }
      add_team_member: {
        Args: {
          p_display_name: string
          p_email: string
          p_role: Database["public"]["Enums"]["member_role"]
          p_workspace_id: string
        }
        Returns: string
      }
      bootstrap_workspace: {
        Args: { p_name: string; p_teacher_name?: string; p_user: string }
        Returns: string
      }
      end_series: {
        Args: { p_from: string; p_rule_id: string }
        Returns: number
      }
      erase_student_personal_data: {
        Args: { p_student_id: string }
        Returns: Json
      }
      extend_all_series: {
        Args: { p_until: string; p_workspace_id: string }
        Returns: number
      }
      financial_summary: {
        Args: { p_from: string; p_to: string; p_workspace_id: string }
        Returns: Json
      }
      finish_lesson: {
        Args: {
          p_duration_min?: number
          p_idempotency_key?: string
          p_lesson_id: string
          p_notes?: string
          p_option: string
          p_price_cents?: number
        }
        Returns: Json
      }
      generate_monthly_charges: {
        Args: { p_month: string; p_workspace_id: string }
        Returns: number
      }
      generate_series_lessons: {
        Args: { p_from?: string; p_rule_id: string; p_until: string }
        Returns: number
      }
      record_payment: {
        Args: {
          p_amount_cents: number
          p_charge_ids?: string[]
          p_idempotency_key?: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_notes?: string
          p_received_at?: string
          p_student_id: string
        }
        Returns: Json
      }
      refund_credit: {
        Args: {
          p_amount_cents: number
          p_idempotency_key?: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_reason: string
          p_student_id: string
        }
        Returns: Json
      }
      reopen_lesson: {
        Args: { p_lesson_id: string; p_reason: string }
        Returns: Json
      }
      sell_package: {
        Args: {
          p_expires_on?: string
          p_idempotency_key?: string
          p_name: string
          p_package_id?: string
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
          p_price_cents: number
          p_sessions: number
          p_student_id: string
        }
        Returns: Json
      }
      set_member_access: {
        Args: { p_enabled: boolean; p_user_id: string; p_workspace_id: string }
        Returns: undefined
      }
      split_series: {
        Args: {
          p_duration_min: number
          p_horizon?: string
          p_lesson_id: string
          p_lesson_type: string
          p_local_time: string
          p_price_cents: number
          p_until?: string
          p_weekdays: number[]
        }
        Returns: string
      }
      submit_contact: {
        Args: {
          p_email: string
          p_ip_hash?: string
          p_message: string
          p_name: string
          p_phone: string
        }
        Returns: undefined
      }
      team_members: {
        Args: { p_workspace_id: string }
        Returns: {
          disabled_at: string
          display_name: string
          email: string
          is_me: boolean
          role: Database["public"]["Enums"]["member_role"]
          user_id: string
        }[]
      }
      update_team_member: {
        Args: {
          p_display_name: string
          p_role: Database["public"]["Enums"]["member_role"]
          p_user_id: string
          p_workspace_id: string
        }
        Returns: undefined
      }
      void_charge: {
        Args: { p_charge_id: string; p_reason: string }
        Returns: Json
      }
      void_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: Json
      }
    }
    Enums: {
      billing_mode:
        | "per_lesson"
        | "monthly_settlement"
        | "monthly_fixed"
        | "package"
      charge_kind:
        | "lesson"
        | "monthly_fee"
        | "package_sale"
        | "opening_balance"
        | "adjustment"
        | "refund"
      confirmation_status:
        | "unconfirmed"
        | "confirmed"
        | "declined"
        | "change_requested"
      lead_status: "new" | "contacted" | "trial" | "converted" | "archived"
      lesson_billing: "charge" | "monthly" | "package" | "free"
      lesson_status: "scheduled" | "completed" | "cancelled" | "no_show"
      member_role: "owner" | "admin" | "manager" | "teacher"
      message_status: "opened" | "sent" | "delivered" | "read" | "failed"
      payment_method:
        | "bizum"
        | "cash"
        | "transfer"
        | "card"
        | "other"
        | "opening_balance"
        | "adjustment"
      recurrence_freq: "weekly" | "biweekly" | "custom"
      student_status: "active" | "paused" | "archived"
      video_provider: "zoom" | "google_meet"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      billing_mode: [
        "per_lesson",
        "monthly_settlement",
        "monthly_fixed",
        "package",
      ],
      charge_kind: [
        "lesson",
        "monthly_fee",
        "package_sale",
        "opening_balance",
        "adjustment",
        "refund",
      ],
      confirmation_status: [
        "unconfirmed",
        "confirmed",
        "declined",
        "change_requested",
      ],
      lead_status: ["new", "contacted", "trial", "converted", "archived"],
      lesson_billing: ["charge", "monthly", "package", "free"],
      lesson_status: ["scheduled", "completed", "cancelled", "no_show"],
      member_role: ["owner", "admin", "manager", "teacher"],
      message_status: ["opened", "sent", "delivered", "read", "failed"],
      payment_method: [
        "bizum",
        "cash",
        "transfer",
        "card",
        "other",
        "opening_balance",
        "adjustment",
      ],
      recurrence_freq: ["weekly", "biweekly", "custom"],
      student_status: ["active", "paused", "archived"],
      video_provider: ["zoom", "google_meet"],
    },
  },
} as const

