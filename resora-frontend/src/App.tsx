import { useCallback, useEffect, useState } from "react";
import {
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  Gauge,
  Globe,
  HardDrive,
  Layers,
  LayoutGrid,
  Menu,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from "lucide-react";
import { ErrorBanner } from "./components/shared/StatusStates";
import { BenchmarkStudioPage } from "./pages/BenchmarkStudioPage";
import { CacheEnginePage } from "./pages/CacheEnginePage";
import { CapacityPlannerPage } from "./pages/CapacityPlannerPage";
import { DistributedLabPage } from "./pages/DistributedLabPage";
import { LoadBalancerPage } from "./pages/LoadBalancerPage";
import { OverviewPage } from "./pages/OverviewPage";
import { RedisLabPage } from "./pages/RedisLabPage";
import { ResourceAllocatorPage } from "./pages/ResourceAllocatorPage";
import { TraceAnalyzerPage } from "./pages/TraceAnalyzerPage";
import { ApiError, fetchHealth, historyCsvDownloadUrl } from "./services/api";
import type { HealthResponse, NavSectionId } from "./types/resora";

interface NavGroup {
  group: string;
  items: { id: NavSectionId; label: string; icon: typeof LayoutGrid }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: "Workspace",
    items: [{ id: "overview", label: "Overview", icon: LayoutGrid }],
  },
  {
    group: "Compute & Traffic",
    items: [
      { id: "allocator", label: "Resource Allocator", icon: HardDrive },
      { id: "load-balancer", label: "Load Balancer", icon: Network },
      { id: "distributed", label: "Distributed Lab", icon: Globe },
    ],
  },
  {
    group: "Caching & Analysis",
    items: [
      { id: "cache", label: "Cache Engine", icon: Cpu },
      { id: "trace", label: "Trace Analyzer", icon: FileSpreadsheet },
      { id: "benchmarks", label: "Benchmark Studio", icon: Gauge },
    ],
  },
  {
    group: "Infrastructure",
    items: [
      { id: "redis", label: "Redis Lab", icon: Database },
      { id: "capacity", label: "Capacity Planner", icon: Layers },
    ],
  },
];

function ResoraEmblem() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="2" y="3" width="9" height="8" rx="1.5" fill="var(--cx-primary)" />
      <rect x="13" y="3" width="9" height="5" rx="1.5" fill="var(--cx-secondary)" />
      <rect x="13" y="10" width="9" height="11" rx="1.5" stroke="var(--cx-primary)" strokeWidth="2" />
      <rect x="2" y="13" width="9" height="8" rx="1.5" stroke="var(--cx-border-strong)" strokeWidth="2" />
    </svg>
  );
}

function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return window.localStorage.getItem("resora-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [activeNav, setActiveNav] = useState<NavSectionId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [injectedCacheTrace, setInjectedCacheTrace] = useState<{
    keys: string[];
    target: "compare" | "optimizer";
    nonce: number;
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      window.localStorage.setItem("resora-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const checkHealth = useCallback(async () => {
    setHealthError(null);
    try {
      const res = await fetchHealth();
      setHealth(res);
      if (!res.ok) {
        setHealthError(
          !res.jarPresent
            ? "resora-engine.jar not found on backend."
            : !res.javaFound
              ? "Java runtime not found on backend."
              : "Java 17+ required on backend."
        );
      }
    } catch (err) {
      setHealthError(
        err instanceof ApiError ? err.message : "Unable to reach RESORA backend."
      );
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((res) => {
        setHealth(res);
        if (!res.ok) {
          setHealthError(
            !res.jarPresent
              ? "resora-engine.jar not found on backend."
              : !res.javaFound
                ? "Java runtime not found on backend."
                : "Java 17+ required on backend."
          );
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setHealthError(
          err instanceof ApiError ? err.message : "Unable to reach RESORA backend."
        );
      });
    return () => controller.abort();
  }, []);

  function navigate(id: NavSectionId) {
    setActiveNav(id);
    setMobileMenuOpen(false);
  }

  function renderSidebarInner(isMobile = false) {
    const isCollapsed = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col justify-between">
        <div>
          <div
            className={`flex h-12 items-center border-b border-line px-3 ${
              isCollapsed ? "justify-center" : "justify-between"
            }`}
          >
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="flex cursor-pointer items-center gap-2 text-left"
              title="RESORA Overview"
            >
              <ResoraEmblem />
              {!isCollapsed && (
                <span className="font-mono text-sm font-semibold tracking-tight text-ink">
                  RESORA
                </span>
              )}
            </button>

            {!isMobile && !isCollapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                title="Collapse sidebar"
                className="cursor-pointer rounded p-1 text-ink-3 hover:bg-subtle hover:text-ink"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <nav aria-label="Primary navigation" className="space-y-4 px-2 py-3">
            {NAV_GROUPS.map((grp) => (
              <div key={grp.group} className="space-y-0.5">
                {!isCollapsed && (
                  <div className="px-2 pb-1 text-[11px] font-medium text-ink-3">
                    {grp.group}
                  </div>
                )}
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      title={isCollapsed ? item.label : undefined}
                      className={`flex w-full cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-xs transition ${
                        isCollapsed ? "justify-center" : ""
                      } ${
                        active
                          ? "border border-line bg-card font-medium text-ink"
                          : "border border-transparent text-ink-2 hover:bg-card/60 hover:text-ink"
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? "text-brand-text" : "text-ink-3"
                        }`}
                      />
                      {!isCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="space-y-1 border-t border-line p-2">
          {!isMobile && isCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              className="flex w-full cursor-pointer items-center justify-center rounded p-1.5 text-ink-2 hover:bg-card hover:text-ink"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
          )}

          <a
            href={historyCsvDownloadUrl()}
            download="resora-run-log.csv"
            title="Export run log CSV"
            className={`flex w-full items-center gap-2 rounded border border-transparent px-2 py-1.5 text-xs text-ink-2 hover:border-line hover:bg-card hover:text-ink ${
              isCollapsed ? "justify-center" : ""
            }`}
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            {!isCollapsed && <span>Export Run CSV</span>}
          </a>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            title="Toggle theme"
            className={`flex w-full cursor-pointer items-center gap-2 rounded border border-transparent px-2 py-1.5 text-xs text-ink-2 hover:border-line hover:bg-card hover:text-ink ${
              isCollapsed ? "justify-center" : ""
            }`}
          >
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <Sun className="h-3.5 w-3.5 shrink-0" />
            )}
            {!isCollapsed && <span>{theme === "light" ? "Dark Mode" : "Light Mode"}</span>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Compact Collapsible Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-line bg-sidebar lg:block ${
          collapsed ? "w-13" : "w-52"
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">{renderSidebarInner(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-56 border-r border-line bg-sidebar">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close sidebar"
              className="absolute top-3 right-2.5 cursor-pointer rounded p-1 text-ink-2 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center justify-between border-b border-line bg-sidebar px-4 lg:hidden">
          <div className="flex items-center gap-2">
            <ResoraEmblem />
            <span className="font-mono text-sm font-semibold text-ink">RESORA</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              className="cursor-pointer rounded border border-line bg-card p-1.5 text-ink-2"
            >
              {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="cursor-pointer rounded border border-line bg-card p-1.5 text-ink"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 space-y-5 px-4 py-5 sm:px-6">
          {healthError && (
            <ErrorBanner message={healthError} onRetry={() => void checkHealth()} />
          )}

          {activeNav === "overview" && (
            <OverviewPage health={health} onNavigate={navigate} />
          )}
          {activeNav === "allocator" && <ResourceAllocatorPage />}
          {activeNav === "cache" && <CacheEnginePage injectedTrace={injectedCacheTrace} />}
          {activeNav === "trace" && (
            <TraceAnalyzerPage
              onSendTraceToCache={(keys, target) => {
                setInjectedCacheTrace({ keys, target, nonce: Date.now() });
                setActiveNav("cache");
              }}
            />
          )}
          {activeNav === "load-balancer" && <LoadBalancerPage />}
          {activeNav === "distributed" && <DistributedLabPage />}
          {activeNav === "benchmarks" && <BenchmarkStudioPage />}
          {activeNav === "capacity" && <CapacityPlannerPage />}
          {activeNav === "redis" && <RedisLabPage />}
        </main>
      </div>
    </div>
  );
}

export default App;
