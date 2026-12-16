import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "../contexts/ThemeContext";
import { SettingsPage } from "../pages/SettingsPage";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: 1,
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
    },
    logout: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));

function ThemeProbe() {
  const { preference, resolvedTheme } = useTheme();
  return (
    <span data-testid="theme-probe">
      {preference}:{resolvedTheme}
    </span>
  );
}

describe("Theme switching and persistence", () => {
  it("applies light, dark, and system themes immediately and persists preference", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeProbe />
        <SettingsPage />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Escuro" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("pontocerto_theme")).toBe("dark");
    expect(screen.getByTestId("theme-probe")).toHaveTextContent("dark:dark");

    await user.click(screen.getByRole("button", { name: "Claro" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("pontocerto_theme")).toBe("light");
    expect(screen.getByTestId("theme-probe")).toHaveTextContent("light:light");

    await user.click(screen.getByRole("button", { name: "Sistema" }));
    expect(localStorage.getItem("pontocerto_theme")).toBe("system");
  });
});
