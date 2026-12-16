import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";
import * as api from "../lib/api";
import * as geo from "../lib/geo";

const mockUser = {
  id: 2,
  name: "Ana Silva",
  email: "ana.silva@pontocerto.demo",
  role: "employee" as const,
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
  records_count: 0,
  server_time: "2026-12-16T09:00:00-03:00",
  records: [],
};

describe("HomePage geofence and journey", () => {
  it("shows Fora do raio and blocks punch when outside radius", async () => {
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
    vi.spyOn(geo, "getCurrentPositionAsync").mockResolvedValue({
      latitude: -23.5713, // ~1.11 km away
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

  it("registers entrada when inside radius and advances journey to Pausa", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "fetchTodayApi").mockResolvedValue(baseSummary);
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
      },
      summary: {
        status: "trabalhando",
        next_action: "pausa",
        worked_seconds: 0,
        pause_seconds: 0,
        records_count: 1,
        server_time: "2026-12-16T09:00:00-03:00",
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
          },
        ],
      },
    });

    render(<HomePage />);

    expect(await screen.findByText("Dentro do raio")).toBeInTheDocument();
    const punchButton = screen.getByRole("button", { name: /Entrar \/ Entrada/i });
    expect(punchButton).toBeEnabled();

    await user.click(punchButton);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        record_type: "entrada",
        latitude: -23.5613,
        longitude: -46.6565,
        gps_accuracy_meters: 12,
        workplace_id: 1,
      });
    });

    expect(
      await screen.findByRole("button", { name: /Iniciar Pausa/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Trabalhando")).toBeInTheDocument();
  });
});
