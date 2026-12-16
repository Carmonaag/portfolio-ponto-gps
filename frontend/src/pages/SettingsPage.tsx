import { CheckCircle2, LogOut, MapPin, Monitor, Moon, Sun, UserCheck } from "lucide-react";
import { useState } from "react";
import { SelfieCapture } from "../components/SelfieCapture";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { ApiError, enrollSelfieApi } from "../lib/api";
import {
  formatDistance,
  formatDuration,
  getInitials,
  OVERTIME_MODE_LABELS,
} from "../lib/format";
import type { ThemePreference } from "../types";

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: "light", label: "Claro", Icon: Sun },
  { value: "dark", label: "Escuro", Icon: Moon },
  { value: "system", label: "Sistema", Icon: Monitor },
];

export function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const { preference, setPreference } = useTheme();
  const [newSelfie, setNewSelfie] = useState<string | null>(null);
  const [savingSelfie, setSavingSelfie] = useState(false);
  const [selfieFeedback, setSelfieFeedback] = useState<string | null>(null);

  if (!user) return null;

  const roleLabel = user.role === "admin" ? "Administrador" : "Funcionário";

  const handleUpdateSelfie = async () => {
    if (!newSelfie) return;
    setSavingSelfie(true);
    setSelfieFeedback(null);
    try {
      const res = await enrollSelfieApi(newSelfie);
      setNewSelfie(null);
      setSelfieFeedback(res.message);
      await refreshUser();
    } catch (err) {
      setSelfieFeedback(
        err instanceof ApiError ? err.message : "Não foi possível atualizar a selfie.",
      );
    } finally {
      setSavingSelfie(false);
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <h1 className="page-title">Ajustes</h1>
      </header>

      <section className="card profile-card" aria-label="Perfil do usuário">
        <div className="avatar-circle" aria-hidden="true">
          {getInitials(user.name)}
        </div>
        <div className="profile-card__info">
          <strong className="profile-card__name">{user.name}</strong>
          <p className="profile-card__email">{user.email}</p>
          <span className="role-pill">{roleLabel}</span>
        </div>
      </section>

      <section className="card" aria-label="Jornada e selfie de referência">
        <div className="location-card__top">
          <h2 className="section-title" style={{ margin: 0 }}>
            Identidade e jornada
          </h2>
          <span
            className={`status-pill ${
              user.has_selfie_enrolled ? "status-pill--success" : "status-pill--warning"
            }`}
          >
            {user.has_selfie_enrolled ? (
              <CheckCircle2 size={14} aria-hidden="true" />
            ) : (
              <UserCheck size={14} aria-hidden="true" />
            )}
            <span>{user.has_selfie_enrolled ? "Selfie cadastrada" : "Selfie pendente"}</span>
          </span>
        </div>
        <div className="location-metrics" style={{ marginTop: "0.75rem" }}>
          <div className="location-metric">
            <span className="location-metric__label">Carga diária</span>
            <strong className="location-metric__value">
              {formatDuration(user.daily_workload_minutes * 60)}
            </strong>
          </div>
          <div className="location-metric">
            <span className="location-metric__label">Regime / Almoço</span>
            <strong className="location-metric__value">
              {OVERTIME_MODE_LABELS[user.overtime_mode]} · {user.default_lunch_minutes} min
            </strong>
          </div>
        </div>

        <div style={{ marginTop: "0.85rem" }}>
          {user.has_selfie_enrolled ? (
            <p className="location-card__hint">
              Sua selfie de referência está ativa. Por segurança, somente um
              administrador pode redefini-la caso precise cadastrar uma nova foto.
            </p>
          ) : (
            <>
              <SelfieCapture
                capturedImage={newSelfie}
                onCapture={setNewSelfie}
                title="Cadastrar primeira selfie"
                helperText="Use uma foto bem iluminada do rosto."
              />
              {newSelfie && (
                <button
                  type="button"
                  className="btn-primary btn-sm btn-block"
                  style={{ marginTop: "0.6rem" }}
                  disabled={savingSelfie}
                  onClick={() => void handleUpdateSelfie()}
                >
                  {savingSelfie ? "Salvando..." : "Salvar selfie de referência"}
                </button>
              )}
            </>
          )}
          {selfieFeedback && (
            <p className="inline-alert inline-alert--success" style={{ marginTop: "0.6rem" }}>
              {selfieFeedback}
            </p>
          )}
        </div>
      </section>

      <section className="card" aria-label="Aparência">
        <h2 className="section-title">Aparência</h2>
        <div className="theme-segmented" role="group" aria-label="Tema da interface">
          {THEME_OPTIONS.map(({ value, label, Icon }) => {
            const active = preference === value;
            return (
              <button
                key={value}
                type="button"
                className={`theme-option ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setPreference(value)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card" aria-label="Locais de trabalho vinculados">
        <h2 className="section-title">Locais de trabalho</h2>
        {user.workplaces.length === 0 ? (
          <p className="empty-text">Nenhum local de trabalho vinculado.</p>
        ) : (
          <ul className="workplace-list">
            {user.workplaces.map((wp) => (
              <li key={wp.id} className="workplace-item">
                <MapPin size={18} className="muted-icon" aria-hidden="true" />
                <div>
                  <p className="workplace-item__title">
                    {wp.name} — Raio de {formatDistance(wp.radius_meters)}
                  </p>
                  <p className="workplace-item__coords">
                    {wp.latitude.toFixed(4)}, {wp.longitude.toFixed(4)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button
        type="button"
        className="btn-danger btn-block"
        onClick={() => void logout()}
      >
        <LogOut size={18} aria-hidden="true" />
        <span>Sair da conta</span>
      </button>

      <footer className="app-footer">PontoCerto GPS · Versão 1.0.0</footer>
    </div>
  );
}
