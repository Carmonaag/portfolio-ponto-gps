import { AlertTriangle, CheckCircle2, MapPin, Navigation, ShieldCheck, XCircle } from "lucide-react";
import { formatAccuracy, formatDistance } from "../lib/format";
import { MAX_GPS_ACCURACY_METERS, type GpsReading } from "../lib/geo";
import type { Workplace } from "../types";

export interface GeoEvaluation {
  status:
    | "loading"
    | "no_workplace"
    | "gps_error"
    | "poor_accuracy"
    | "outside_radius"
    | "inside_radius";
  nearestWorkplace: Workplace | null;
  distanceMeters: number | null;
  withinRadius: boolean;
}

interface LocationCardProps {
  gps: GpsReading | null;
  gpsLoading: boolean;
  gpsError: string | null;
  evaluation: GeoEvaluation;
  onRefreshGps: () => void;
}

export function LocationCard({
  gps,
  gpsLoading,
  gpsError,
  evaluation,
  onRefreshGps,
}: LocationCardProps) {
  const { status, nearestWorkplace, distanceMeters } = evaluation;

  const badgeConfig = {
    loading: {
      label: "Obtendo localização...",
      tone: "neutral",
      Icon: Navigation,
    },
    no_workplace: {
      label: "Sem local vinculado",
      tone: "warning",
      Icon: AlertTriangle,
    },
    gps_error: {
      label: "GPS indisponível",
      tone: "danger",
      Icon: XCircle,
    },
    poor_accuracy: {
      label: "Precisão insuficiente",
      tone: "warning",
      Icon: AlertTriangle,
    },
    outside_radius: {
      label: "Fora do raio",
      tone: "danger",
      Icon: XCircle,
    },
    inside_radius: {
      label: "Dentro do raio",
      tone: "success",
      Icon: CheckCircle2,
    },
  }[status];

  const StatusIcon = badgeConfig.Icon;

  return (
    <section
      className={`card location-card location-card--${badgeConfig.tone}`}
      aria-label="Status de localização"
    >
      <div className="location-card__top">
        <span className={`status-pill status-pill--${badgeConfig.tone}`}>
          <StatusIcon size={16} aria-hidden="true" />
          <span>{badgeConfig.label}</span>
        </span>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={onRefreshGps}
          disabled={gpsLoading}
          aria-label="Atualizar localização"
        >
          {gpsLoading ? "Atualizando..." : "Atualizar GPS"}
        </button>
      </div>

      {nearestWorkplace ? (
        <div className="location-card__place">
          <MapPin size={18} className="muted-icon" aria-hidden="true" />
          <div>
            <p className="location-card__name">{nearestWorkplace.name}</p>
            <p className="location-card__meta">
              Raio permitido: {formatDistance(nearestWorkplace.radius_meters)}
            </p>
          </div>
        </div>
      ) : (
        <p className="location-card__hint">
          Nenhum local de trabalho vinculado à sua conta. Solicite ao administrador.
        </p>
      )}

      {gps && (
        <div className="location-metrics">
          <div className="location-metric">
            <span className="location-metric__label">Distância atual</span>
            <strong className="location-metric__value">
              {distanceMeters !== null ? formatDistance(distanceMeters) : "—"}
            </strong>
          </div>
          <div className="location-metric">
            <span className="location-metric__label">Precisão do GPS</span>
            <strong className="location-metric__value">
              {formatAccuracy(gps.accuracy)}
            </strong>
          </div>
        </div>
      )}

      {gpsError && (
        <p className="inline-alert inline-alert--danger" role="alert">
          {gpsError}
        </p>
      )}

      {status === "poor_accuracy" && gps && (
        <p className="inline-alert inline-alert--warning" role="alert">
          A precisão atual ({formatAccuracy(gps.accuracy)}) está acima do limite de{" "}
          {formatAccuracy(MAX_GPS_ACCURACY_METERS)}. Aguarde em local aberto e toque em
          &ldquo;Atualizar GPS&rdquo; para tentar novamente.
        </p>
      )}

      {status === "outside_radius" && nearestWorkplace && distanceMeters !== null && (
        <p className="inline-alert inline-alert--danger" role="alert">
          Você está a {formatDistance(distanceMeters)} de {nearestWorkplace.name} (máximo
          permitido: {formatDistance(nearestWorkplace.radius_meters)}). Aproxime-se do
          local de trabalho para registrar o ponto.
        </p>
      )}

      <p className="lgpd-note">
        <ShieldCheck size={14} aria-hidden="true" />
        <span>
          Privacidade (LGPD): sua localização é coletada apenas no momento do registro
          de ponto para validar a cerca eletrônica.
        </span>
      </p>
    </section>
  );
}

