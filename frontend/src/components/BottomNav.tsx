import { History, Home, Settings, Shield } from "lucide-react";
import type { TabId } from "../types";

interface BottomNavProps {
  activeTab: TabId;
  isAdmin: boolean;
  onSelectTab: (tab: TabId) => void;
}

export function BottomNav({ activeTab, isAdmin, onSelectTab }: BottomNavProps) {
  const tabs: Array<{ id: TabId; label: string; Icon: typeof Home }> = [
    { id: "inicio", label: "Início", Icon: Home },
    { id: "historico", label: "Histórico", Icon: History },
    { id: "ajustes", label: "Ajustes", Icon: Settings },
  ];

  if (isAdmin) {
    tabs.push({ id: "admin", label: "Admin", Icon: Shield });
  }

  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      <div className="bottom-nav__inner">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              className={`bottom-nav__item ${active ? "is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => onSelectTab(id)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

