import type {
  AdminRecord,
  AdminTimesheetResponse,
  ApprovalStatus,
  JourneySummary,
  OvertimeMode,
  PunchCreateResponse,
  RecordType,
  TimeRecord,
  User,
  UserRole,
  Workplace,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || "/api";
const TOKEN_KEY = "pontocerto_token";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let detail = `Erro na requisição (${response.status}).`;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (payload?.detail) {
        detail = payload.detail;
      }
    } catch {
      // Keep fallback message
    }
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export function loginApi(email: string, password: string): Promise<LoginResponse> {
  return apiFetch<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function fetchMeApi(): Promise<User> {
  return apiFetch<User>("/auth/me");
}

export function enrollSelfieApi(imageBase64: string): Promise<{
  message: string;
  enrolled_at: string;
  user: User;
}> {
  return apiFetch("/auth/selfie/enroll", {
    method: "POST",
    body: JSON.stringify({ image_base64: imageBase64 }),
  });
}

export function updatePreferencesApi(payload: {
  default_lunch_minutes: number;
  overtime_mode: "banco_horas" | "hora_extra";
}): Promise<User> {
  return apiFetch<User>("/auth/preferences", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function logoutApi(): Promise<{ message: string }> {
  return apiFetch<{ message: string }>("/auth/logout", { method: "POST" });
}

export function fetchTodayApi(workDate?: string): Promise<JourneySummary> {
  const query = workDate ? `?work_date=${encodeURIComponent(workDate)}` : "";
  return apiFetch<JourneySummary>(`/records/today${query}`);
}

export function createRecordApi(payload: {
  record_type: RecordType;
  latitude: number;
  longitude: number;
  gps_accuracy_meters: number;
  workplace_id?: number;
  selfie_image_base64: string;
  planned_break_minutes?: number;
  overtime_mode?: OvertimeMode;
  is_late_entry?: boolean;
  justification?: string;
  informed_time?: string;
}): Promise<PunchCreateResponse> {
  return apiFetch<PunchCreateResponse>("/records", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchHistoryApi(
  days: 7 | 30 | 90,
  recordType: "todos" | RecordType,
): Promise<TimeRecord[]> {
  const params = new URLSearchParams({
    days: String(days),
    record_type: recordType,
  });
  return apiFetch<TimeRecord[]>(`/records/history?${params.toString()}`);
}

export async function downloadHistoryCsv(
  days: 7 | 30 | 90,
  recordType: "todos" | RecordType,
): Promise<void> {
  const token = getStoredToken();
  const params = new URLSearchParams({
    days: String(days),
    record_type: recordType,
  });
  const response = await fetch(`${API_BASE}/records/export.csv?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  if (!response.ok) {
    throw new ApiError(response.status, "Não foi possível exportar o arquivo CSV.");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pontocerto-historico-${days}d.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

// Admin APIs
export function fetchAdminUsersApi(): Promise<User[]> {
  return apiFetch<User[]>("/admin/users");
}

export function createAdminUserApi(payload: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  workplace_ids: number[];
  daily_workload_minutes?: number;
  overtime_mode?: OvertimeMode;
  default_lunch_minutes?: number;
}): Promise<User> {
  return apiFetch<User>("/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateAdminUserScheduleApi(
  userId: number,
  payload: {
    daily_workload_minutes: number;
    overtime_mode: OvertimeMode;
    default_lunch_minutes: number;
  },
): Promise<User> {
  return apiFetch<User>(`/admin/users/${userId}/schedule`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function resetAdminUserSelfieApi(userId: number): Promise<User> {
  return apiFetch<User>(`/admin/users/${userId}/selfie`, {
    method: "DELETE",
  });
}

export function updateAdminUserStatusApi(
  userId: number,
  isActive: boolean,
): Promise<User> {
  return apiFetch<User>(`/admin/users/${userId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ is_active: isActive }),
  });
}

export function deleteAdminUserApi(userId: number): Promise<void> {
  return apiFetch<void>(`/admin/users/${userId}`, {
    method: "DELETE",
  });
}

export function fetchAdminWorkplacesApi(): Promise<Workplace[]> {
  return apiFetch<Workplace[]>("/admin/workplaces");
}

export function createAdminWorkplaceApi(payload: {
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}): Promise<Workplace> {
  return apiFetch<Workplace>("/admin/workplaces", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteAdminWorkplaceApi(workplaceId: number): Promise<void> {
  return apiFetch<void>(`/admin/workplaces/${workplaceId}`, {
    method: "DELETE",
  });
}

export function linkUserWorkplaceApi(userId: number, workplaceId: number): Promise<User> {
  return apiFetch<User>(`/admin/users/${userId}/workplaces/${workplaceId}`, {
    method: "POST",
  });
}

export function unlinkUserWorkplaceApi(userId: number, workplaceId: number): Promise<User> {
  return apiFetch<User>(`/admin/users/${userId}/workplaces/${workplaceId}`, {
    method: "DELETE",
  });
}

export function fetchAdminRecordsApi(limit = 50): Promise<AdminRecord[]> {
  return apiFetch<AdminRecord[]>(`/admin/records?limit=${limit}`);
}

export function reviewAdminRecordApi(
  recordId: number,
  approvalStatus: Exclude<ApprovalStatus, "pendente">,
): Promise<AdminRecord> {
  return apiFetch<AdminRecord>(`/admin/records/${recordId}/review`, {
    method: "PATCH",
    body: JSON.stringify({ approval_status: approvalStatus }),
  });
}

export function fetchAdminTimesheetApi(
  days: 7 | 30 | 90,
  userId?: number,
): Promise<AdminTimesheetResponse> {
  const params = new URLSearchParams({ days: String(days) });
  if (userId !== undefined) {
    params.set("user_id", String(userId));
  }
  return apiFetch<AdminTimesheetResponse>(`/admin/timesheet?${params.toString()}`);
}

export async function downloadAdminSpreadsheetXlsx(
  days: 7 | 30 | 90,
  userId?: number,
): Promise<void> {
  const token = getStoredToken();
  const params = new URLSearchParams({ days: String(days) });
  if (userId !== undefined) {
    params.set("user_id", String(userId));
  }
  const response = await fetch(`${API_BASE}/admin/export.xlsx?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  if (!response.ok) {
    throw new ApiError(response.status, "Não foi possível gerar a planilha Excel.");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `pontocerto-planilha-admin-${days}d.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
