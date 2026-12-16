import { Check } from "lucide-react";
import { formatTimeShortPtBr, RECORD_TYPE_LABELS } from "../lib/format";
import type { RecordType, TimeRecord } from "../types";

const STEPS: RecordType[] = ["entrada", "pausa", "volta", "saida"];

interface JourneyStepperProps {
  records: TimeRecord[];
  nextAction: RecordType | null;
}

export function JourneyStepper({ records, nextAction }: JourneyStepperProps) {
  const byType = new Map<RecordType, TimeRecord>();
  for (const rec of records) {
    byType.set(rec.record_type, rec);
  }

  return (
    <section className="card stepper-card" aria-label="Etapas da jornada">
      <h2 className="section-title">Jornada de hoje</h2>
      <ol className="stepper">
        {STEPS.map((step, index) => {
          const rec = byType.get(step);
          const isCompleted = Boolean(rec);
          const isCurrent = !isCompleted && nextAction === step;
          const stateClass = isCompleted
            ? "is-done"
            : isCurrent
              ? "is-current"
              : "is-pending";

          return (
            <li key={step} className={`stepper__item ${stateClass}`}>
              <div className="stepper__circle" aria-hidden="true">
                {isCompleted ? <Check size={14} strokeWidth={2.8} /> : index + 1}
              </div>
              <span className="stepper__label">{RECORD_TYPE_LABELS[step]}</span>
              <span className="stepper__time">
                {rec ? formatTimeShortPtBr(rec.recorded_at) : isCurrent ? "Agora" : "—"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

