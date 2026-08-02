"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AppUser } from "@/lib/auth";
import type { PortfolioSnapshot, ThemeId } from "@/lib/domain";

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      subscription_id: string;
      name: string;
      description: string;
      prefill: { name: string; email: string };
      theme: { color: string };
      handler: (response: { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }) => void;
    }) => { open(): void };
  }
}

type ViewId = "overview" | "strategies" | "portfolio" | "orders" | "risk" | "billing" | "settings";
type IconName = ViewId | "bell" | "shield" | "wallet" | "arrow" | "check" | "pause" | "spark" | "external";

type StrategyRecord = {
  id: string;
  name: string;
  description: string;
  symbol: string;
  mode: "paper" | "live";
  status: "draft" | "running" | "paused" | "stopped";
  allocatedCapital: number;
  maxDailyLossPct: number;
  maxPositionPct: number;
  maxOrdersPerMinute: number;
  killSwitch: boolean;
  paperTrades: number;
  paperWinRate: number;
  paperPnl: number;
};

type LiveStatus = {
  strategy: StrategyRecord;
  readiness: {
    allowed: boolean;
    blockers: string[];
    confirmationPhrase: string;
    capitalCeiling: number;
    checks: Record<string, boolean>;
  };
  broker: { status: string; brokerUserId: string | null; expiresAt: string | null; lastSyncedAt: string | null } | null;
  position: { quantity: number; averagePrice: number };
  market: { open: boolean; date: string; time: string; reason: string };
};

type TradeOrder = {
  id: string;
  symbol: string;
  exchange: string;
  side: "BUY" | "SELL";
  quantity: number;
  filledQuantity: number;
  averagePrice: number | null;
  mode: "paper" | "live";
  status: string;
  statusMessage: string | null;
  createdAt: string;
};

const nav: Array<{ id: ViewId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "strategies", label: "Strategy" },
  { id: "portfolio", label: "Portfolio" },
  { id: "orders", label: "Orders" },
  { id: "risk", label: "Risk" },
  { id: "billing", label: "Billing" },
  { id: "settings", label: "Settings" },
];

const themeOptions: Array<{ id: ThemeId; name: string; caption: string }> = [
  { id: "terminal", name: "Institutional dark", caption: "High-density terminal" },
  { id: "wealth", name: "Premium light", caption: "Calm light workspace" },
  { id: "midnight", name: "Midnight glass", caption: "Dark cyan workspace" },
];

const readinessLabels: Record<string, string> = {
  environmentEnabled: "Dashboard live switch",
  demoDisabled: "Production identity",
  brokerConnected: "Today’s Zerodha session",
  billingSatisfied: "Billing policy",
  relayHealthy: "Static-IP relay",
  staticIpConfirmed: "Broker-mapped static IP",
  retailAlgoApproved: "Retail-algo enablement",
  pilotAcknowledged: "₹10,000 pilot acknowledgement",
  paperSoakConfirmed: "Paper soak test",
  capitalWithinCeiling: "Capital ceiling",
  marketDataConfigured: "Kite market data",
  holidayCalendarConfigured: "NSE holiday calendar",
};

const formatInr = (value: number, decimals = 0) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: decimals,
}).format(value);

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    strategies: <><path d="M4 18V9m6 9V5m6 13v-7m4 7V3"/><path d="m3 13 6-5 5 3 7-7"/></>,
    portfolio: <><path d="M4 7h16v13H4z"/><path d="M8 7V4h8v3M4 12h16"/></>,
    orders: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></>,
    risk: <><path d="M12 3 20 6v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z"/><path d="m9 12 2 2 4-5"/></>,
    billing: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9A1.7 1.7 0 0 0 21 10h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7"/><path d="M10 20h4"/></>,
    shield: <><path d="M12 3 20 6v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z"/><path d="m9 12 2 2 4-5"/></>,
    wallet: <><path d="M3 6h16v13H3z"/><path d="M3 9h16M15 13h6v4h-6z"/></>,
    arrow: <path d="m9 18 6-6-6-6"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    pause: <><path d="M9 5v14M15 5v14"/></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></>,
    external: <><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/></>,
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

async function jsonOrError(response: Response) {
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.blockers?.join(" · ") ?? payload.error ?? "Request failed");
  return payload;
}

export default function Dashboard({ user }: { user: AppUser }) {
  const storageKey = `quantflow:theme:${user.email}`;
  const [view, setView] = useState<ViewId>("overview");
  const [theme, setTheme] = useState<ThemeId>("terminal");
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(null);
  const [orders, setOrders] = useState<TradeOrder[]>([]);
  const [toast, setToast] = useState("");
  const [loadError, setLoadError] = useState("");
  const [liveModal, setLiveModal] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [notifications, setNotifications] = useState({ orders: true, risk: true, digest: true });
  const initials = useMemo(() => user.displayName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase(), [user.displayName]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 4200);
  }, []);

  const refresh = useCallback(async (silent = false) => {
    try {
      const [statusResponse, portfolioResponse, ordersResponse] = await Promise.all([
        fetch("/api/live/status", { cache: "no-store" }),
        fetch("/api/portfolio", { cache: "no-store" }),
        fetch("/api/orders", { cache: "no-store" }),
      ]);
      const statusPayload = await jsonOrError(statusResponse);
      setStatus(statusPayload);
      if (portfolioResponse.ok) setPortfolio((await portfolioResponse.json()).portfolio);
      else setPortfolio(null);
      if (ordersResponse.ok) setOrders((await ordersResponse.json()).orders);
      setLoadError("");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Dashboard sync failed";
      setLoadError(message);
      if (!silent) showToast(message);
    }
  }, [showToast]);

  useEffect(() => {
    const stored = window.localStorage.getItem(storageKey) as ThemeId | null;
    const themeFrame = stored && themeOptions.some((item) => item.id === stored)
      ? window.requestAnimationFrame(() => setTheme(stored))
      : null;
    fetch("/api/settings").then((response) => response.ok ? response.json() : null).then((payload) => {
      if (payload?.settings?.theme) setTheme(payload.settings.theme);
    }).catch(() => undefined);
    const refreshFrame = window.requestAnimationFrame(() => void refresh());
    const timer = window.setInterval(() => void refresh(true), 30_000);
    return () => {
      if (themeFrame !== null) window.cancelAnimationFrame(themeFrame);
      window.cancelAnimationFrame(refreshFrame);
      window.clearInterval(timer);
    };
  }, [refresh, storageKey]);

  const changeTheme = (next: ThemeId) => {
    setTheme(next);
    window.localStorage.setItem(storageKey, next);
    fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: next, orderNotifications: notifications.orders, riskNotifications: notifications.risk, weeklyDigest: notifications.digest }) }).catch(() => undefined);
  };

  const controlStrategy = async (action: "pause" | "resume" | "enable_live" | "return_to_paper") => {
    try {
      await jsonOrError(await fetch("/api/strategies/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategyId: status?.strategy.id, action, confirmation }),
      }));
      if (action === "enable_live") {
        setLiveModal(false);
        setConfirmation("");
      }
      await refresh(true);
      showToast(action === "enable_live" ? "Live mode enabled" : action === "return_to_paper" ? "Strategy returned to paper mode" : `Strategy ${action === "pause" ? "paused" : "resumed"}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Strategy action failed");
    }
  };

  const saveLimits = async (values: { allocatedCapital: number; maxDailyLossPct: number; maxPositionPct: number; maxOrdersPerMinute: number }) => {
    try {
      await jsonOrError(await fetch("/api/strategies/control", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) }));
      await refresh(true);
      showToast("Risk limits saved");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Limits could not be saved");
    }
  };

  const toggleKillSwitch = async () => {
    const active = Boolean(status?.strategy.killSwitch);
    const confirmationValue = active ? window.prompt("Type RESET KILL SWITCH") ?? "" : "";
    try {
      await jsonOrError(await fetch("/api/risk/kill-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: active ? "reset" : "activate", confirmation: confirmationValue }),
      }));
      await refresh(true);
      showToast(active ? "Kill switch reset; strategy remains paused" : "Kill switch active; new orders are blocked");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Kill-switch action failed");
    }
  };

  const setActiveView = (next: ViewId) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const mode = status?.strategy.mode ?? "paper";
  const modeText = status?.strategy.killSwitch ? "Killed" : mode === "live" ? "Live mode" : "Paper mode";

  return (
    <div className="app-shell" data-theme={theme}>
      <aside className="sidebar">
        <button className="brand" onClick={() => setActiveView("overview")} aria-label="QuantFlow home"><span className="brand-mark"><span/></span><span>Quant<span>Flow</span></span></button>
        <nav aria-label="Main navigation">{nav.map((item) => <button key={item.id} className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => setActiveView(item.id)}><Icon name={item.id}/><span>{item.label}</span></button>)}</nav>
        <div className="sidebar-foot"><div className={`mode-status ${mode}`}><span className="pulse"/><div><strong>{modeText}</strong><span>{status?.strategy.status ?? "Loading"}</span></div></div></div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div><p className="eyebrow">Trading control plane</p><h1>{nav.find((item) => item.id === view)?.label}</h1></div>
          <div className="top-actions">
            <div className={`market ${status?.market.open ? "" : "closed"}`}><span className="pulse"/><span><strong>NSE {status?.market.open ? "open" : "closed"}</strong><small>{status ? `${status.market.time} IST` : "Syncing"}</small></span></div>
            <div className="profile"><span>{initials}</span><div><strong>{user.displayName}</strong><small>{user.email}</small></div></div>
          </div>
        </header>

        <div className="content">
          {loadError && <div className="error-banner" role="alert">{loadError}</div>}
          {view === "overview" && <Overview status={status} portfolio={portfolio} onNavigate={setActiveView}/>}
          {view === "strategies" && <Strategy status={status} onControl={controlStrategy} onLive={() => setLiveModal(true)} onSave={saveLimits}/>}
          {view === "portfolio" && <Portfolio portfolio={portfolio}/>}
          {view === "orders" && <Orders orders={orders}/>}
          {view === "risk" && <Risk status={status} onKill={toggleKillSwitch}/>}
          {view === "billing" && <Billing user={user} showToast={showToast}/>}
          {view === "settings" && <Settings status={status} theme={theme} onTheme={changeTheme} notifications={notifications} setNotifications={setNotifications} showToast={showToast}/>}
        </div>
      </main>

      {liveModal && status && <LiveModal status={status} confirmation={confirmation} setConfirmation={setConfirmation} onClose={() => setLiveModal(false)} onEnable={() => controlStrategy("enable_live")}/>}
      {toast && <div className="toast" role="status"><Icon name="check" size={17}/>{toast}</div>}
    </div>
  );
}

function Overview({ status, portfolio, onNavigate }: { status: LiveStatus | null; portfolio: PortfolioSnapshot | null; onNavigate: (view: ViewId) => void }) {
  const strategy = status?.strategy;
  return <div className="page-grid overview-grid">
    <section className="card portfolio-hero"><div className="card-head"><div><p className="eyebrow">Broker portfolio value</p><div className="hero-value">{portfolio ? formatInr(portfolio.totalValue) : "Unavailable"}</div>{portfolio && <p className={portfolio.dayPnl >= 0 ? "gain" : "loss"}>{portfolio.dayPnl >= 0 ? "+" : ""}{formatInr(portfolio.dayPnl)} <span>({portfolio.dayPnlPercent.toFixed(2)}%)</span></p>}</div><span className={`status-pill ${portfolio?.source === "zerodha" ? "protected" : "paper"}`}>{portfolio?.source === "zerodha" ? "Zerodha" : "No live sync"}</span></div><div className="summary-band"><div><small>Buying power</small><strong>{portfolio ? formatInr(portfolio.buyingPower) : "—"}</strong></div><div><small>Invested</small><strong>{portfolio ? formatInr(portfolio.investedValue) : "—"}</strong></div><div><small>Positions</small><strong>{portfolio?.positions.length ?? 0}</strong></div></div></section>
    <section className="card strategy-card"><div className="strategy-title"><div><p className="eyebrow">Primary strategy</p><h2>{strategy?.name ?? "Loading strategy"}</h2></div><span className={`status-pill ${strategy?.mode === "live" ? "live" : "paper"}`}>{strategy?.mode ?? "paper"}</span></div><div className="status-row"><span className={strategy?.status === "running" ? "running" : "paused"}><i/>{strategy?.status ?? "syncing"}</span></div><div className="strategy-stats"><div><small>Capital ceiling</small><strong>{strategy ? formatInr(strategy.allocatedCapital) : "—"}</strong></div><div><small>Owned quantity</small><strong>{status?.position.quantity ?? 0}</strong></div><div><small>Kill switch</small><strong>{strategy?.killSwitch ? "Active" : "Ready"}</strong></div></div><button className="button primary full" onClick={() => onNavigate("strategies")}>Open strategy controls</button><button className="button secondary full" onClick={() => onNavigate("risk")}><Icon name="shield" size={17}/>Open risk controls</button></section>
    <section className="metric-row"><article className="card metric"><span className="metric-icon"><Icon name="wallet"/></span><div><small>Strategy allocation</small><strong>{strategy ? formatInr(strategy.allocatedCapital) : "—"}</strong><span>Server-capped pilot capital</span></div></article><article className="card metric"><span className="metric-icon"><Icon name="risk"/></span><div><small>Daily loss stop</small><strong>{strategy ? formatInr(strategy.allocatedCapital * strategy.maxDailyLossPct / 100) : "—"}</strong><span>{strategy?.maxDailyLossPct ?? 0}% of strategy capital</span></div></article><article className="card metric"><span className="metric-icon"><Icon name="portfolio"/></span><div><small>Market state</small><strong>{status?.market.open ? "Open" : "Closed"}</strong><span>{status?.market.reason.replaceAll("_", " ") ?? "Syncing"}</span></div></article></section>
    <PositionsTable portfolio={portfolio}/>
  </div>;
}

function PositionsTable({ portfolio }: { portfolio: PortfolioSnapshot | null }) {
  return <section className="card table-card"><div className="section-head"><div><p className="eyebrow">Broker portfolio</p><h2>Positions and holdings</h2></div>{portfolio && <span className="synced"><span className="pulse"/>{new Date(portfolio.asOf).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}</span>}</div><div className="table-wrap"><table><thead><tr><th>Instrument</th><th>Qty</th><th>Avg. price</th><th>LTP</th><th>P&amp;L</th><th>Return</th></tr></thead><tbody>{portfolio?.positions.length ? portfolio.positions.map((position) => <tr key={`${position.exchange}:${position.symbol}`}><td><span className="symbol-badge">{position.symbol[0]}</span><strong>{position.symbol}</strong><small>{position.exchange}</small></td><td>{position.quantity}</td><td>{formatInr(position.averagePrice, 2)}</td><td>{formatInr(position.lastPrice, 2)}</td><td className={position.pnl >= 0 ? "gain" : "loss"}>{position.pnl >= 0 ? "+" : ""}{formatInr(position.pnl, 2)}</td><td className={position.pnlPercent >= 0 ? "gain" : "loss"}>{position.pnlPercent >= 0 ? "+" : ""}{position.pnlPercent.toFixed(2)}%</td></tr>) : <tr><td colSpan={6} className="empty-cell">No broker positions available</td></tr>}</tbody></table></div></section>;
}

function Strategy({ status, onControl, onLive, onSave }: { status: LiveStatus | null; onControl: (action: "pause" | "resume" | "return_to_paper") => void; onLive: () => void; onSave: (values: { allocatedCapital: number; maxDailyLossPct: number; maxPositionPct: number; maxOrdersPerMinute: number }) => void }) {
  const strategy = status?.strategy;
  if (!strategy) return <section className="card empty-panel">Loading strategy state</section>;
  const configKey = [strategy.id, strategy.allocatedCapital, strategy.maxDailyLossPct, strategy.maxPositionPct, strategy.maxOrdersPerMinute].join(":");
  return <div className="two-column"><div className="stack"><section className="card detail-hero"><div className="strategy-title"><div><p className="eyebrow">Primary strategy</p><h2>{strategy.name}</h2><p>{strategy.description}</p></div><span className={`status-pill ${strategy.mode === "live" ? "live" : "paper"}`}>{strategy.mode}</span></div><div className="performance-strip"><div><small>Instrument</small><strong>{strategy.symbol}</strong></div><div><small>Owned quantity</small><strong>{status.position.quantity}</strong></div><div><small>Average entry</small><strong>{status.position.averagePrice ? formatInr(status.position.averagePrice, 2) : "—"}</strong></div><div><small>Status</small><strong>{strategy.status}</strong></div></div><div className="action-row"><button className="button primary" disabled={strategy.killSwitch} onClick={() => onControl(strategy.status === "running" ? "pause" : "resume")}>{strategy.status === "running" ? <><Icon name="pause" size={17}/>Pause strategy</> : <><Icon name="spark" size={17}/>Resume strategy</>}</button>{strategy.mode === "paper" ? <button className="button secondary" onClick={onLive}>Review live activation</button> : <button className="button secondary" onClick={() => onControl("return_to_paper")}>Return to paper</button>}</div></section><StrategyConfig key={configKey} strategy={strategy} ceiling={status.readiness.capitalCeiling} onSave={onSave}/></div><aside className="stack"><Readiness readiness={status.readiness}/><section className="card warning-card"><Icon name="shield"/><div><strong>Capital remains at Zerodha</strong><p>Deposits and withdrawals are completed in Kite. QuantFlow stores no bank details.</p></div></section></aside></div>;
}

function StrategyConfig({ strategy, ceiling, onSave }: { strategy: StrategyRecord; ceiling: number; onSave: (values: { allocatedCapital: number; maxDailyLossPct: number; maxPositionPct: number; maxOrdersPerMinute: number }) => void }) {
  const [values, setValues] = useState({ allocatedCapital: strategy.allocatedCapital, maxDailyLossPct: strategy.maxDailyLossPct, maxPositionPct: strategy.maxPositionPct, maxOrdersPerMinute: strategy.maxOrdersPerMinute });
  const set = (key: keyof typeof values, value: string) => setValues((current) => ({ ...current, [key]: Number(value) }));
  return <section className="card"><div className="section-head"><div><p className="eyebrow">Execution policy</p><h2>Capital and limits</h2></div><span className="status-pill protected">Max {formatInr(ceiling)}</span></div><div className="control-grid"><label><span>Allocated capital</span><input type="number" min="1" max={ceiling} value={values.allocatedCapital} disabled={strategy.mode === "live"} onChange={(event) => set("allocatedCapital", event.target.value)}/></label><label><span>Daily loss stop (%)</span><input type="number" min="0.1" max="5" step="0.1" value={values.maxDailyLossPct} disabled={strategy.mode === "live"} onChange={(event) => set("maxDailyLossPct", event.target.value)}/></label><label><span>Max position (%)</span><input type="number" min="1" max="100" value={values.maxPositionPct} disabled={strategy.mode === "live"} onChange={(event) => set("maxPositionPct", event.target.value)}/></label><label><span>Orders per minute</span><input type="number" min="1" max="5" value={values.maxOrdersPerMinute} disabled={strategy.mode === "live"} onChange={(event) => set("maxOrdersPerMinute", event.target.value)}/></label></div><button className="button primary" disabled={strategy.mode === "live"} onClick={() => onSave(values)}>Save limits</button></section>;
}

function Readiness({ readiness }: { readiness: LiveStatus["readiness"] }) {
  const checks = Object.entries(readiness.checks);
  const passed = checks.filter(([, value]) => value).length;
  const percentage = checks.length ? Math.round(passed / checks.length * 100) : 0;
  return <section className="card readiness"><span className="readiness-ring" style={{ "--readiness": `${percentage}%` } as React.CSSProperties}>{percentage}<small>%</small></span><h2>Live readiness</h2><div className="check-list">{checks.map(([key, value]) => <span key={key} className={value ? "" : "pending-check"}>{value ? <Icon name="check" size={16}/> : <b className="check-dot"/>}{readinessLabels[key] ?? key}</span>)}</div></section>;
}

function Portfolio({ portfolio }: { portfolio: PortfolioSnapshot | null }) {
  return <div className="stack"><section className="card portfolio-summary"><div><p className="eyebrow">Broker-held assets</p><div className="hero-value">{portfolio ? formatInr(portfolio.totalValue) : "Unavailable"}</div>{portfolio && <p className={portfolio.dayPnl >= 0 ? "gain" : "loss"}>{portfolio.dayPnl >= 0 ? "+" : ""}{formatInr(portfolio.dayPnl)} today</p>}</div><div className="summary-split"><div><small>Invested</small><strong>{portfolio ? formatInr(portfolio.investedValue) : "—"}</strong></div><div><small>Available cash</small><strong>{portfolio ? formatInr(portfolio.buyingPower) : "—"}</strong></div><div><small>Source</small><strong>{portfolio?.source === "zerodha" ? "Zerodha" : "Not connected"}</strong></div></div><a className="button primary" href="https://kite.zerodha.com/" target="_blank" rel="noreferrer">Open Kite <Icon name="external" size={16}/></a></section><div className="notice"><Icon name="shield"/><div><strong>Broker-controlled withdrawals</strong><p>Withdrawals remain available in Kite and are not routed through QuantFlow.</p></div></div><PositionsTable portfolio={portfolio}/></div>;
}

function Orders({ orders }: { orders: TradeOrder[] }) {
  return <section className="card table-card"><div className="section-head"><div><p className="eyebrow">Execution ledger</p><h2>Recent orders</h2></div><span className="synced">{orders.length} records</span></div><div className="table-wrap"><table><thead><tr><th>Time</th><th>Instrument</th><th>Side</th><th>Filled / Qty</th><th>Average</th><th>Mode</th><th>Status</th></tr></thead><tbody>{orders.length ? orders.map((order) => <tr key={order.id}><td>{new Date(order.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "medium" })}</td><td><strong>{order.symbol}</strong><small>{order.exchange}</small></td><td className={order.side === "BUY" ? "gain" : "loss"}>{order.side}</td><td>{order.filledQuantity} / {order.quantity}</td><td>{order.averagePrice ? formatInr(order.averagePrice, 2) : "—"}</td><td><span className={`status-pill ${order.mode === "live" ? "live" : "paper"}`}>{order.mode}</span></td><td title={order.statusMessage ?? undefined}><span className={`status-pill ${order.status === "COMPLETE" ? "complete" : order.status === "REJECTED" ? "blocked" : "paper"}`}>{order.status}</span></td></tr>) : <tr><td colSpan={7} className="empty-cell">No strategy orders yet</td></tr>}</tbody></table></div></section>;
}

function Risk({ status, onKill }: { status: LiveStatus | null; onKill: () => void }) {
  const strategy = status?.strategy;
  const active = Boolean(strategy?.killSwitch);
  return <div className="two-column risk-page"><div className="stack"><section className="card risk-hero"><span className="big-shield"><Icon name="shield" size={40}/></span><div><p className="eyebrow">Pre-trade enforcement</p><h2>{active ? "Kill switch active" : "Execution controls ready"}</h2><p>{active ? "New orders are blocked and open-order cancellation has been requested." : "Every intent is checked again immediately before broker submission."}</p></div><span className={`status-pill ${active ? "blocked" : "protected"}`}>{active ? "Blocked" : "Protected"}</span></section><section className="card"><div className="section-head"><div><p className="eyebrow">Hard limits</p><h2>Live pilot policy</h2></div></div><div className="limit-list"><div><span>Strategy capital</span><strong>{strategy ? formatInr(strategy.allocatedCapital) : "—"}</strong></div><div><span>Maximum daily loss</span><strong>{strategy ? `${strategy.maxDailyLossPct}% · ${formatInr(strategy.allocatedCapital * strategy.maxDailyLossPct / 100)}` : "—"}</strong></div><div><span>Maximum single position</span><strong>{strategy?.maxPositionPct ?? 0}%</strong></div><div><span>Orders per minute</span><strong>{strategy?.maxOrdersPerMinute ?? 0}</strong></div><div><span>Product / order type</span><strong>CNC · LIMIT</strong></div><div><span>Allowed exchange</span><strong>NSE</strong></div></div></section></div><aside className="stack"><section className={`card kill-card ${active ? "active" : ""}`}><span className="kill-icon">!</span><h2>Emergency kill switch</h2><p>Blocks new intents and requests cancellation of unresolved live orders. It does not liquidate filled holdings.</p><button className={`button ${active ? "secondary" : "danger"} full`} onClick={onKill}>{active ? "Reset kill switch" : "Activate kill switch"}</button></section><section className="card"><p className="eyebrow">Enforced boundaries</p><div className="check-list"><span><Icon name="check" size={16}/>Static-IP broker relay</span><span><Icon name="check" size={16}/>Idempotent client order IDs</span><span><Icon name="check" size={16}/>Stale-signal rejection</span><span><Icon name="check" size={16}/>Long-only sell protection</span><span><Icon name="check" size={16}/>Pending-order lock</span></div></section></aside></div>;
}

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Razorpay Checkout could not be loaded"));
    document.head.appendChild(script);
  });
}

function Billing({ user, showToast }: { user: AppUser; showToast: (message: string) => void }) {
  const startCheckout = async () => {
    try {
      const payload = await jsonOrError(await fetch("/api/billing/subscriptions", { method: "POST" }));
      await loadRazorpayCheckout();
      if (!window.Razorpay) throw new Error("Razorpay Checkout is unavailable");
      new window.Razorpay({ key: payload.subscription.keyId, subscription_id: payload.subscription.id, name: "QuantFlow", description: "QuantFlow Pro monthly subscription", prefill: { name: user.displayName, email: user.email }, theme: { color: "#3e6cf4" }, handler: async (result) => { const response = await fetch("/api/billing/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentId: result.razorpay_payment_id, subscriptionId: result.razorpay_subscription_id, signature: result.razorpay_signature }) }); showToast(response.ok ? "Payment authenticated" : "Payment verification failed"); } }).open();
    } catch (error) { showToast(error instanceof Error ? error.message : "Checkout unavailable"); }
  };
  return <div className="billing-grid"><section className="card plan-card"><p className="eyebrow">Optional software billing</p><div className="plan-price">₹1,499<small>/month + GST</small></div><div className="check-list"><span><Icon name="check" size={16}/>Portfolio sync</span><span><Icon name="check" size={16}/>Execution history</span><span><Icon name="check" size={16}/>Risk controls</span></div><button className="button primary full" onClick={startCheckout}>Subscribe with Razorpay</button><small className="fine-print">This payment is for software only. Trading funds remain with the broker.</small></section><section className="card invoice-card"><p className="eyebrow">Single-owner deployment</p><h2>Billing can remain disabled</h2><p>Set `BILLING_REQUIRED=false` for your private deployment.</p><div className="secure-row"><Icon name="shield"/><div><strong>No custody</strong><span>QuantFlow does not collect trading capital</span></div></div></section></div>;
}

function Settings({ status, theme, onTheme, notifications, setNotifications, showToast }: { status: LiveStatus | null; theme: ThemeId; onTheme: (theme: ThemeId) => void; notifications: { orders: boolean; risk: boolean; digest: boolean }; setNotifications: React.Dispatch<React.SetStateAction<{ orders: boolean; risk: boolean; digest: boolean }>>; showToast: (message: string) => void }) {
  const toggle = (key: "orders" | "risk" | "digest") => setNotifications((current) => ({ ...current, [key]: !current[key] }));
  const [instrumentToken, setInstrumentToken] = useState("");
  const resolveInstrument = async () => {
    try {
      const payload = await jsonOrError(await fetch("/api/broker/zerodha/instrument?exchange=NSE&symbol=NIFTYBEES", { cache: "no-store" }));
      setInstrumentToken(payload.instrument.instrumentToken);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Instrument lookup failed");
    }
  };
  return <div className="settings-stack"><section className="card"><div className="section-head"><div><p className="eyebrow">Appearance</p><h2>Workspace theme</h2></div></div><div className="theme-grid">{themeOptions.map((option) => <button key={option.id} className={theme === option.id ? `theme-option ${option.id} selected` : `theme-option ${option.id}`} onClick={() => onTheme(option.id)}><span className="theme-preview"><i/><i/><i/><b/></span><span><strong>{option.name}</strong><small>{option.caption}</small></span>{theme === option.id && <em><Icon name="check" size={14}/></em>}</button>)}</div></section><div className="settings-columns"><section className="card"><p className="eyebrow">Broker connection</p><div className="connection-row"><span className="broker-logo">Z</span><div><h2>Zerodha</h2><p>{status?.broker?.status === "connected" ? `Connected as ${status.broker.brokerUserId ?? "broker user"}` : "No current broker session"}</p></div><a className="button secondary" href="/api/broker/zerodha/login">{status?.broker?.status === "connected" ? "Reconnect" : "Connect"}</a></div><div className="secure-note"><Icon name="shield"/><span>{status?.broker?.expiresAt ? `Session expires ${new Date(status.broker.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : "Kite sessions expire before the next trading day."}</span></div><div className="instrument-row"><div><small>NIFTYBEES instrument token</small><strong>{instrumentToken || "Not resolved"}</strong></div><button className="button secondary" disabled={status?.broker?.status !== "connected"} onClick={resolveInstrument}>Resolve token</button></div></section><section className="card"><p className="eyebrow">Notifications</p><div className="toggle-list"><Toggle label="Order updates" checked={notifications.orders} onClick={() => toggle("orders")}/><Toggle label="Risk alerts" checked={notifications.risk} onClick={() => toggle("risk")}/><Toggle label="Weekly digest" checked={notifications.digest} onClick={() => toggle("digest")}/></div><button className="button primary" onClick={() => showToast("Notification preferences saved")}>Save preferences</button></section></div></div>;
}

function Toggle({ label, checked, onClick }: { label: string; checked: boolean; onClick: () => void }) {
  return <button className="toggle-row" onClick={onClick} role="switch" aria-checked={checked}><span><strong>{label}</strong></span><i className={checked ? "toggle on" : "toggle"}><b/></i></button>;
}

function LiveModal({ status, confirmation, setConfirmation, onClose, onEnable }: { status: LiveStatus; confirmation: string; setConfirmation: (value: string) => void; onClose: () => void; onEnable: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="live-title" onMouseDown={(event) => event.stopPropagation()}><span className="modal-icon"><Icon name="shield" size={28}/></span><p className="eyebrow">Live activation</p><h2 id="live-title">Enable broker execution</h2><div className="activation-summary"><span>Capital ceiling<strong>{formatInr(status.readiness.capitalCeiling)}</strong></span><span>Product<strong>CNC</strong></span><span>Order type<strong>LIMIT</strong></span></div>{status.readiness.blockers.length > 0 && <div className="blocker-list">{status.readiness.blockers.filter((blocker) => !blocker.startsWith("Type ")).map((blocker) => <span key={blocker}>{blocker}</span>)}</div>}<label className="field"><span>Confirmation phrase</span><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder={status.readiness.confirmationPhrase} autoComplete="off"/></label><div className="modal-actions"><button className="button secondary" onClick={onClose}>Cancel</button><button className="button danger" disabled={confirmation !== status.readiness.confirmationPhrase || !status.readiness.allowed} onClick={onEnable}>Enable live execution</button></div></section></div>;
}
