import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import * as geo from "../lib/geo";
import { HomePage } from "../pages/HomePage";
import type { User } from "../types";

let mockUser: User;

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: mockUser,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

const baseSummary = {
  status: "aguardando_entrada" as const,
  next_action: "entrada" as const,
  worked_seconds: 0,
  pause_seconds: 0,
  expected_seconds: 28800,
  overtime_seconds: 0,
  bank_delta_seconds: 0,
  cumulative_overtime_seconds: 0,
  cumulative_bank_seconds: 0,
  overtime_mode: "banco_horas" as const,
  planned_break_minutes: 60,
  records_count: 0,
  server_time: "2026-12-16T09:00:00-03:00",
  records: [],
};

describe("HomePage selfie, geofence, flexible lunch, and journey", () => {
  beforeEach(() => {
    mockUser = {
      id: 2,
      name: "Ana Silva",
      email: "ana.silva@pontocerto.demo",
      role: "employee",
      has_selfie_enrolled: true,
      daily_workload_minutes: 480,
      overtime_mode: "banco_horas",
      default_lunch_minutes: 60,
      workplaces: [
        {
          id: 1,
          name: "Escritório Central",
          latitude: -23.5613,
          longitude: -46.6565,
          radius_meters: 100,
        },
      ],
    };
  });

  it("shows first-time selfie enrollment card when user has not enrolled", async () => {
    mockUser.has_selfie_enrolled = false;
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5613,
      longitude: -46.6565,
      accuracy: 10,
      timestamp: Date.now(),
    });
    const enrollSpy = vi.spyOn(api, "enrollSelfieApi").mockResolvedValue({
      message: "Selfie de referência cadastrada com sucesso.",
      enrolled_at: "2026-12-16T09:00:00-03:00",
      user: { ...mockUser, has_selfie_enrolled: true },
    });

    const user = userEvent.setup();
    render(<HomePage />);

    expect(
      await screen.findByText("Cadastre sua primeira selfie"),
    ).toBeInTheDocument();

    const file = new File(["mock-jpeg"], "selfie.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText("Selecionar arquivo de selfie"), file);

    const saveBtn = await screen.findByRole("button", {
      name: /Salvar selfie de referência/i,
    });
    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);

    await waitFor(() => {
      expect(enrollSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("shows Fora do raio and blocks punch when outside radius", async () => {
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5713,
      longitude: -46.6565,
      accuracy: 15,
      timestamp: Date.now(),
    });

    render(<HomePage />);

    expect(await screen.findByText("Fora do raio")).toBeInTheDocument();
    const punchButton = screen.getByRole("button", { name: /Entrar \/ Entrada/i });
    expect(punchButton).toBeDisabled();
    expect(
      screen.getByText(/Registro bloqueado fora do raio permitido/i),
    ).toBeInTheDocument();
  });

  it("blocks punch and asks for new reading when GPS accuracy > 100 m", async () => {
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5613,
      longitude: -46.6565,
      accuracy: 245,
      timestamp: Date.now(),
    });

    render(<HomePage />);

    expect(await screen.findByText("Precisão insuficiente")).toBeInTheDocument();
    expect(screen.getByText("±245 m")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Entrar \/ Entrada/i }),
    ).toBeDisabled();
  });

  it("requires live selfie, allows flexible break & overtime mode, and advances to Pausa", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
    vi.spyOn(api, "updatePreferencesApi").mockResolvedValue(mockUser);
    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5613,
      longitude: -46.6565,
      accuracy: 12,
      timestamp: Date.now(),
    });
    const createSpy = vi.spyOn(api, "createRecordApi").mockResolvedValue({
      message: "Entrada registrada com sucesso em Escritório Central.",
      record: {
        id: 10,
        user_id: 2,
        workplace_id: 1,
        workplace_name: "Escritório Central",
        record_type: "entrada",
        recorded_at: "2026-12-16T09:00:00-03:00",
        work_date: "2026-12-16",
        latitude: -23.5613,
        longitude: -46.6565,
        distance_meters: 0,
        gps_accuracy_meters: 12,
        within_radius: true,
        selfie_verified: true,
        selfie_similarity: 0.99,
        overtime_mode: "hora_extra",
      },
      summary: {
        ...baseSummary,
        status: "trabalhando",
        next_action: "pausa",
        overtime_mode: "hora_extra",
        planned_break_minutes: 90,
        records_count: 1,
        records: [
          {
            id: 10,
            user_id: 2,
            workplace_id: 1,
            workplace_name: "Escritório Central",
            record_type: "entrada",
            recorded_at: "2026-12-16T09:00:00-03:00",
            work_date: "2026-12-16",
            latitude: -23.5613,
            longitude: -46.6565,
            distance_meters: 0,
            gps_accuracy_meters: 12,
            within_radius: true,
            selfie_verified: true,
            selfie_similarity: 0.99,
            overtime_mode: "hora_extra",
          },
        ],
      },
    });

    render(<HomePage />);

    expect(await screen.findByText("Dentro do raio")).toBeInTheDocument();
    // Blocked until selfie is captured
    const punchButton = screen.getByRole("button", { name: /Entrar \/ Entrada/i });
    expect(punchButton).toBeDisabled();

    // Select flexible 90 min lunch & Hora extra mode
    await user.click(screen.getByRole("button", { name: "90 min" }));
    await user.click(screen.getByRole("button", { name: "Hora extra" }));

    // Upload live selfie
    const file = new File(["live-selfie"], "live.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText("Selecionar arquivo de selfie"), file);

    await waitFor(() => {
      expect(punchButton).toBeEnabled();
    });

    await user.click(punchButton);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          record_type: "entrada",
          overtime_mode: "hora_extra",
          workplace_id: 1,
        }),
      );
    });

    expect(
      await screen.findByRole("button", { name: /Iniciar Almoço \(90 min\)/i }),
    ).toBeInTheDocument();
  });

  it("allows late/forgotten punch only with text justification and submits it", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
    vi.spyOn(api, "updatePreferencesApi").mockResolvedValue(mockUser);
    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5613,
      longitude: -46.6565,
      accuracy: 12,
      timestamp: Date.now(),
    });
    const createSpy = vi.spyOn(api, "createRecordApi").mockResolvedValue({
      message: "Pausa registrada com sucesso em Escritório Central.",
      record: {
        id: 11,
        user_id: 2,
        workplace_id: 1,
        workplace_name: "Escritório Central",
        record_type: "pausa",
        recorded_at: "2026-12-16T12:15:00-03:00",
        informed_at: "2026-12-16T12:10:00-03:00",
        effective_at: "2026-12-16T12:10:00-03:00",
        work_date: "2026-12-16",
        latitude: -23.5613,
        longitude: -46.6565,
        distance_meters: 0,
        gps_accuracy_meters: 12,
        within_radius: true,
        selfie_verified: true,
        is_late_entry: true,
        approval_status: "pendente",
        justification: "Esqueci de bater no início do almoço.",
      },
      summary: {
        ...baseSummary,
        status: "em_pausa",
        next_action: "volta",
        records_count: 1,
        records: [
          {
            id: 11,
            user_id: 2,
            workplace_id: 1,
            workplace_name: "Escritório Central",
            record_type: "pausa",
            recorded_at: "2026-12-16T12:15:00-03:00",
            informed_at: "2026-12-16T12:10:00-03:00",
            effective_at: "2026-12-16T12:10:00-03:00",
            work_date: "2026-12-16",
            latitude: -23.5613,
            longitude: -46.6565,
            distance_meters: 0,
            gps_accuracy_meters: 12,
            within_radius: true,
            selfie_verified: true,
            is_late_entry: true,
            approval_status: "pendente",
            justification: "Esqueci de bater no início do almoço.",
          },
        ],
      },
    });

    render(<HomePage />);
    expect(await screen.findByText("Dentro do raio")).toBeInTheDocument();

    const file = new File(["live-selfie"], "live.jpg", { type: "image/jpeg" });
    await user.upload(screen.getByLabelText("Selecionar arquivo de selfie"), file);

    // Clicking step "Pausa" directly in the JourneyStepper activates late entry for Pausa
    await user.click(screen.getByRole("button", { name: /^Pausa —/i }));

    const lateBtn = screen.getByRole("button", { name: /Fora do horário/i });
    expect(lateBtn).toBeDisabled();

    // Set informed time and fill justification
    const timeInput = screen.getByLabelText("Horário real do registro");
    await user.clear(timeInput);
    await user.type(timeInput, "12:10");

    await user.type(
      screen.getByLabelText("Justificativa do ponto fora do horário"),
      "Esqueci de bater no início do almoço.",
    );

    await waitFor(() => {
      expect(lateBtn).toBeEnabled();
    });

    await user.click(lateBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          record_type: "pausa",
          is_late_entry: true,
          informed_time: "12:10",
          justification: "Esqueci de bater no início do almoço.",
        }),
      );
    });

    expect(await screen.findByText(/Fora do horário · Pendente/i)).toBeInTheDocument();
    expect(screen.getByText("12:10*")).toBeInTheDocument();
    expect(
      screen.getByText(/Justificativa: Esqueci de bater no início do almoço\./i),
    ).toBeInTheDocument();
  });

  it("navigates to previous day and updates summary and records list for that day", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(api, "fetchTodayApi")
      .mockResolvedValueOnce(baseSummary)
      .mockResolvedValueOnce({
        ...baseSummary,
        status: "concluido",
        next_action: null,
        worked_seconds: 8 * 3600,
        pause_seconds: 3600,
        records_count: 4,
        records: [
          {
            id: 99,
            user_id: 2,
            workplace_id: 1,
            workplace_name: "Escritório Central",
            record_type: "entrada",
            recorded_at: "2026-12-15T09:00:00-03:00",
            effective_at: "2026-12-15T09:00:00-03:00",
            work_date: "2026-12-15",
            latitude: -23.5613,
            longitude: -46.6565,
            distance_meters: 10,
            gps_accuracy_meters: 10,
            within_radius: true,
            selfie_verified: true,
          },
        ],
      });

    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5613,
      longitude: -46.6565,
      accuracy: 10,
      timestamp: Date.now(),
    });

    render(<HomePage />);
    expect(await screen.findByText("Nenhum registro ainda hoje.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dia anterior" }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText("Trabalhado no dia")).toBeInTheDocument();
    expect(screen.getByText("8h 00min")).toBeInTheDocument();
    expect(screen.getByText("4 / 4")).toBeInTheDocument();
    expect(screen.getByText("09:00")).toBeInTheDocument();
  });
});
