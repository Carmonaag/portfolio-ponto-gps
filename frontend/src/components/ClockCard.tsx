import { Coffee, LogIn, LogOut, Play, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  formatClockPtBr,
  formatLongDatePtBr,
  JOURNEY_STATUS_LABELS,
} from "../lib/format";
import type { JourneyStatus, RecordType } from "../types";

interface ClockCardProps {
  journeyStatus: JourneyStatus;
  nextAction: RecordType | null;
  canPunch: boolean;
  submitting: boolean;
  blockReason: string | null;
  feedback: { type: "success" | "error"; text: string } | null;
  onPunch: (recordType: RecordType) => void;
}

const ACTION_CONFIG: Record<
  RecordType,
  { label: string; variant: string; Icon: typeof LogIn }
> = {
  entrada: { label: "Entrar / Entrada", variant: "entrada", Icon: LogIn },
  pausa: { label: "Iniciar Pausa", variant: "pausa", Icon: Coffee },
  volta: { label: "Voltar da Pausa", variant: "volta", Icon: Play },
  saida: { label: "Registrar Saída", variant: "saida", Icon: LogOut },
};

export function ClockCard({
  journeyStatus,
  nextAction,
  canPunch,
  submitting,
  blockReason,
  feedback,
  onPunch,
}: ClockCardProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const actionMeta = nextAction ? ACTION_CONFIG[nextAction] : null;
  const ActionIcon = actionMeta ? actionMeta.Icon : CheckCircle2;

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
