export type UserRole = "employee" | "admin";
export type RecordType = "entrada" | "pausa" | "volta" | "saida";
export type JourneyStatus =
  | "aguardando_entrada"
  | "trabalhando"
  | "em_pausa"
  | "concluido";
export type OvertimeMode = "banco_horas" | "hora_extra" | "nenhum";
export type ApprovalStatus = "aprovado" | "pendente" | "rejeitado";

export type ThemePreference = "light" | "dark" | "system";
export type TabId = "inicio" | "historico" | "ajustes" | "admin";

export interface Workplace {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_active?: boolean;
  avatar_url?: string | null;
  has_selfie_enrolled: boolean;
  selfie_enrolled_at?: string | null;
  daily_workload_minutes: number;
  overtime_mode: OvertimeMode;
  default_lunch_minutes: number;
  workplaces: Workplace[];
}

export interface TimeRecord {
  id: number;
  user_id: number;
  workplace_id: number;
  workplace_name: string;
  record_type: RecordType;
  recorded_at: string;
  informed_at?: string | null;
  effective_at?: string;
  work_date: string;
  latitude: number;
  longitude: number;
  distance_meters: number;
  gps_accuracy_meters: number;
  within_radius: boolean;
  selfie_verified: boolean;
  selfie_similarity?: number | null;
  planned_break_minutes?: number | null;
  overtime_mode?: OvertimeMode | null;
  is_late_entry?: boolean;
  justification?: string | null;
  approval_status?: ApprovalStatus;
}

export interface AdminRecord extends TimeRecord {
  user_name: string;
  user_email: string;
}

export interface JourneySummary {
  work_date?: string;
  status: JourneyStatus;
  next_action: RecordType | null;
  worked_seconds: number;
  pause_seconds: number;
  expected_seconds: number;
  overtime_seconds: number;
  bank_delta_seconds: number;
  cumulative_overtime_seconds: number;
  cumulative_bank_seconds: number;
  overtime_mode: OvertimeMode;
  planned_break_minutes: number;
  records_count: number;
  server_time: string;
  records: TimeRecord[];
}

export interface PunchCreateResponse {
  message: string;
  record: TimeRecord;
  summary: JourneySummary;
}

export interface AdminTimesheetUserSummary {
  user_id: number;
  user_name: string;
  user_email: string;
  daily_workload_minutes: number;
  overtime_mode: OvertimeMode;
  default_lunch_minutes: number;
  days_worked: number;
  total_worked_seconds: number;
  total_pause_seconds: number;
  total_overtime_seconds: number;
  bank_balance_seconds: number;
}

export interface AdminTimesheetDay {
  work_date: string;
  user_id: number;
  user_name: string;
  workplace_name: string;
  entrada_at?: string | null;
  pausa_at?: string | null;
  volta_at?: string | null;
  saida_at?: string | null;
  planned_break_minutes: number;
  worked_seconds: number;
  pause_seconds: number;
  expected_seconds: number;
  overtime_seconds: number;
  bank_delta_seconds: number;
  overtime_mode: OvertimeMode;
  all_selfies_verified: boolean;
  has_late_entry?: boolean;
  justifications?: string;
  pending_reviews?: number;
  rejected_reviews?: number;
}

export interface AdminTimesheetResponse {
  days: number;
  users: AdminTimesheetUserSummary[];
  daily_rows: AdminTimesheetDay[];
}
