import { useState } from "react";
import { BottomNav } from "./components/BottomNav";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { AdminPage } from "./pages/AdminPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { SettingsPage } from "./pages/SettingsPage";
import type { TabId } from "./types";

function AppContent() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>("inicio");

  if (loading) {
    return (
      <main className="app-shell app-shell--auth">
        <div className="loading-box">
          <span className="spinner" aria-hidden="true" />
          <span>Carregando PontoCerto GPS...</span>
        </div>
      </main>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const isAdmin = user.role === "admin";
  const effectiveTab: TabId = activeTab === "admin" && !isAdmin ? "inicio" : activeTab;

  return (
    <div className={`app-shell ${effectiveTab === "admin" ? "app-shell--wide" : ""}`}>
      <main className="app-main">
        {effectiveTab === "inicio" && <HomePage />}
        {effectiveTab === "historico" && <HistoryPage />}
        {effectiveTab === "ajustes" && <SettingsPage />}
        {effectiveTab === "admin" && isAdmin && <AdminPage />}
      </main>
      <BottomNav activeTab={effectiveTab} isAdmin={isAdmin} onSelectTab={setActiveTab} />
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;

