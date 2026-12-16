import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ClockCard } from "../components/ClockCard";
import { JourneyStepper } from "../components/JourneyStepper";
import { LocationCard, type GeoEvaluation } from "../components/LocationCard";
import { LogoMark } from "../components/LogoMark";
import { TodaySummary } from "../components/TodaySummary";
import { useAuth } from "../contexts/AuthContext";
import { ApiError, createRecordApi, fetchTodayApi } from "../lib/api";
import {
  formatAccuracy,
  formatDistance,
  formatTimeShortPtBr,
  RECORD_TYPE_LABELS,
} from "../lib/format";
import {
  findNearestWorkplace,
  getCurrentPositionAsync,
  MAX_GPS_ACCURACY_METERS,
  type GpsReading,
} from "../lib/geo";
import type { JourneySummary, RecordType } from "../types";

export function HomePage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<JourneySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [gps, setGps] = useState<GpsReading | null>(null);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadToday = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const data = await fetchTodayApi();
      setSummary(data);
    } catch (err) {
      setSummaryError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível carregar os registros de hoje.",
      );
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const refreshGps = useCallback(async () => {
    setGpsLoading(true);
    setGpsError(null);
    try {
      const reading = await getCurrentPositionAsync();
      setGps(reading);
    } catch (err) {
      setGps(null);
      setGpsError(err instanceof Error ? err.message : "Erro ao obter localização.");
    } finally {
      setGpsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadToday();
    void refreshGps();
  }, [loadToday, refreshGps]);

  const evaluation: GeoEvaluation = useMemo(() => {
    const workplaces = user?.workplaces ?? [];
    if (workplaces.length === 0) {
      return {
        status: "no_workplace",
        nearestWorkplace: null,
        distanceMeters: null,
        withinRadius: false,
      };
    }

    if (gpsLoading && !gps) {
      return {
        status: "loading",
        nearestWorkplace: workplaces[0],
        distanceMeters: null,
        withinRadius: false,
      };
    }

    if (gpsError || !gps) {
      return {
        status: "gps_error",
        nearestWorkplace: workplaces[0],
        distanceMeters: null,
        withinRadius: false,
      };
    }

    const nearest = findNearestWorkplace(gps.latitude, gps.longitude, workplaces);
    if (!nearest) {
      return {
        status: "no_workplace",
        nearestWorkplace: null,
        distanceMeters: null,
        withinRadius: false,
      };
    }

    if (gps.accuracy > MAX_GPS_ACCURACY_METERS) {
      return {
        status: "poor_accuracy",
        nearestWorkplace: nearest.workplace,
        distanceMeters: nearest.distanceMeters,
        withinRadius: false,
      };
    }

    const within = nearest.distanceMeters <= nearest.workplace.radius_meters;
    return {
      status: within ? "inside_radius" : "outside_radius",
      nearestWorkplace: nearest.workplace,
      distanceMeters: nearest.distanceMeters,
      withinRadius: within,
    };
  }, [user?.workplaces, gpsLoading, gps, gpsError]);

  const blockReason = useMemo(() => {
    switch (evaluation.status) {
      case "loading":
        return "Aguardando leitura do GPS...";
      case "no_workplace":
        return "Nenhum local de trabalho vinculado à sua conta.";
      case "gps_error":
        return "Habilite a localização e atualize o GPS para registrar.";
      case "poor_accuracy":
        return `Precisão do GPS deve ser de até ±${MAX_GPS_ACCURACY_METERS} m.`;
      case "outside_radius":
        return "Registro bloqueado fora do raio permitido.";
      case "inside_radius":
        return null;
    }
  }, [evaluation.status]);

  const handlePunch = async (recordType: RecordType) => {
    if (!gps || !evaluation.nearestWorkplace) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await createRecordApi({
        record_type: recordType,
        latitude: gps.latitude,
        longitude: gps.longitude,
        gps_accuracy_meters: gps.accuracy,
        workplace_id: evaluation.nearestWorkplace.id,
      });
      setSummary(response.summary);
      setFeedback({ type: "success", text: response.message });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Não foi possível registrar o ponto. Tente novamente.";
      setFeedback({ type: "error", text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const firstName = user?.name.split(" ")[0] ?? "";

  return (
    <div className="page-stack">
      <header className="app-header">
        <div className="app-header__brand">
          <LogoMark size={36} />
          <div>
            <h1 className="app-header__title">PontoCerto GPS</h1>
            <p className="app-header__subtitle">Ponto com check-in por GPS</p>
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void refreshGps()}
          disabled={gpsLoading}
          aria-label="Atualizar localização"
          title="Atualizar localização"
        >
          <RefreshCw size={18} className={gpsLoading ? "spin" : ""} aria-hidden="true" />
        </button>
      </header>

      <p className="greeting">Olá, {firstName}</p>

      <LocationCard
        gps={gps}
        gpsLoading={gpsLoading}
        gpsError={gpsError}
        evaluation={evaluation}
        onRefreshGps={() => void refreshGps()}
      />

      {summaryError && (
        <p className="inline-alert inline-alert--danger" role="alert">
          {summaryError}
        </p>
      )}

      {summaryLoading && !summary ? (
        <div className="card loading-box">
          <span className="spinner" aria-hidden="true" />
          <span>Carregando jornada de hoje...</span>
        </div>
      ) : (
        summary && (
          <>
            <ClockCard
              journeyStatus={summary.status}
              nextAction={summary.next_action}
              canPunch={evaluation.status === "inside_radius" && Boolean(summary.next_action)}
              submitting={submitting}
              blockReason={blockReason}
              feedback={feedback}
              onPunch={(type) => void handlePunch(type)}
            />

            <JourneyStepper records={summary.records} nextAction={summary.next_action} />

            <TodaySummary
              workedSeconds={summary.worked_seconds}
              pauseSeconds={summary.pause_seconds}
              recordsCount={summary.records_count}
            />

            <section className="card" aria-label="Registros de hoje">
              <h2 className="section-title">Registros de hoje</h2>
              {summary.records.length === 0 ? (
                <p className="empty-text">Nenhum registro ainda hoje.</p>
              ) : (
                <ul className="record-list">
                  {summary.records.map((rec) => (
                    <li key={rec.id} className="record-item">
                      <div>
                        <span className={`type-badge type-badge--${rec.record_type}`}>
                          {RECORD_TYPE_LABELS[rec.record_type]}
                        </span>
                        <p className="record-item__place">{rec.workplace_name}</p>
                      </div>
                      <div className="record-item__right">
                        <strong className="record-item__time">
                          {formatTimeShortPtBr(rec.recorded_at)}
                        </strong>
                        <span className="record-item__meta">
                          {formatDistance(rec.distance_meters)} ·{" "}
                          {formatAccuracy(rec.gps_accuracy_meters)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
}
