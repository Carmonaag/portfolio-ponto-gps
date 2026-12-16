import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { formatTimeShortPtBr, RECORD_TYPE_LABELS } from "../lib/format";
import type { RecordType, TimeRecord } from "../types";

const STEPS: RecordType[] = ["entrada", "pausa", "volta", "saida"];

interface JourneyStepperProps {
  records: TimeRecord[];
  nextAction: RecordType | null;
  lunchMinutes: number;
  dailyWorkloadMinutes: number;
  isLateEntry?: boolean;
  selectedRecordType?: RecordType;
  informedTime?: string;
  canPunch?: boolean;
  onSelectStep?: (step: RecordType) => void;
}

export function JourneyStepper({
  records,
  nextAction,
  lunchMinutes,
  dailyWorkloadMinutes,
  isLateEntry = false,
  selectedRecordType,
  informedTime,
  canPunch = false,
  onSelectStep,
}: JourneyStepperProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const byType = new Map<RecordType, TimeRecord>();
  for (const rec of records) {
    byType.set(rec.record_type, rec);
  }

  const entradaRec = byType.get("entrada");
  const pausaRec = byType.get("pausa");
  const nowHm = formatTimeShortPtBr(now.toISOString());

  const getStepTimeDisplay = (step: RecordType, rec: TimeRecord | undefined): {
    label: string;
    kind: "recorded" | "live" | "predicted" | "empty";
  } => {
    if (rec) {
      const timeStr = formatTimeShortPtBr(rec.effective_at ?? rec.recorded_at);
      return {
        label: rec.informed_at ? `${timeStr}*` : timeStr,
        kind: "recorded",
      };
    }

    if (isLateEntry && selectedRecordType === step && informedTime) {
      return { label: informedTime, kind: "live" };
    }

    if (nextAction === step) {
      return { label: nowHm, kind: "live" };
    }

    if (step === "pausa" && entradaRec) {
      const est = new Date(
        new Date(entradaRec.effective_at ?? entradaRec.recorded_at).getTime() +
          Math.round((dailyWorkloadMinutes / 2) * 60_000),
      );
      return { label: `~${formatTimeShortPtBr(est.toISOString())}`, kind: "predicted" };
    }

    if (step === "volta" && pausaRec) {
      const est = new Date(
        new Date(pausaRec.effective_at ?? pausaRec.recorded_at).getTime() +
          lunchMinutes * 60_000,
      );
      return { label: `~${formatTimeShortPtBr(est.toISOString())}`, kind: "predicted" };
    }

    if (step === "saida" && entradaRec) {
      const est = new Date(
        new Date(entradaRec.effective_at ?? entradaRec.recorded_at).getTime() +
          (dailyWorkloadMinutes + lunchMinutes) * 60_000,
      );
      return { label: `~${formatTimeShortPtBr(est.toISOString())}`, kind: "predicted" };
    }

    return { label: "—", kind: "empty" };
  };

  return (
    <section className="card stepper-card" aria-label="Etapas da jornada">
      <h2 className="section-title">Jornada de hoje</h2>
      <ol className="stepper">
        {STEPS.map((step, index) => {
          const rec = byType.get(step);
          const isCompleted = Boolean(rec);
          const isCurrent =
            !isCompleted &&
            (isLateEntry ? selectedRecordType === step : nextAction === step);
          const stateClass = isCompleted
            ? "is-done"
            : isCurrent
              ? "is-current"
              : "is-pending";
          const timeInfo = getStepTimeDisplay(step, rec);

          return (
            <li key={step} className={`stepper__item ${stateClass}`}>
              <button
                type="button"
                className="stepper__btn"
                disabled={isCompleted}
                onClick={() => onSelectStep?.(step)}
                title={
                  isCompleted
                    ? `${RECORD_TYPE_LABELS[step]} registrada às ${timeInfo.label}`
                    : isCurrent && canPunch
                      ? `Registrar ${RECORD_TYPE_LABELS[step]} agora (${timeInfo.label})`
                      : `Selecionar ${RECORD_TYPE_LABELS[step]}`
                }
                aria-label={`${RECORD_TYPE_LABELS[step]} — ${timeInfo.label}`}
              >
                <div className="stepper__circle" aria-hidden="true">
                  {isCompleted ? <Check size={14} strokeWidth={2.8} /> : index + 1}
                </div>
                <span className="stepper__label">{RECORD_TYPE_LABELS[step]}</span>
                <span className={`stepper__time stepper__time--${timeInfo.kind}`}>
                  {timeInfo.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
