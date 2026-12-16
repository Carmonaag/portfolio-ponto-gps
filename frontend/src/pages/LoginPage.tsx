import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { LogoMark } from "../components/LogoMark";
import { useAuth } from "../contexts/AuthContext";
import { ApiError } from "../lib/api";

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Não foi possível conectar ao servidor. Tente novamente.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  };

  return (
    <main className="app-shell app-shell--auth">
      <div className="auth-container">
        <header className="auth-brand">
          <LogoMark size={48} />
          <div>
            <h1 className="auth-brand__title">PontoCerto GPS</h1>
            <p className="auth-brand__subtitle">
              Controle de ponto eletrônico com check-in por geolocalização
            </p>
          </div>
        </header>

        <section className="card auth-card" aria-label="Entrar na conta">
          <h2 className="section-title">Acesse sua conta</h2>
          <form className="stack-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="login-email">E-mail</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                placeholder="voce@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Senha</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                placeholder="Sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <p className="inline-alert inline-alert--danger" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="btn-primary btn-block" disabled={submitting}>
              {submitting ? "Entrando..." : "Entrar"}
            </button>
          </form>

          <p className="lgpd-note">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              Projeto demonstrativo de portfólio. A localização só é consultada no
              momento do registro de ponto.
            </span>
          </p>
        </section>

        <section className="card demo-card" aria-label="Contas de demonstração">
          <p className="demo-card__title">Acesso rápido para demonstração</p>
          <div className="demo-card__actions">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => fillDemo("ana.silva@pontocerto.demo", "Ponto@123")}
            >
              Usar Funcionário (Ana)
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => fillDemo("admin@pontocerto.demo", "Admin@123")}
            >
              Usar Admin (Mariana)
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

