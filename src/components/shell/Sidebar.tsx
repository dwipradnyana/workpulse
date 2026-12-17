import {
  BookOpen,
  Calendar,

  FileText,
  History,
  Monitor,
  Moon,
  PanelLeft,
  Settings,
  Sparkles,
  Sun,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { getAiProviderLabel, isAiProviderReady } from "../../lib/aiStatus";
import { cn } from "../../lib/cn";
import { isTauriRuntime } from "../../lib/tauri";
import type { AppSettings, CockpitTab, ThemeMode } from "../../lib/types";
import { Button, DropdownMenu, IconButton, Tooltip } from "../ui";
import { SidebarItem } from "./SidebarItem";

export const NAV_ITEMS: { id: Exclude<CockpitTab, "settings">; label: string; icon: LucideIcon }[] = [
  { id: "today", label: "Today", icon: Calendar },
  { id: "ai", label: "AI Standup & Brag", icon: Sparkles },
  { id: "meetings", label: "Meeting Notes", icon: FileText },
  { id: "history", label: "History & Search", icon: History },
  { id: "obsidian", label: "Obsidian Sync", icon: BookOpen },
];

const THEME_ICONS: Record<ThemeMode, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

export function Sidebar({
  collapsed,
  onToggle,
  activeTab,
  onSelectTab,
  settings,
  themeMode,
  onThemeChange,
  onEndWorkday,
}: {
  collapsed: boolean;
  onToggle: () => void;
  activeTab: CockpitTab;
  onSelectTab: (tab: CockpitTab) => void;
  settings: AppSettings | null;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onEndWorkday: () => void;
}) {
  const aiReady = isAiProviderReady(settings);
  const aiLabel = getAiProviderLabel(settings);
  const storageLabel = isTauriRuntime() ? "SQLite Local Active" : "Browser Preview";
  const ThemeIcon = THEME_ICONS[themeMode];

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-200 ease-out",
        collapsed ? "w-14 px-2" : "w-[260px] px-3",
      )}
    >
      {/* Brand + toggle */}
      <div className={cn("flex h-14 items-center gap-2", collapsed ? "justify-center" : "justify-between pl-1")}>
        {!collapsed && (
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-accent text-accent-fg">
              <Zap className="h-4 w-4" />
            </div>
            <span className="truncate font-serif text-[17px] font-medium text-fg">WorkPulse</span>
          </div>
        )}
        <Tooltip content={collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"} side="right">
          <IconButton icon={PanelLeft} label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={onToggle} size="sm" />
        </Tooltip>
      </div>

      <nav className="mt-2 flex flex-col gap-0.5" aria-label="Main">
        {NAV_ITEMS.map(({ id, label, icon }) => (
          <SidebarItem
            key={id}
            icon={icon}
            label={label}
            active={activeTab === id}
            collapsed={collapsed}
            onClick={() => onSelectTab(id)}
          />
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-1 pb-3">
        {collapsed ? (
          <Tooltip content="End Workday Ritual" side="right">
            <IconButton icon={Moon} label="End Workday Ritual" onClick={onEndWorkday} className="mx-auto" />
          </Tooltip>
        ) : (
          <Button icon={Moon} onClick={onEndWorkday} className="mb-1 w-full [&>svg]:text-accent">
            End Workday Ritual
          </Button>
        )}

        <Tooltip content={`${aiLabel} · ${storageLabel}`} side="right" disabled={!collapsed}>
          <div
            className={cn("flex h-9 items-center gap-2.5 rounded-control text-[13px]", collapsed ? "justify-center" : "px-2.5")}
            aria-label={collapsed ? `${aiLabel} · ${storageLabel}` : undefined}
          >
            <span className={cn("h-2 w-2 shrink-0 rounded-full", aiReady ? "bg-success" : "bg-fg-subtle")} />
            {!collapsed && (
              <div className="min-w-0 leading-4">
                <div className="truncate text-fg-secondary">{aiLabel}</div>
                <div className="truncate text-[11px] text-fg-subtle">{storageLabel}</div>
              </div>
            )}
          </div>
        </Tooltip>

        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <div className="min-w-0 flex-1 self-stretch">
            <SidebarItem
              icon={Settings}
              label="Settings"
              active={activeTab === "settings"}
              collapsed={collapsed}
              onClick={() => onSelectTab("settings")}
            />
          </div>
          <DropdownMenu
            side={collapsed ? "right" : "top"}
            align="end"
            trigger={
              <IconButton
                icon={ThemeIcon}
                label={`Theme: ${themeMode}`}
                size={collapsed ? "md" : "sm"}
                className={collapsed ? "w-full" : undefined}
              />
            }
            items={(["light", "dark", "system"] as ThemeMode[]).map((mode) => ({
              label: mode === "system" ? "System" : mode === "light" ? "Light" : "Dark",
              icon: THEME_ICONS[mode],
              checked: themeMode === mode,
              onSelect: () => onThemeChange(mode),
            }))}
          />
        </div>
      </div>
    </aside>
  );
}

