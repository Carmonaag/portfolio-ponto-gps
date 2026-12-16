import { FileSpreadsheet, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../contexts/AuthContext";
import {
  ApiError,
  createAdminUserApi,
  createAdminWorkplaceApi,
  deleteAdminUserApi,
  deleteAdminWorkplaceApi,
  downloadAdminSpreadsheetXlsx,
  fetchAdminRecordsApi,
  fetchAdminTimesheetApi,
  fetchAdminUsersApi,
  fetchAdminWorkplacesApi,
  linkUserWorkplaceApi,
  resetAdminUserSelfieApi,
  reviewAdminRecordApi,
  unlinkUserWorkplaceApi,
  updateAdminUserScheduleApi,
  updateAdminUserStatusApi,
} from "../lib/api";
import {
  formatDistance,
  formatDuration,
  formatRecordDateTimePtBr,
  formatSignedDuration,
  OVERTIME_MODE_LABELS,
  RECORD_TYPE_LABELS,
} from "../lib/format";
import type {
  AdminRecord,
  AdminTimesheetResponse,
  OvertimeMode,
  User,
  UserRole,
  Workplace,
} from "../types";

export function AdminPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [records, setRecords] = useState<AdminRecord[]>([]);
  const [timesheet, setTimesheet] = useState<AdminTimesheetResponse | null>(null);
  const [tsDays, setTsDays] = useState<7 | 30 | 90>(30);
  const [exportingXlsx, setExportingXlsx] = useState(false);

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
  const [uWorkload, setUWorkload] = useState("480");
  const [uLunch, setULunch] = useState("60");
  const [uOvertime, setUOvertime] = useState<OvertimeMode>("banco_horas");
  const [uWorkplaces, setUWorkplaces] = useState<number[]>([]);

  const loadAll = useCallback(async (days: 7 | 30 | 90) => {
    setLoading(true);
    try {
      const [wps, usrs, recs, ts] = await Promise.all([
        fetchAdminWorkplacesApi(),
        fetchAdminUsersApi(),
        fetchAdminRecordsApi(20),
        fetchAdminTimesheetApi(days),
      ]);
      setWorkplaces(wps);
      setUsers(usrs);
      setRecords(recs);
      setTimesheet(ts);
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
    void loadAll(tsDays);
  }, [loadAll, tsDays]);

  const handleDownloadXlsx = async () => {
    setExportingXlsx(true);
    setMessage(null);
    try {
      await downloadAdminSpreadsheetXlsx(tsDays);
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao exportar planilha.",
      });
    } finally {
      setExportingXlsx(false);
    }
  };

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

  const handleDeleteWorkplace = async (workplace: Workplace) => {
    if (
      !window.confirm(
        `Remover o local "${workplace.name}"? Os registros de ponto vinculados a ele também serão excluídos.`,
      )
    ) {
      return;
    }
    setMessage(null);
    try {
      await deleteAdminWorkplaceApi(workplace.id);
      setWorkplaces((prev) => prev.filter((wp) => wp.id !== workplace.id));
      await loadAll(tsDays);
      await refreshUser();
      setMessage({ type: "success", text: `Local "${workplace.name}" removido.` });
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
        daily_workload_minutes: Number(uWorkload),
        default_lunch_minutes: Number(uLunch),
        overtime_mode: uOvertime,
      });
      setUsers((prev) => [...prev, created]);
      setUName("");
      setUEmail("");
      setUPassword("");
      setUWorkplaces([]);
      setMessage({ type: "success", text: `Usuário "${created.name}" cadastrado.` });
      await loadAll(tsDays);
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao cadastrar usuário.",
      });
    }
  };

  const handleUpdateSchedule = async (
    user: User,
    overrides?: Partial<Pick<User, "daily_workload_minutes" | "default_lunch_minutes" | "overtime_mode">>,
  ) => {
    setMessage(null);
    const payload = {
      daily_workload_minutes: Math.max(
        60,
        Math.min(720, overrides?.daily_workload_minutes ?? user.daily_workload_minutes),
      ),
      default_lunch_minutes: Math.max(
        15,
        Math.min(240, overrides?.default_lunch_minutes ?? user.default_lunch_minutes),
      ),
      overtime_mode: overrides?.overtime_mode ?? user.overtime_mode,
    };
    try {
      const updated = await updateAdminUserScheduleApi(user.id, payload);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      await refreshUser();
      await loadAll(tsDays);
      setMessage({ type: "success", text: `Jornada de "${updated.name}" atualizada.` });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao atualizar jornada.",
      });
    }
  };

  const handleLocalScheduleField = (
    userId: number,
    field: "daily_workload_minutes" | "default_lunch_minutes",
    value: number,
  ) => {
    if (Number.isNaN(value)) return;
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, [field]: value } : u)),
    );
  };

  const handleResetSelfie = async (user: User) => {
    setMessage(null);
    try {
      const updated = await resetAdminUserSelfieApi(user.id);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      await refreshUser();
      setMessage({
        type: "success",
        text: `Selfie de "${user.name}" redefinida. Novo cadastro será solicitado no próximo acesso.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao redefinir selfie.",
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

  const handleReviewRecord = async (
    recordId: number,
    approvalStatus: "aprovado" | "rejeitado",
  ) => {
    setMessage(null);
    try {
      const updated = await reviewAdminRecordApi(recordId, approvalStatus);
      setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      await loadAll(tsDays);
      setMessage({
        type: "success",
        text: `Registro marcado como ${approvalStatus}.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao revisar registro.",
      });
    }
  };

  const handleToggleUserStatus = async (targetUser: User) => {
    setMessage(null);
    const nextActive = targetUser.is_active === false;
    try {
      const updated = await updateAdminUserStatusApi(targetUser.id, nextActive);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setMessage({
        type: "success",
        text: nextActive
          ? `Acesso de "${updated.name}" reativado.`
          : `Acesso de "${updated.name}" desativado.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao alterar acesso.",
      });
    }
  };

  const handleDeleteUser = async (targetUser: User) => {
    if (
      !window.confirm(
        `Remover o usuário "${targetUser.name}" (${targetUser.email})? Todos os seus registros de ponto serão excluídos.`,
      )
    ) {
      return;
    }
    setMessage(null);
    try {
      await deleteAdminUserApi(targetUser.id);
      setUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
      await loadAll(tsDays);
      setMessage({
        type: "success",
        text: `Usuário "${targetUser.name}" removido da aplicação.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof ApiError ? err.message : "Erro ao remover usuário.",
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
          <section className="card" aria-label="Planilha e banco de horas">
            <div className="page-header" style={{ marginBottom: "0.75rem" }}>
              <h2 className="section-title" style={{ margin: 0 }}>
                Planilha, Horas Extras e Banco
              </h2>
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={exportingXlsx}
                onClick={() => void handleDownloadXlsx()}
              >
                <FileSpreadsheet size={16} aria-hidden="true" />
                <span>{exportingXlsx ? "Gerando..." : "Baixar Planilha (.xlsx)"}</span>
              </button>
            </div>

            <div className="chip-row" style={{ marginBottom: "0.85rem" }}>
              {([7, 30, 90] as const).map((daysOpt) => (
                <button
                  key={daysOpt}
                  type="button"
                  className={`chip ${tsDays === daysOpt ? "is-active" : ""}`}
                  aria-pressed={tsDays === daysOpt}
                  onClick={() => setTsDays(daysOpt)}
                >
                  {daysOpt} dias
                </button>
              ))}
            </div>

            {timesheet && timesheet.users.length > 0 ? (
              <div className="table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Funcionário</th>
                      <th>Regime</th>
                      <th>Dias</th>
                      <th>Trabalhado</th>
                      <th>H. Extras</th>
                      <th>Banco</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timesheet.users.map((row) => (
                      <tr key={row.user_id}>
                        <td>{row.user_name}</td>
                        <td>{OVERTIME_MODE_LABELS[row.overtime_mode]}</td>
                        <td>{row.days_worked}</td>
                        <td>{formatDuration(row.total_worked_seconds)}</td>
                        <td>{formatDuration(row.total_overtime_seconds)}</td>
                        <td>{formatSignedDuration(row.bank_balance_seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty-text">Nenhum registro contabilizado no período.</p>
            )}
          </section>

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
                    onClick={() => void handleDeleteWorkplace(wp)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="card" aria-label="Usuários e vínculos">
            <h2 className="section-title">Adicionar funcionário à aplicação</h2>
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

              <div className="form-row-3">
                <div className="field">
                  <label htmlFor="u-workload">Carga diária (min)</label>
                  <input
                    id="u-workload"
                    type="number"
                    min="60"
                    max="720"
                    value={uWorkload}
                    onChange={(e) => setUWorkload(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-lunch">Almoço padrão (min)</label>
                  <input
                    id="u-lunch"
                    type="number"
                    min="15"
                    max="240"
                    value={uLunch}
                    onChange={(e) => setULunch(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="u-overtime">Regime</label>
                  <select
                    id="u-overtime"
                    value={uOvertime}
                    onChange={(e) => setUOvertime(e.target.value as OvertimeMode)}
                  >
                    <option value="banco_horas">Banco de horas</option>
                    <option value="hora_extra">Hora extra</option>
                    <option value="nenhum">Sem compensação</option>
                  </select>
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
                <span>Adicionar funcionário / usuário</span>
              </button>
            </form>

            <h3 className="subsection-title">Acesso, vínculos, jornada e selfie</h3>
            <ul className="admin-list">
              {users.map((u) => {
                const isActive = u.is_active !== false;
                const isSelf = currentUser?.id === u.id;
                return (
                <li key={u.id} className="admin-user-card">
                  <div className="admin-user-card__head">
                    <div>
                      <strong>{u.name}</strong>{" "}
                      <span
                        className={`status-pill ${
                          isActive ? "status-pill--success" : "status-pill--danger"
                        }`}
                      >
                        {isActive ? "Ativo" : "Inativo"}
                      </span>
                    </div>
                    <span className="role-pill">
                      {u.role === "admin" ? "Admin" : "Funcionário"}
                    </span>
                  </div>
                  <p className="record-item__meta">
                    {u.email} · {formatDuration(u.daily_workload_minutes * 60)}/dia ·{" "}
                    {u.has_selfie_enrolled ? "Selfie cadastrada" : "Sem selfie"}
                  </p>

                  <div className="form-row-3" style={{ marginTop: "0.25rem" }}>
                    <div className="field">
                      <label htmlFor={`wl-${u.id}`}>Carga (min/dia)</label>
                      <input
                        id={`wl-${u.id}`}
                        type="number"
                        min={60}
                        max={720}
                        value={u.daily_workload_minutes}
                        onChange={(e) =>
                          handleLocalScheduleField(
                            u.id,
                            "daily_workload_minutes",
                            Number(e.target.value),
                          )
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`ln-${u.id}`}>Almoço (min)</label>
                      <input
                        id={`ln-${u.id}`}
                        type="number"
                        min={15}
                        max={240}
                        value={u.default_lunch_minutes}
                        onChange={(e) =>
                          handleLocalScheduleField(
                            u.id,
                            "default_lunch_minutes",
                            Number(e.target.value),
                          )
                        }
                      />
                    </div>
                    <div className="field" style={{ justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => void handleUpdateSchedule(u)}
                      >
                        Salvar jornada
                      </button>
                    </div>
                  </div>

                  <div className="chip-row">
                    {(["banco_horas", "hora_extra", "nenhum"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className={`chip ${u.overtime_mode === mode ? "is-active" : ""}`}
                        onClick={() => void handleUpdateSchedule(u, { overtime_mode: mode })}
                      >
                        {OVERTIME_MODE_LABELS[mode]}
                      </button>
                    ))}
                    {u.has_selfie_enrolled && (
                      <button
                        type="button"
                        className="chip"
                        onClick={() => void handleResetSelfie(u)}
                      >
                        <RotateCcw size={12} aria-hidden="true" /> Resetar selfie
                      </button>
                    )}
                  </div>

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

                  {!isSelf && (
                    <div className="chip-row">
                      <button
                        type="button"
                        className="chip"
                        onClick={() => void handleToggleUserStatus(u)}
                      >
                        {isActive ? "Desativar acesso" : "Ativar acesso"}
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() => void handleDeleteUser(u)}
                      >
                        Remover usuário
                      </button>
                    </div>
                  )}
                </li>
                );
              })}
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
                      <p className="record-item__place">
                        {rec.user_name} · {rec.workplace_name}
                      </p>
                      <p className="record-item__meta">
                        {formatRecordDateTimePtBr(rec.effective_at ?? rec.recorded_at)} ·{" "}
                        {rec.selfie_verified ? "Selfie OK" : "Sem selfie"}
                        {rec.informed_at ? " · Horário informado" : ""}
                      </p>
                      {rec.justification && (
                        <p className="justification-text">
                          Justificativa: {rec.justification}
                        </p>
                      )}
                      {rec.is_late_entry && (
                        <div className="chip-row" style={{ marginTop: "0.45rem" }}>
                          <button
                            type="button"
                            className={`chip ${rec.approval_status === "aprovado" ? "is-active" : ""}`}
                            onClick={() => void handleReviewRecord(rec.id, "aprovado")}
                          >
                            Aprovar
                          </button>
                          <button
                            type="button"
                            className={`chip ${rec.approval_status === "rejeitado" ? "is-active" : ""}`}
                            onClick={() => void handleReviewRecord(rec.id, "rejeitado")}
                          >
                            Rejeitar
                          </button>
                        </div>
                      )}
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
