export type UserRole = "employee" | "admin";
export type RecordType = "entrada" | "pausa" | "volta" | "saida";
export type JourneyStatus =
  | "aguardando_entrada"
  | "trabalhando"
  | "em_pausa"
  | "concluido";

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
  avatar_url?: string | null;
  workplaces: Workplace[];
}

export interface TimeRecord {
  id: number;
  user_id: number;
  workplace_id: number;
  workplace_name: string;
  record_type: RecordType;
  recorded_at: string;
  work_date: string;
  latitude: number;
  longitude: number;
  distance_meters: number;
  gps_accuracy_meters: number;
  within_radius: boolean;
}

export interface AdminRecord extends TimeRecord {
  user_name: string;
  user_email: string;
}

export interface JourneySummary {
  status: JourneyStatus;
  next_action: RecordType | null;
  worked_seconds: number;
  pause_seconds: number;
  records_count: number;
  server_time: string;
  records: TimeRecord[];
}

export interface PunchCreateResponse {
  message: string;
  record: TimeRecord;
  summary: JourneySummary;
}
