import { formatDuration } from "../lib/format";

interface TodaySummaryProps {
  workedSeconds: number;
  pauseSeconds: number;
  recordsCount: number;
}

export function TodaySummary({
  workedSeconds,
  pauseSeconds,
  recordsCount,
}: TodaySummaryProps) {
  return (
    <section className="summary-grid" aria-label="Resumo do dia">
      <div className="card summary-tile">
        <span className="summary-tile__label">Trabalhado hoje</span>
        <strong className="summary-tile__value">{formatDuration(workedSeconds)}</strong>
      </div>
      <div className="card summary-tile">
        <span className="summary-tile__label">Em pausa</span>
        <strong className="summary-tile__value">{formatDuration(pauseSeconds)}</strong>
      </div>
      <div className="card summary-tile">
        <span className="summary-tile__label">Registros</span>
        <strong className="summary-tile__value">{recordsCount} / 4</strong>
      </div>
    </section>
  );
}
