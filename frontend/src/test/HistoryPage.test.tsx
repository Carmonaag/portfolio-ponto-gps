import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as api from "../lib/api";
import { HistoryPage } from "../pages/HistoryPage";

describe("HistoryPage filters, empty state, and CSV export", () => {
  it("loads default 30d/todos filter, combines filters, shows empty state, and exports CSV", async () => {
    const user = userEvent.setup();
    const historySpy = vi
      .spyOn(api, "fetchHistoryApi")
      .mockResolvedValueOnce([
        {
          id: 1,
          user_id: 2,
          workplace_id: 1,
          workplace_name: "Escritório Central",
          record_type: "entrada",
          recorded_at: "2026-12-16T09:00:00-03:00",
          work_date: "2026-12-16",
          latitude: -23.5613,
          longitude: -46.6565,
          distance_meters: 24,
          gps_accuracy_meters: 10,
          within_radius: true,
          selfie_verified: true,
        },
      ])
      .mockResolvedValue([]);

    const exportSpy = vi.spyOn(api, "downloadHistoryCsv").mockResolvedValue();

    render(<HistoryPage />);

    expect(historySpy).toHaveBeenCalledWith(30, "todos");
    expect(await screen.findByText("Escritório Central")).toBeInTheDocument();
    expect(screen.getByText("24 m")).toBeInTheDocument();

    // Switch to 7 dias
    await user.click(screen.getByRole("button", { name: "7 dias" }));
    await waitFor(() => {
      expect(historySpy).toHaveBeenCalledWith(7, "todos");
    });
    expect(sessionStorage.getItem("pontocerto_history_days")).toBe("7");

    // Switch type to Saída -> empty state renders
    await user.click(screen.getByRole("button", { name: "Saída" }));
    await waitFor(() => {
      expect(historySpy).toHaveBeenCalledWith(7, "saida");
    });
    expect(sessionStorage.getItem("pontocerto_history_type")).toBe("saida");
    expect(
      await screen.findByText("Nenhum registro encontrado no período"),
    ).toBeInTheDocument();

    // Export CSV uses active combined filters
    await user.click(screen.getByRole("button", { name: /Exportar CSV/i }));
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith(7, "saida");
    });
  });
});
