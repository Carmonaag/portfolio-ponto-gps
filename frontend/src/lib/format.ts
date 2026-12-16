import type { JourneyStatus, OvertimeMode, RecordType } from "../types";

export const SAO_PAULO_TZ = "America/Sao_Paulo";

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  entrada: "Entrada",
  pausa: "Pausa",
  volta: "Volta",
  saida: "Saída",
};

export const JOURNEY_STATUS_LABELS: Record<JourneyStatus, string> = {
  aguardando_entrada: "Aguardando entrada",
  trabalhando: "Trabalhando",
  em_pausa: "Em pausa",
  concluido: "Jornada concluída",
};

export const OVERTIME_MODE_LABELS: Record<OvertimeMode, string> = {
  banco_horas: "Banco de horas",
  hora_extra: "Hora extra",
  nenhum: "Sem compensação",
};

export function formatDistance(meters: number): string {
  const safe = Math.max(0, meters);
  if (safe < 1000) {
    return `${Math.round(safe)} m`;
  }
  const km = safe / 1000;
  return `${km.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  })} km`;
}

export function formatAccuracy(meters: number): string {
  return `±${Math.round(Math.max(0, meters))} m`;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, "0")}min`;
}

export function formatSignedDuration(totalSeconds: number): string {
  const sign = totalSeconds > 0 ? "+" : totalSeconds < 0 ? "-" : "";
  const abs = Math.abs(Math.floor(totalSeconds));
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  return `${sign}${hours}h ${String(minutes).padStart(2, "0")}min`;
}

export function formatClockPtBr(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatLongDatePtBr(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

export function formatTimeShortPtBr(isoString: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(isoString));
}

export function formatRecordDateTimePtBr(isoString: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(isoString));
}

export function getTodayIsoSaoPaulo(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatIsoDatePtBr(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
