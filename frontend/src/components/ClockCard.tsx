import { CheckCircle2, Coffee, LogIn, LogOut, Play } from "lucide-react";
import { useEffect, useState } from "react";
import {
  formatClockPtBr,
  formatLongDatePtBr,
  formatTimeShortPtBr,
  JOURNEY_STATUS_LABELS,
} from "../lib/format";
import type { JourneyStatus, OvertimeMode, RecordType } from "../types";

const BREAK_PRESETS = [30, 45, 60, 90, 120];

interface ClockCardProps {
  journeyStatus: JourneyStatus;
  nextAction: RecordType | null;
  canPunch: boolean;
  submitting: boolean;
  blockReason: string | null;
  feedback: { type: "success" | "error"; text: string } | null;
  lunchMinutes: number;
  onChangeLunchMinutes: (minutes: number) => void;
  overtimeMode: OvertimeMode;
  onChangeOvertimeMode: (mode: "banco_horas" | "hora_extra") => void;
  pauseStartedAt?: string | null;
  onPunch: (recordType: RecordType) => void;
}

export function ClockCard({
  journeyStatus,
  nextAction,
  canPunch,
  submitting,
  blockReason,
  feedback,
  lunchMinutes,
  onChangeLunchMinutes,
  overtimeMode,
  onChangeOvertimeMode,
  pauseStartedAt,
  onPunch,
}: ClockCardProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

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

  const actionMeta = nextAction ? getActionMeta(nextAction) : null;
  const ActionIcon = actionMeta ? actionMeta.Icon : CheckCircle2;

  const expectedReturnTime =
    pauseStartedAt && journeyStatus === "em_pausa"
      ? formatTimeShortPtBr(
          new Date(new Date(pauseStartedAt).getTime() + lunchMinutes * 60_000).toISOString(),
        )
      : null;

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

      {nextAction && (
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
        </div>
      )}

      {actionMeta && nextAction ? (
        <button
          type="button"
          className={`punch-btn punch-btn--${actionMeta.variant}`}
          disabled={!canPunch || submitting}
          onClick={() => onPunch(nextAction)}
        >
          <ActionIcon size={22} aria-hidden="true" />
          <span>{submitting ? "Registrando..." : actionMeta.label}</span>
        </button>
      ) : (
        <button type="button" className="punch-btn punch-btn--done" disabled>
          <CheckCircle2 size={22} aria-hidden="true" />
          <span>Jornada de hoje concluída</span>
        </button>
      )}

      {!canPunch && blockReason && nextAction && (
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
