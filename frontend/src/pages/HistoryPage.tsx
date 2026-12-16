import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ApiError, downloadHistoryCsv, fetchHistoryApi } from "../lib/api";
import {
  formatAccuracy,
  formatDistance,
  formatRecordDateTimePtBr,
  RECORD_TYPE_LABELS,
} from "../lib/format";
import type { RecordType, TimeRecord } from "../types";

const PERIOD_KEY = "pontocerto_history_days";
const TYPE_KEY = "pontocerto_history_type";

type PeriodDays = 7 | 30 | 90;
type FilterType = "todos" | RecordType;

const PERIOD_OPTIONS: Array<{ value: PeriodDays; label: string }> = [
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
  { value: 90, label: "90 dias" },
];

const TYPE_OPTIONS: Array<{ value: FilterType; label: string }> = [
  { value: "todos", label: "Todos" },
  { value: "entrada", label: "Entrada" },
  { value: "pausa", label: "Pausa" },
  { value: "volta", label: "Volta" },
  { value: "saida", label: "Saída" },
];

function readInitialPeriod(): PeriodDays {
  try {
    const raw = Number(sessionStorage.getItem(PERIOD_KEY));
    if (raw === 7 || raw === 30 || raw === 90) return raw;
  } catch {
    // Ignore storage errors
  }
  return 30;
}

function readInitialType(): FilterType {
  try {
    const raw = sessionStorage.getItem(TYPE_KEY);
    if (
      raw === "todos" ||
      raw === "entrada" ||
      raw === "pausa" ||
      raw === "volta" ||
      raw === "saida"
    ) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return "todos";
}

export function HistoryPage() {
  const [days, setDays] = useState<PeriodDays>(readInitialPeriod);
  const [recordType, setRecordType] = useState<FilterType>(readInitialType);
  const [records, setRecords] = useState<TimeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async (period: PeriodDays, type: FilterType) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHistoryApi(period, type);
      setRecords(data);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar o histórico.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(PERIOD_KEY, String(days));
      sessionStorage.setItem(TYPE_KEY, recordType);
    } catch {
      // Ignore storage errors
    }
    void loadHistory(days, recordType);
  }, [days, recordType, loadHistory]);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadHistoryCsv(days, recordType);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Erro ao gerar o arquivo CSV.",
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <h1 className="page-title">Histórico</h1>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => void handleExport()}
          disabled={exporting}
        >
          <Download size={16} aria-hidden="true" />
          <span>{exporting ? "Exportando..." : "Exportar CSV"}</span>
        </button>
      </header>

      <section className="card filters-card" aria-label="Filtros do histórico">
        <div className="filter-group">
          <span className="filter-group__label">Período</span>
          <div className="chip-row" role="group" aria-label="Filtrar por período">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`chip ${days === opt.value ? "is-active" : ""}`}
                aria-pressed={days === opt.value}
                onClick={() => setDays(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-group">
          <span className="filter-group__label">Tipo</span>
          <div className="chip-row" role="group" aria-label="Filtrar por tipo">
            {TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`chip ${recordType === opt.value ? "is-active" : ""}`}
                aria-pressed={recordType === opt.value}
                onClick={() => setRecordType(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <p className="inline-alert inline-alert--danger" role="alert">
          {error}
        </p>
      )}

      <section className="card" aria-label="Lista de registros">
        {loading ? (
          <div className="loading-box" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Carregando registros...</span>
          </div>
        ) : records.length === 0 ? (
          <p className="empty-text">Nenhum registro encontrado no período</p>
        ) : (
          <ul className="record-list">
            {records.map((rec) => (
              <li key={rec.id} className="record-item">
                <div>
                  <span className={`type-badge type-badge--${rec.record_type}`}>
                    {RECORD_TYPE_LABELS[rec.record_type]}
                  </span>
                  {rec.is_late_entry && (
                    <span className="late-badge">
                      Fora do horário ·{" "}
                      {rec.approval_status === "aprovado"
                        ? "Aprovado"
                        : rec.approval_status === "rejeitado"
                          ? "Rejeitado"
                          : "Pendente"}
                    </span>
                  )}
                  <p className="record-item__place">{rec.workplace_name}</p>
                  <p className="record-item__meta">
                    {formatRecordDateTimePtBr(rec.effective_at ?? rec.recorded_at)}
                    {rec.informed_at ? " (horário informado)" : ""}
                  </p>
                  {rec.justification && (
                    <p className="justification-text">
                      Justificativa: {rec.justification}
                    </p>
                  )}
                </div>
                <div className="record-item__right">
                  <strong className="record-item__distance">
                    {formatDistance(rec.distance_meters)}
                  </strong>
                  <span className="record-item__meta">
                    GPS {formatAccuracy(rec.gps_accuracy_meters)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

