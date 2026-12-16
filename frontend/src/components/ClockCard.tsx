import { CheckCircle2, ClockAlert, Coffee, LogIn, LogOut, Play } from "lucide-react";
import { useEffect, useState } from "react";
import {
  formatClockPtBr,
  formatLongDatePtBr,
  formatTimeShortPtBr,
  JOURNEY_STATUS_LABELS,
  RECORD_TYPE_LABELS,
} from "../lib/format";
import type { JourneyStatus, OvertimeMode, RecordType } from "../types";

const BREAK_PRESETS = [30, 45, 60, 90, 120];
const ALL_STAGES: RecordType[] = ["entrada", "pausa", "volta", "saida"];

interface ClockCardProps {
  journeyStatus: JourneyStatus;
  nextAction: RecordType | null;
  recordedTypes: RecordType[];
  canPunch: boolean;
  submitting: boolean;
  blockReason: string | null;
  feedback: { type: "success" | "error"; text: string } | null;
  lunchMinutes: number;
  onChangeLunchMinutes: (minutes: number) => void;
  overtimeMode: OvertimeMode;
  onChangeOvertimeMode: (mode: "banco_horas" | "hora_extra") => void;
  isLateEntry: boolean;
  onToggleLateEntry: (enabled: boolean) => void;
  selectedRecordType: RecordType;
  onSelectRecordType: (type: RecordType) => void;
  informedTime: string;
  onChangeInformedTime: (time: string) => void;
  justification: string;
  onChangeJustification: (text: string) => void;
  pauseStartedAt?: string | null;
  onPunch: (recordType: RecordType) => void;
}

export function ClockCard({
  journeyStatus,
  nextAction,
  recordedTypes,
  canPunch,
  submitting,
  blockReason,
  feedback,
  lunchMinutes,
  onChangeLunchMinutes,
  overtimeMode,
  onChangeOvertimeMode,
  isLateEntry,
  onToggleLateEntry,
  selectedRecordType,
  onSelectRecordType,
  informedTime,
  onChangeInformedTime,
  justification,
  onChangeJustification,
  pauseStartedAt,
  onPunch,
}: ClockCardProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remainingStages = ALL_STAGES.filter((s) => !recordedTypes.includes(s));
  const activeAction: RecordType | null =
    isLateEntry && remainingStages.length > 0
      ? remainingStages.includes(selectedRecordType)
        ? selectedRecordType
        : remainingStages[0]
      : nextAction;

  const getActionMeta = (action: RecordType) => {
    switch (action) {
      case "entrada":
        return { label: "Entrar / Entrada", variant: "entrada", Icon: LogIn };
      case "pausa":
        return {
          label: `Iniciar Almoço (${lunchMinutes} min)`,
          variant: "pausa",
          Icon: Coffee,
        };
      case "volta":
        return { label: "Voltar do Almoço", variant: "volta", Icon: Play };
      case "saida":
        return { label: "Registrar Saída", variant: "saida", Icon: LogOut };
    }
  };

  const actionMeta = activeAction ? getActionMeta(activeAction) : null;
  const ActionIcon = actionMeta ? actionMeta.Icon : CheckCircle2;

  const expectedReturnTime =
    pauseStartedAt && journeyStatus === "em_pausa"
      ? formatTimeShortPtBr(
          new Date(new Date(pauseStartedAt).getTime() + lunchMinutes * 60_000).toISOString(),
        )
      : null;

  const justificationOk = !isLateEntry || justification.trim().length >= 5;

  return (
    <section className="card clock-card" aria-label="Relógio e registro de ponto">
      <div className="clock-card__header">
        <span className={`journey-badge journey-badge--${journeyStatus}`}>
          {JOURNEY_STATUS_LABELS[journeyStatus]}
        </span>
      </div>

      <div className="clock-display" aria-live="off">
        <time className="clock-display__time">{formatClockPtBr(now)}</time>
        <p className="clock-display__date">{formatLongDatePtBr(now)}</p>
      </div>

      {remainingStages.length > 0 && (
        <div className="flexible-controls">
          <div className="flexible-group">
            <span className="flexible-group__label">
              Intervalo de almoço / descanso (flexível)
            </span>
            <div className="chip-row" role="group" aria-label="Selecionar intervalo de almoço">
              {BREAK_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  className={`chip ${lunchMinutes === mins ? "is-active" : ""}`}
                  aria-pressed={lunchMinutes === mins}
                  onClick={() => onChangeLunchMinutes(mins)}
                >
                  {mins} min
                </button>
              ))}
              <label className="custom-break-input">
                <span className="sr-only">Minutos personalizados de almoço</span>
                <input
                  type="number"
                  min={15}
                  max={240}
                  step={5}
                  aria-label="Intervalo personalizado em minutos"
                  value={lunchMinutes}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isNaN(val)) {
                      onChangeLunchMinutes(Math.max(15, Math.min(240, val)));
                    }
                  }}
                />
                <span>min</span>
              </label>
            </div>
            {expectedReturnTime && (
              <p className="flexible-group__hint">
                Retorno previsto ({lunchMinutes} min): <strong>{expectedReturnTime}</strong>
              </p>
            )}
          </div>

          <div className="flexible-group">
            <span className="flexible-group__label">Excedente da jornada</span>
            <div className="chip-row" role="group" aria-label="Regime de horas extras">
              <button
                type="button"
                className={`chip ${overtimeMode === "banco_horas" ? "is-active" : ""}`}
                aria-pressed={overtimeMode === "banco_horas"}
                onClick={() => onChangeOvertimeMode("banco_horas")}
              >
                Banco de horas
              </button>
              <button
                type="button"
                className={`chip ${overtimeMode === "hora_extra" ? "is-active" : ""}`}
                aria-pressed={overtimeMode === "hora_extra"}
                onClick={() => onChangeOvertimeMode("hora_extra")}
              >
                Hora extra
              </button>
            </div>
          </div>

          <div className="late-entry-box">
            <label className="late-entry-toggle">
              <input
                type="checkbox"
                checked={isLateEntry}
                onChange={(e) => onToggleLateEntry(e.target.checked)}
              />
              <ClockAlert size={16} aria-hidden="true" />
              <span>Esqueci de bater no horário (justificar registro)</span>
            </label>

            {isLateEntry && (
              <div className="late-entry-fields">
                <div className="flexible-group">
                  <span className="flexible-group__label">Etapa a registrar agora</span>
                  <div className="chip-row" role="group" aria-label="Selecionar etapa atrasada">
                    {remainingStages.map((stage) => (
                      <button
                        key={stage}
                        type="button"
                        className={`chip ${activeAction === stage ? "is-active" : ""}`}
                        aria-pressed={activeAction === stage}
                        onClick={() => onSelectRecordType(stage)}
                      >
                        {RECORD_TYPE_LABELS[stage]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="late-informed-time">
                    Horário real do registro (para contabilizar as horas)
                  </label>
                  <input
                    id="late-informed-time"
                    type="time"
                    aria-label="Horário real do registro"
                    value={informedTime}
                    onChange={(e) => onChangeInformedTime(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="late-justification">
                    Justificativa (obrigatória para ponto fora do horário)
                  </label>
                  <textarea
                    id="late-justification"
                    rows={3}
                    maxLength={500}
                    required
                    aria-label="Justificativa do ponto fora do horário"
                    placeholder="Ex.: Esqueci de registrar no início do expediente e estou regularizando agora."
                    value={justification}
                    onChange={(e) => onChangeJustification(e.target.value)}
                  />
                  <span className="record-item__meta">
                    {justification.trim().length}/500 caracteres (mínimo 5)
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {actionMeta && activeAction ? (
        <button
          type="button"
          className={`punch-btn punch-btn--${actionMeta.variant}`}
          disabled={!canPunch || !justificationOk || submitting}
          onClick={() => onPunch(activeAction)}
        >
          <ActionIcon size={22} aria-hidden="true" />
          <span>
            {submitting
              ? "Registrando..."
              : isLateEntry
                ? `${actionMeta.label} (Fora do horário)`
                : actionMeta.label}
          </span>
        </button>
      ) : (
        <button type="button" className="punch-btn punch-btn--done" disabled>
          <CheckCircle2 size={22} aria-hidden="true" />
          <span>Jornada de hoje concluída</span>
        </button>
      )}

      {(!canPunch || !justificationOk) && blockReason && activeAction && (
        <p className="clock-card__block-hint">{blockReason}</p>
      )}

      {feedback && (
        <p
          className={`inline-alert inline-alert--${
            feedback.type === "success" ? "success" : "danger"
          }`}
          role={feedback.type === "error" ? "alert" : "status"}
        >
          {feedback.text}
        </p>
      )}
    </section>
  );
}
