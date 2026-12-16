import { ChevronLeft, ChevronRight, RefreshCw, UserCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ClockCard } from "../components/ClockCard";
import { JourneyStepper } from "../components/JourneyStepper";
import { LocationCard, type GeoEvaluation } from "../components/LocationCard";
import { LogoMark } from "../components/LogoMark";
import { SelfieCapture } from "../components/SelfieCapture";
import { TodaySummary } from "../components/TodaySummary";
import { useAuth } from "../contexts/AuthContext";
import {
  ApiError,
  createRecordApi,
  enrollSelfieApi,
  fetchTodayApi,
  updatePreferencesApi,
} from "../lib/api";
import {
  formatAccuracy,
  formatDistance,
  formatIsoDatePtBr,
  formatTimeShortPtBr,
  getTodayIsoSaoPaulo,
  RECORD_TYPE_LABELS,
  shiftIsoDate,
} from "../lib/format";
import {
  findNearestWorkplace,
  getCurrentPositionAsync,
  MAX_GPS_ACCURACY_METERS,
  type GpsReading,
} from "../lib/geo";
import type { JourneySummary, OvertimeMode, RecordType } from "../types";

export function HomePage() {
  const { user, refreshUser } = useAuth();
  const [summary, setSummary] = useState<JourneySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [gps, setGps] = useState<GpsReading | null>(null);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [enrollSelfie, setEnrollSelfie] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollFeedback, setEnrollFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [liveSelfie, setLiveSelfie] = useState<string | null>(null);
  const [lunchMinutes, setLunchMinutes] = useState<number>(
    () => user?.default_lunch_minutes ?? 60,
  );
  const [overtimeMode, setOvertimeMode] = useState<OvertimeMode>(
    () => user?.overtime_mode ?? "banco_horas",
  );
  const [isLateEntry, setIsLateEntry] = useState(false);
  const [selectedRecordType, setSelectedRecordType] = useState<RecordType>("entrada");
  const [informedTime, setInformedTime] = useState(() =>
    formatTimeShortPtBr(new Date().toISOString()),
  );
  const [justification, setJustification] = useState("");

  const [todayIso, setTodayIso] = useState<string>(() => getTodayIsoSaoPaulo());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIsoSaoPaulo());
  const [daySummary, setDaySummary] = useState<JourneySummary | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);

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
      setLunchMinutes(data.planned_break_minutes);
      setOvertimeMode(data.overtime_mode);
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

  // Automatic rollover at midnight (America/Sao_Paulo)
  useEffect(() => {
    const rolloverTimer = window.setInterval(() => {
      const currentDay = getTodayIsoSaoPaulo();
      if (currentDay !== todayIso) {
        setTodayIso(currentDay);
        setSelectedDate((prev) => (prev === todayIso ? currentDay : prev));
        void loadToday();
      }
    }, 30_000);
    return () => window.clearInterval(rolloverTimer);
  }, [todayIso, loadToday]);

  // Load selected historical date when user navigates days
  useEffect(() => {
    if (selectedDate === todayIso) {
      setDaySummary(null);
      setDayLoading(false);
      setDayError(null);
      return;
    }
    let cancelled = false;
    setDayLoading(true);
    setDayError(null);
    void fetchTodayApi(selectedDate)
      .then((data) => {
        if (!cancelled) setDaySummary(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setDaySummary(null);
          setDayError(
            err instanceof ApiError
              ? err.message
              : "Não foi possível carregar os registros desta data.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDayLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDate, todayIso]);

  const summaryStatus = summary?.status;

  useEffect(() => {
    if (summaryStatus !== "trabalhando" && summaryStatus !== "em_pausa") {
      return;
    }
    const timer = window.setInterval(() => {
      setSummary((prev) => {
        if (!prev) return prev;
        if (prev.status === "trabalhando") {
          return { ...prev, worked_seconds: prev.worked_seconds + 1 };
        }
        if (prev.status === "em_pausa") {
          return { ...prev, pause_seconds: prev.pause_seconds + 1 };
        }
        return prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [summaryStatus]);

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
    if (!user?.has_selfie_enrolled) {
      return "Cadastre sua primeira selfie acima para liberar os registros.";
    }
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
        if (!liveSelfie) {
          return "Capture sua selfie de validação acima para registrar o ponto.";
        }
        if (isLateEntry && justification.trim().length < 5) {
          return "Informe uma justificativa (mínimo 5 caracteres) para bater o ponto fora do horário.";
        }
        return null;
    }
  }, [user?.has_selfie_enrolled, evaluation.status, liveSelfie, isLateEntry, justification]);

  const handleSaveEnrollment = async () => {
    if (!enrollSelfie) return;
    setEnrolling(true);
    setEnrollFeedback(null);
    try {
      const res = await enrollSelfieApi(enrollSelfie);
      setEnrollSelfie(null);
      setEnrollFeedback({ type: "success", text: res.message });
      await refreshUser();
    } catch (err) {
      setEnrollFeedback({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Não foi possível cadastrar a selfie.",
      });
    } finally {
      setEnrolling(false);
    }
  };

  const syncPreferences = async (
    nextLunch: number,
    nextMode: "banco_horas" | "hora_extra",
  ) => {
    try {
      await updatePreferencesApi({
        default_lunch_minutes: nextLunch,
        overtime_mode: nextMode,
      });
    } catch {
      // Keep local selection even if preference sync fails
    }
  };

  const handleChangeLunch = (minutes: number) => {
    setLunchMinutes(minutes);
    const mode = overtimeMode === "hora_extra" ? "hora_extra" : "banco_horas";
    void syncPreferences(minutes, mode);
  };

  const handleChangeOvertimeMode = (mode: "banco_horas" | "hora_extra") => {
    setOvertimeMode(mode);
    void syncPreferences(lunchMinutes, mode);
  };

  const handlePunch = async (recordType: RecordType) => {
    if (!gps || !evaluation.nearestWorkplace || !liveSelfie) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const response = await createRecordApi({
        record_type: recordType,
        latitude: gps.latitude,
        longitude: gps.longitude,
        gps_accuracy_meters: gps.accuracy,
        workplace_id: evaluation.nearestWorkplace.id,
        selfie_image_base64: liveSelfie,
        planned_break_minutes: recordType === "pausa" ? lunchMinutes : undefined,
        overtime_mode: overtimeMode,
        is_late_entry: isLateEntry,
        justification: isLateEntry ? justification.trim() : undefined,
        informed_time: isLateEntry && informedTime ? informedTime : undefined,
      });
      setSummary(response.summary);
      setLiveSelfie(null);
      setIsLateEntry(false);
      setJustification("");
      setInformedTime(formatTimeShortPtBr(new Date().toISOString()));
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
  const pauseRecord = summary?.records.find((r) => r.record_type === "pausa");

  return (
    <div className="page-stack">
      <header className="app-header">
        <div className="app-header__brand">
          <LogoMark size={36} />
          <div>
            <h1 className="app-header__title">PontoCerto GPS</h1>
            <p className="app-header__subtitle">Ponto com check-in por GPS e selfie</p>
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

      {!user?.has_selfie_enrolled ? (
        <section
          className="card location-card location-card--warning"
          aria-label="Cadastro inicial de selfie"
        >
          <div className="location-card__top">
            <span className="status-pill status-pill--warning">
              <UserCheck size={16} aria-hidden="true" />
              <span>Cadastro inicial obrigatório</span>
            </span>
          </div>
          <SelfieCapture
            capturedImage={enrollSelfie}
            onCapture={setEnrollSelfie}
            title="Cadastre sua primeira selfie"
            helperText="Esta foto será usada como referência para validar todos os seus registros de ponto."
          />
          {enrollFeedback && (
            <p
              className={`inline-alert inline-alert--${
                enrollFeedback.type === "success" ? "success" : "danger"
              }`}
              role="alert"
            >
              {enrollFeedback.text}
            </p>
          )}
          <button
            type="button"
            className="btn-primary btn-block"
            disabled={!enrollSelfie || enrolling}
            onClick={() => void handleSaveEnrollment()}
          >
            {enrolling ? "Salvando selfie..." : "Salvar selfie de referência"}
          </button>
        </section>
      ) : (
        <section className="card" aria-label="Validação facial para ponto">
          <SelfieCapture
            capturedImage={liveSelfie}
            onCapture={setLiveSelfie}
            title="Validação por selfie"
            helperText="Confirme sua identidade por foto antes de registrar a batida atual."
          />
          {enrollFeedback && enrollFeedback.type === "success" && (
            <p className="inline-alert inline-alert--success" role="status">
              {enrollFeedback.text}
            </p>
          )}
        </section>
      )}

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
              recordedTypes={summary.records.map((r) => r.record_type)}
              canPunch={
                Boolean(user?.has_selfie_enrolled) &&
                evaluation.status === "inside_radius" &&
                Boolean(liveSelfie) &&
                (isLateEntry
                  ? summary.records.length < 4
                  : Boolean(summary.next_action))
              }
              submitting={submitting}
              blockReason={blockReason}
              feedback={feedback}
              lunchMinutes={lunchMinutes}
              onChangeLunchMinutes={handleChangeLunch}
              overtimeMode={overtimeMode}
              onChangeOvertimeMode={handleChangeOvertimeMode}
              isLateEntry={isLateEntry}
              onToggleLateEntry={(enabled) => {
                setIsLateEntry(enabled);
                if (enabled) {
                  if (summary.next_action) {
                    setSelectedRecordType(summary.next_action);
                  }
                  setInformedTime(formatTimeShortPtBr(new Date().toISOString()));
                }
              }}
              selectedRecordType={selectedRecordType}
              onSelectRecordType={setSelectedRecordType}
              informedTime={informedTime}
              onChangeInformedTime={setInformedTime}
              justification={justification}
              onChangeJustification={setJustification}
              pauseStartedAt={
                pauseRecord ? (pauseRecord.effective_at ?? pauseRecord.recorded_at) : null
              }
              onPunch={(type) => void handlePunch(type)}
            />

            <JourneyStepper
              records={summary.records}
              nextAction={summary.next_action}
              lunchMinutes={lunchMinutes}
              dailyWorkloadMinutes={user?.daily_workload_minutes ?? 480}
              isLateEntry={isLateEntry}
              selectedRecordType={selectedRecordType}
              informedTime={informedTime}
              canPunch={
                Boolean(user?.has_selfie_enrolled) &&
                evaluation.status === "inside_radius" &&
                Boolean(liveSelfie) &&
                !isLateEntry
              }
              onSelectStep={(step) => {
                const canPunchNow =
                  Boolean(user?.has_selfie_enrolled) &&
                  evaluation.status === "inside_radius" &&
                  Boolean(liveSelfie) &&
                  !isLateEntry &&
                  step === summary.next_action;
                if (canPunchNow) {
                  void handlePunch(step);
                  return;
                }
                setIsLateEntry(true);
                setSelectedRecordType(step);
                if (!informedTime) {
                  setInformedTime(formatTimeShortPtBr(new Date().toISOString()));
                }
              }}
            />

            <div className="day-nav" role="region" aria-label="Navegação por dia dos registros">
              <button
                type="button"
                className="icon-btn"
                aria-label="Dia anterior"
                onClick={() => setSelectedDate((prev) => shiftIsoDate(prev, -1))}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <input
                type="date"
                className="day-nav__input"
                aria-label="Selecionar data dos registros"
                max={todayIso}
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value > todayIso ? todayIso : e.target.value);
                  }
                }}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label="Próximo dia"
                disabled={selectedDate >= todayIso}
                onClick={() =>
                  setSelectedDate((prev) => {
                    const next = shiftIsoDate(prev, 1);
                    return next > todayIso ? todayIso : next;
                  })
                }
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              {selectedDate !== todayIso && (
                <button
                  type="button"
                  className="chip is-active"
                  onClick={() => setSelectedDate(todayIso)}
                >
                  Hoje
                </button>
              )}
            </div>

            {(() => {
              const isViewingToday = selectedDate === todayIso;
              if (!isViewingToday && dayLoading) {
                return (
                  <div className="card loading-box" role="status">
                    <span className="spinner" aria-hidden="true" />
                    <span>
                      Carregando registros de {formatIsoDatePtBr(selectedDate)}...
                    </span>
                  </div>
                );
              }
              if (!isViewingToday && dayError) {
                return (
                  <p className="inline-alert inline-alert--danger" role="alert">
                    {dayError}
                  </p>
                );
              }
              const activeDaySummary = isViewingToday ? summary : daySummary;
              if (!activeDaySummary) {
                return null;
              }
              const activeMode = isViewingToday ? overtimeMode : activeDaySummary.overtime_mode;
              return (
                <>
                  <TodaySummary
                    workedSeconds={activeDaySummary.worked_seconds}
                    pauseSeconds={activeDaySummary.pause_seconds}
                    overtimeSeconds={activeDaySummary.overtime_seconds}
                    cumulativeBankSeconds={activeDaySummary.cumulative_bank_seconds}
                    overtimeMode={activeMode}
                    recordsCount={activeDaySummary.records_count}
                    isToday={isViewingToday}
                  />

                  <section className="card" aria-label="Registros do dia">
                    <h2 className="section-title">
                      {isViewingToday
                        ? "Registros de hoje"
                        : `Registros de ${formatIsoDatePtBr(selectedDate)}`}
                    </h2>
                    {activeDaySummary.records.length === 0 ? (
                      <p className="empty-text">
                        {isViewingToday
                          ? "Nenhum registro ainda hoje."
                          : `Nenhum registro em ${formatIsoDatePtBr(selectedDate)}.`}
                      </p>
                    ) : (
                      <ul className="record-list">
                        {activeDaySummary.records.map((rec) => (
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
                                {rec.selfie_verified ? "Selfie validada" : "Sem selfie"}
                                {rec.planned_break_minutes
                                  ? ` · Intervalo ${rec.planned_break_minutes} min`
                                  : ""}
                                {rec.informed_at
                                  ? ` · Informado ${formatTimeShortPtBr(rec.informed_at)}`
                                  : ""}
                              </p>
                              {rec.justification && (
                                <p className="justification-text">
                                  Justificativa: {rec.justification}
                                </p>
                              )}
                            </div>
                            <div className="record-item__right">
                              <strong className="record-item__time">
                                {formatTimeShortPtBr(rec.effective_at ?? rec.recorded_at)}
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
              );
            })()}
          </>
        )
      )}
    </div>
  );
}
