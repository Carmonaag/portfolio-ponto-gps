import { LogOut, MapPin, Monitor, Moon, Sun } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { formatDistance, getInitials } from "../lib/format";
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
  const { user, logout } = useAuth();
  const { preference, setPreference } = useTheme();

  if (!user) return null;

  const roleLabel = user.role === "admin" ? "Administrador" : "Funcionário";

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
