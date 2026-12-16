import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../contexts/AuthContext";
import {
  ApiError,
  createAdminUserApi,
  createAdminWorkplaceApi,
  deleteAdminWorkplaceApi,
  fetchAdminRecordsApi,
  fetchAdminUsersApi,
  fetchAdminWorkplacesApi,
  linkUserWorkplaceApi,
  unlinkUserWorkplaceApi,
} from "../lib/api";
import {
  formatDistance,
  formatRecordDateTimePtBr,
  RECORD_TYPE_LABELS,
} from "../lib/format";
import type { AdminRecord, User, UserRole, Workplace } from "../types";

export function AdminPage() {
  const { refreshUser } = useAuth();
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [records, setRecords] = useState<AdminRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Workplace form
  const [wpName, setWpName] = useState("");
  const [wpLat, setWpLat] = useState("-23.5613");
  const [wpLon, setWpLon] = useState("-46.6565");
  const [wpRadius, setWpRadius] = useState("100");

  // User form
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPassword, setUPassword] = useState("");
  const [uRole, setURole] = useState<UserRole>("employee");
  const [uWorkplaces, setUWorkplaces] = useState<number[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [wps, usrs, recs] = await Promise.all([
        fetchAdminWorkplacesApi(),
        fetchAdminUsersApi(),
        fetchAdminRecordsApi(20),
      ]);
      setWorkplaces(wps);
      setUsers(usrs);
      setRecords(recs);
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao carregar painel admin.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateWorkplace = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      const created = await createAdminWorkplaceApi({
        name: wpName,
        latitude: Number(wpLat),
        longitude: Number(wpLon),
        radius_meters: Number(wpRadius),
      });
      setWorkplaces((prev) => [...prev, created]);
      setWpName("");
      setMessage({ type: "success", text: `Local "${created.name}" criado.` });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao cadastrar local.",
      });
    }
  };

  const handleDeleteWorkplace = async (id: number) => {
    setMessage(null);
    try {
      await deleteAdminWorkplaceApi(id);
      setWorkplaces((prev) => prev.filter((wp) => wp.id !== id));
      await loadAll();
      await refreshUser();
      setMessage({ type: "success", text: "Local removido." });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao remover local.",
      });
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      const created = await createAdminUserApi({
        name: uName,
        email: uEmail,
        password: uPassword,
        role: uRole,
        workplace_ids: uWorkplaces,
      });
      setUsers((prev) => [...prev, created]);
      setUName("");
      setUEmail("");
      setUPassword("");
      setUWorkplaces([]);
      setMessage({ type: "success", text: `Usuário "${created.name}" cadastrado.` });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao cadastrar usuário.",
      });
    }
  };

  const toggleUserLink = async (user: User, workplaceId: number) => {
    setMessage(null);
    const isLinked = user.workplaces.some((wp) => wp.id === workplaceId);
    try {
      const updated = isLinked
        ? await unlinkUserWorkplaceApi(user.id, workplaceId)
        : await linkUserWorkplaceApi(user.id, workplaceId);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      await refreshUser();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar vínculo.",
      });
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <h1 className="page-title">Administração</h1>
      </header>

      {message && (
        <p
          className={`inline-alert inline-alert--${
            message.type === "success" ? "success" : "danger"
          }`}
          role={message.type === "error" ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}

      {loading ? (
        <div className="card loading-box">
          <span className="spinner" aria-hidden="true" />
          <span>Carregando dados administrativos...</span>
        </div>
      ) : (
        <>
          <section className="card" aria-label="Locais de trabalho">
            <h2 className="section-title">Locais de trabalho</h2>
            <form className="stack-form" onSubmit={handleCreateWorkplace}>
              <div className="field">
                <label htmlFor="wp-name">Nome do local</label>
                <input
                  id="wp-name"
                  required
                  placeholder="Ex.: Filial Paulista"
                  value={wpName}
                  onChange={(e) => setWpName(e.target.value)}
                />
              </div>
              <div className="form-row-3">
                <div className="field">
                  <label htmlFor="wp-lat">Latitude</label>
                  <input
                    id="wp-lat"
                    type="number"
                    step="any"
                    required
                    value={wpLat}
                    onChange={(e) => setWpLat(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="wp-lon">Longitude</label>
                  <input
                    id="wp-lon"
                    type="number"
                    step="any"
                    required
                    value={wpLon}
                    onChange={(e) => setWpLon(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="wp-radius">Raio (m)</label>
                  <input
                    id="wp-radius"
                    type="number"
                    min="10"
                    step="1"
                    required
                    value={wpRadius}
                    onChange={(e) => setWpRadius(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" className="btn-primary btn-sm">
                <Plus size={16} aria-hidden="true" />
                <span>Cadastrar local</span>
              </button>
            </form>

            <ul className="admin-list">
              {workplaces.map((wp) => (
                <li key={wp.id} className="admin-list__item">
                  <div>
                    <strong>{wp.name}</strong>
                    <p className="record-item__meta">
                      Raio {formatDistance(wp.radius_meters)} · {wp.latitude.toFixed(4)},{" "}
                      {wp.longitude.toFixed(4)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    aria-label={`Excluir ${wp.name}`}
                    onClick={() => void handleDeleteWorkplace(wp.id)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="card" aria-label="Usuários e vínculos">
            <h2 className="section-title">Cadastrar usuário</h2>
            <form className="stack-form" onSubmit={handleCreateUser}>
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="u-name">Nome</label>
                  <input
                    id="u-name"
                    required
                    value={uName}
                    onChange={(e) => setUName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-role">Perfil</label>
                  <select
                    id="u-role"
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                  >
                    <option value="employee">Funcionário</option>
                    <option value="admin">Administrador</option>
                  </select>
                </div>
              </div>

              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="u-email">E-mail</label>
                  <input
                    id="u-email"
                    type="email"
                    required
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-password">Senha inicial</label>
                  <input
                    id="u-password"
                    type="password"
                    minLength={6}
                    required
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                  />
                </div>
              </div>

              {workplaces.length > 0 && (
                <div className="field">
                  <span>Locais vinculados</span>
                  <div className="chip-row">
                    {workplaces.map((wp) => {
                      const selected = uWorkplaces.includes(wp.id);
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          className={`chip ${selected ? "is-active" : ""}`}
                          aria-pressed={selected}
                          onClick={() =>
                            setUWorkplaces((prev) =>
                              selected
                                ? prev.filter((id) => id !== wp.id)
                                : [...prev, wp.id],
                            )
                          }
                        >
                          {wp.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button type="submit" className="btn-primary btn-sm">
                <Plus size={16} aria-hidden="true" />
                <span>Cadastrar usuário</span>
              </button>
            </form>

            <h3 className="subsection-title">Vínculos por usuário</h3>
            <ul className="admin-list">
              {users.map((u) => (
                <li key={u.id} className="admin-user-card">
                  <div className="admin-user-card__head">
                    <strong>{u.name}</strong>
                    <span className="role-pill">
                      {u.role === "admin" ? "Admin" : "Funcionário"}
                    </span>
                  </div>
                  <p className="record-item__meta">{u.email}</p>
                  <div className="chip-row">
                    {workplaces.map((wp) => {
                      const linked = u.workplaces.some((w) => w.id === wp.id);
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          className={`chip ${linked ? "is-active" : ""}`}
                          aria-pressed={linked}
                          onClick={() => void toggleUserLink(u, wp.id)}
                        >
                          {linked ? `✓ ${wp.name}` : `+ ${wp.name}`}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="card" aria-label="Registros recentes da equipe">
            <h2 className="section-title">Registros recentes da equipe</h2>
            {records.length === 0 ? (
              <p className="empty-text">Nenhum registro recente.</p>
            ) : (
              <ul className="record-list">
                {records.map((rec) => (
                  <li key={rec.id} className="record-item">
                    <div>
                      <span className={`type-badge type-badge--${rec.record_type}`}>
                        {RECORD_TYPE_LABELS[rec.record_type]}
                      </span>
                      <p className="record-item__place">
                        {rec.user_name} · {rec.workplace_name}
                      </p>
                      <p className="record-item__meta">
                        {formatRecordDateTimePtBr(rec.recorded_at)}
                      </p>
                    </div>
                    <div className="record-item__right">
                      <strong className="record-item__distance">
                        {formatDistance(rec.distance_meters)}
                      </strong>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
