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
  Sunset,
  type LucideIcon,
} from "lucide-react";
import { getAiProviderLabel, isAiProviderReady } from "../../lib/aiStatus";
import { cn } from "../../lib/cn";
import { isTauriRuntime } from "../../lib/tauri";
import type { AppSettings, CockpitTab, ThemeMode } from "../../lib/types";
import { Button, DropdownMenu, IconButton, Tooltip } from "../ui";
import { AppMark } from "./AppMark";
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
  const storageLabel = isTauriRuntime() ? "Saved on this PC" : "Browser preview";
  const ThemeIcon = THEME_ICONS[themeMode];

  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const toggle = (
    <Tooltip content={`${toggleLabel} (Ctrl+B)`} side="right">
      <IconButton icon={PanelLeft} label={toggleLabel} onClick={onToggle} size="sm" />
    </Tooltip>
  );

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r border-border bg-sidebar transition-[width] duration-200 ease-out",
        collapsed ? "w-14 px-2" : "w-[260px] px-3",
      )}
    >
      {/* Brand + toggle; collapsed, the logo keeps its place and the toggle moves below it. */}
      <div className={cn("flex h-14 shrink-0 items-center gap-2", collapsed ? "justify-center" : "justify-between pl-1")}>
        <div className="flex min-w-0 items-center gap-2.5">
          <AppMark className="h-7 w-7" />
          {!collapsed && <span className="truncate font-serif text-[17px] font-medium text-fg">WorkPulse</span>}
        </div>
        {!collapsed && toggle}
      </div>
      {collapsed && <div className="flex justify-center">{toggle}</div>}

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
          <Tooltip content="End my day" side="right">
            <IconButton icon={Sunset} label="End my day" onClick={onEndWorkday} tone="accent" className="mx-auto" />
          </Tooltip>
        ) : (
          <Button icon={Sunset} onClick={onEndWorkday} className="mb-1 w-full [&>svg]:text-accent">
            End my day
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

