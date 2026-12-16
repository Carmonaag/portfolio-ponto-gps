import { formatDuration, formatSignedDuration } from "../lib/format";
import type { OvertimeMode } from "../types";

interface TodaySummaryProps {
  workedSeconds: number;
  pauseSeconds: number;
  overtimeSeconds: number;
  cumulativeBankSeconds: number;
  overtimeMode: OvertimeMode;
  recordsCount: number;
  isToday?: boolean;
}

export function TodaySummary({
  workedSeconds,
  pauseSeconds,
  overtimeSeconds,
  cumulativeBankSeconds,
  overtimeMode,
  recordsCount,
  isToday = true,
}: TodaySummaryProps) {
  return (
    <section className="summary-grid summary-grid--4" aria-label="Resumo do dia">
      <div className="card summary-tile">
        <span className="summary-tile__label">
          {isToday ? "Trabalhado hoje" : "Trabalhado no dia"}
        </span>
        <strong className="summary-tile__value">{formatDuration(workedSeconds)}</strong>
      </div>
      <div className="card summary-tile">
        <span className="summary-tile__label">Em pausa</span>
        <strong className="summary-tile__value">{formatDuration(pauseSeconds)}</strong>
      </div>
      <div className="card summary-tile">
        <span className="summary-tile__label">
          {overtimeMode === "hora_extra"
            ? isToday
              ? "Extras hoje"
              : "Extras no dia"
            : "Saldo banco"}
        </span>
        <strong className="summary-tile__value">
          {overtimeMode === "hora_extra"
            ? formatDuration(overtimeSeconds)
            : formatSignedDuration(cumulativeBankSeconds)}
        </strong>
      </div>
      <div className="card summary-tile">
        <span className="summary-tile__label">Registros</span>
        <strong className="summary-tile__value">{recordsCount} / 4</strong>
      </div>
    </section>
  );
}
