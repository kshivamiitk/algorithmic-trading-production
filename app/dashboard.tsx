"use client";

import { useEffect, useMemo, useState } from "react";
import type { AppUser } from "@/lib/auth";
import { demoPortfolio, type ThemeId } from "@/lib/domain";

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
type IconName = ViewId | "search" | "bell" | "shield" | "wallet" | "arrow" | "check" | "pause" | "spark" | "external";

const nav: Array<{ id: ViewId; label: string }> = [
  { id: "overview", label: "Overview" }, { id: "strategies", label: "Strategies" },
  { id: "portfolio", label: "Portfolio" }, { id: "orders", label: "Orders" },
  { id: "risk", label: "Risk" }, { id: "billing", label: "Billing" }, { id: "settings", label: "Settings" },
];

const themeOptions: Array<{ id: ThemeId; name: string; caption: string }> = [
  { id: "terminal", name: "Institutional dark", caption: "High-density, low-glare terminal" },
  { id: "wealth", name: "Premium light", caption: "Warm, calm wealth dashboard" },
  { id: "midnight", name: "Midnight glass", caption: "Spacious cyan and violet" },
];

const orders = [
  { time: "10:21:14", symbol: "NIFTYBEES", side: "BUY", qty: 150, price: 241.1, status: "COMPLETE", mode: "PAPER" },
  { time: "09:45:02", symbol: "HDFCBANK", side: "SELL", qty: 10, price: 1598.6, status: "COMPLETE", mode: "PAPER" },
  { time: "09:20:38", symbol: "RELIANCE", side: "BUY", qty: 20, price: 2910, status: "COMPLETE", mode: "PAPER" },
  { time: "Yesterday", symbol: "NIFTYBEES", side: "BUY", qty: 25, price: 238.75, status: "COMPLETE", mode: "PAPER" },
];

const formatInr = (value: number, decimals = 0) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: decimals,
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
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>, bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7"/><path d="M10 20h4"/></>,
    shield: <><path d="M12 3 20 6v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z"/><path d="m9 12 2 2 4-5"/></>,
    wallet: <><path d="M3 6h16v13H3z"/><path d="M3 9h16M15 13h6v4h-6z"/></>, arrow: <path d="m9 18 6-6-6-6"/>,
    check: <path d="m5 12 4 4L19 6"/>, pause: <><path d="M9 5v14M15 5v14"/></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z"/></>,
    external: <><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/></>,
  };
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function MiniChart() {
  return (
    <div className="chart-shell" aria-label="Portfolio value has risen from 11.84 lakh to 12.48 lakh">
      <div className="chart-axis"><span>12.6L</span><span>12.2L</span><span>11.8L</span></div>
      <svg viewBox="0 0 700 220" preserveAspectRatio="none" role="img">
        <defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--positive)" stopOpacity=".34"/><stop offset="1" stopColor="var(--positive)" stopOpacity="0"/></linearGradient></defs>
        <path className="grid-line" d="M0 30H700M0 105H700M0 180H700"/>
        <path className="chart-area" d="M0 190 45 165 82 173 126 143 166 150 215 121 258 132 307 104 348 116 401 82 444 93 490 68 532 78 574 49 615 61 659 35 700 18V220H0Z"/>
        <path className="chart-line" pathLength="1" d="M0 190 45 165 82 173 126 143 166 150 215 121 258 132 307 104 348 116 401 82 444 93 490 68 532 78 574 49 615 61 659 35 700 18"/>
      </svg>
      <div className="chart-labels"><span>09:15</span><span>11:00</span><span>13:00</span><span>15:00</span></div>
    </div>
  );
}

export default function Dashboard({ user }: { user: AppUser }) {
  const storageKey = `quantflow:theme:${user.email}`;
  const [view, setView] = useState<ViewId>("overview");
  const [theme, setTheme] = useState<ThemeId>("terminal");
  const [strategyStatus, setStrategyStatus] = useState<"running" | "paused">("running");
  const [toast, setToast] = useState("");
  const [liveModal, setLiveModal] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [notifications, setNotifications] = useState({ orders: true, risk: true, digest: true });
  const initials = useMemo(() => user.displayName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase(), [user.displayName]);

  useEffect(() => {
    const stored = window.localStorage.getItem(storageKey) as ThemeId | null;
    const frame = stored && themeOptions.some((item) => item.id === stored)
      ? window.requestAnimationFrame(() => setTheme(stored))
      : null;
    fetch("/api/settings").then((response) => response.ok ? response.json() : null).then((payload) => {
      if (payload?.settings?.theme) setTheme(payload.settings.theme);
    }).catch(() => undefined);
    return () => { if (frame !== null) window.cancelAnimationFrame(frame); };
  }, [storageKey]);

  const changeTheme = (next: ThemeId) => {
    setTheme(next);
    window.localStorage.setItem(storageKey, next);
    fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme: next, orderNotifications: notifications.orders, riskNotifications: notifications.risk, weeklyDigest: notifications.digest }) }).catch(() => undefined);
    showToast(`${themeOptions.find((item) => item.id === next)?.name} theme applied`);
  };

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  };

  const controlStrategy = async (action: "pause" | "resume" | "enable_live") => {
    try {
      const response = await fetch("/api/strategies/control", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ strategyId: "strat_nifty_momentum_v2", action, confirmation }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.blockers?.join(" · ") ?? payload.error);
      if (action === "pause" || action === "resume") setStrategyStatus(action === "pause" ? "paused" : "running");
      if (action === "enable_live") setLiveModal(false);
      showToast(action === "enable_live" ? "Live mode enabled" : `Strategy ${action === "pause" ? "paused" : "resumed"}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Action could not be completed");
    }
  };

  const setActiveView = (next: ViewId) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="app-shell" data-theme={theme}>
      <aside className="sidebar">
        <button className="brand" onClick={() => setActiveView("overview")} aria-label="QuantFlow home"><span className="brand-mark"><span/></span><span>Quant<span>Flow</span></span></button>
        <nav aria-label="Main navigation">{nav.map((item) => <button key={item.id} className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => setActiveView(item.id)}><Icon name={item.id}/><span>{item.label}</span></button>)}</nav>
        <div className="sidebar-foot"><div className="mode-status"><span className="pulse"/><div><strong>Paper mode</strong><span>No real orders</span></div></div><button className="support-link">Help & support <Icon name="arrow" size={16}/></button></div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div><p className="eyebrow">Portfolio workspace</p><h1>{nav.find((item) => item.id === view)?.label}</h1></div>
          <div className="top-actions"><div className="market"><span className="pulse"/><span><strong>NSE open</strong><small>09:42:18 IST</small></span></div><button className="icon-button" aria-label="Search"><Icon name="search"/></button><button className="icon-button notification" aria-label="Notifications"><Icon name="bell"/><span>3</span></button><button className="profile"><span>{initials}</span><div><strong>{user.displayName}</strong><small>{user.email}</small></div><Icon name="arrow" size={16}/></button></div>
        </header>

        <div className="content">
          {view === "overview" && <Overview strategyStatus={strategyStatus} onControl={controlStrategy} onNavigate={setActiveView}/>} 
          {view === "strategies" && <Strategies strategyStatus={strategyStatus} onControl={controlStrategy} onLive={() => setLiveModal(true)}/>} 
          {view === "portfolio" && <Portfolio/>}
          {view === "orders" && <Orders/>}
          {view === "risk" && <Risk/>}
          {view === "billing" && <Billing user={user} showToast={showToast}/>} 
          {view === "settings" && <Settings theme={theme} onTheme={changeTheme} notifications={notifications} setNotifications={setNotifications} showToast={showToast}/>} 
        </div>
      </main>

      {liveModal && <div className="modal-backdrop" role="presentation" onMouseDown={() => setLiveModal(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="live-title" onMouseDown={(event) => event.stopPropagation()}><span className="modal-icon"><Icon name="shield" size={28}/></span><p className="eyebrow">Protected transition</p><h2 id="live-title">Enable live execution</h2><p>QuantFlow will re-check your broker session, subscription, paper history, and risk policy on the server. This action can place real orders.</p><div className="check-list compact"><span><Icon name="check" size={16}/> 48 paper trades completed</span><span><Icon name="check" size={16}/> 62.5% paper win rate</span><span><Icon name="check" size={16}/> Server kill switch enforced</span></div><label className="field"><span>Type <strong>ENABLE LIVE</strong> to continue</span><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="ENABLE LIVE" autoComplete="off"/></label><div className="modal-actions"><button className="button secondary" onClick={() => setLiveModal(false)}>Cancel</button><button className="button danger" disabled={confirmation !== "ENABLE LIVE"} onClick={() => controlStrategy("enable_live")}>Run server checks</button></div></section></div>}
      {toast && <div className="toast" role="status"><Icon name="check" size={17}/>{toast}</div>}
    </div>
  );
}

function Overview({ strategyStatus, onControl, onNavigate }: { strategyStatus: "running" | "paused"; onControl: (action: "pause" | "resume") => void; onNavigate: (view: ViewId) => void }) {
  return <div className="page-grid overview-grid">
    <section className="card portfolio-hero"><div className="card-head"><div><p className="eyebrow">Total portfolio value</p><div className="hero-value">{formatInr(demoPortfolio.totalValue)}</div><p className="gain">+{formatInr(demoPortfolio.dayPnl)} <span>(+{demoPortfolio.dayPnlPercent}%)</span> <small>today</small></p></div><span className="status-pill protected"><Icon name="shield" size={16}/>Protected</span></div><MiniChart/></section>
    <section className="card strategy-card"><div className="strategy-title"><div><p className="eyebrow">Active strategy</p><h2>Nifty Momentum v2</h2></div><button className="more" aria-label="More strategy actions">•••</button></div><div className="status-row"><span className="status-pill paper">Paper</span><span className={strategyStatus === "running" ? "running" : "paused"}><i/>{strategyStatus}</span></div><div className="strategy-stats"><div><small>Today P&L</small><strong className="gain">+₹8,420</strong></div><div><small>Win rate</small><strong>62.5%</strong></div><div><small>Max DD</small><strong>2.1%</strong></div></div><button className="button primary full" onClick={() => onNavigate("strategies")}>Review strategy</button><button className="button secondary full" onClick={() => onControl(strategyStatus === "running" ? "pause" : "resume")}><Icon name={strategyStatus === "running" ? "pause" : "spark"} size={17}/>{strategyStatus === "running" ? "Pause safely" : "Resume paper run"}</button></section>
    <section className="metric-row"><article className="card metric"><span className="metric-icon"><Icon name="wallet"/></span><div><small>Buying power</small><strong>{formatInr(demoPortfolio.buyingPower)}</strong><span>Held at Zerodha</span></div></article><article className="card metric"><span className="metric-icon"><Icon name="risk"/></span><div><small>Day risk used</small><strong>34%</strong><span>₹6,720 of ₹19,684</span></div></article><article className="card metric"><span className="metric-icon"><Icon name="portfolio"/></span><div><small>Open positions</small><strong>{demoPortfolio.positions.length}</strong><span>Across NSE</span></div></article></section>
    <PositionsTable/>
  </div>;
}

function PositionsTable() {
  return <section className="card table-card"><div className="section-head"><div><p className="eyebrow">Live portfolio</p><h2>Open positions</h2></div><span className="synced"><span className="pulse"/>Synced 8 sec ago</span></div><div className="table-wrap"><table><thead><tr><th>Instrument</th><th>Qty</th><th>Avg. price</th><th>LTP</th><th>P&amp;L</th><th>Return</th></tr></thead><tbody>{demoPortfolio.positions.map((position) => <tr key={position.symbol}><td><span className="symbol-badge">{position.symbol[0]}</span><strong>{position.symbol}</strong><small>{position.exchange}</small></td><td>{position.quantity}</td><td>{formatInr(position.averagePrice, 2)}</td><td>{formatInr(position.lastPrice, 2)}</td><td className={position.pnl >= 0 ? "gain" : "loss"}>{position.pnl >= 0 ? "+" : ""}{formatInr(position.pnl, 2)}</td><td className={position.pnlPercent >= 0 ? "gain" : "loss"}>{position.pnlPercent >= 0 ? "+" : ""}{position.pnlPercent.toFixed(2)}%</td></tr>)}</tbody></table></div></section>;
}

function Strategies({ strategyStatus, onControl, onLive }: { strategyStatus: "running" | "paused"; onControl: (action: "pause" | "resume") => void; onLive: () => void }) {
  return <div className="two-column"><div className="stack"><section className="card detail-hero"><div className="strategy-title"><div><p className="eyebrow">Primary strategy</p><h2>Nifty Momentum v2</h2><p>Long-only momentum with volatility targeting and portfolio-level risk controls.</p></div><span className="status-pill paper">Paper</span></div><div className="performance-strip"><div><small>Net P&amp;L</small><strong className="gain">+₹1,24,780</strong></div><div><small>Win rate</small><strong>62.5%</strong></div><div><small>Trades</small><strong>48</strong></div><div><small>Sharpe</small><strong>1.84</strong></div></div><MiniChart/><div className="action-row"><button className="button primary" onClick={() => onControl(strategyStatus === "running" ? "pause" : "resume")}>{strategyStatus === "running" ? "Pause strategy" : "Resume strategy"}</button><button className="button secondary" onClick={onLive}>Request live mode</button></div></section><section className="card"><div className="section-head"><div><p className="eyebrow">Configuration</p><h2>Signal & allocation</h2></div><span className="status-pill protected">Version 2.4.1</span></div><div className="config-grid"><div><small>Instrument</small><strong>NIFTYBEES · NSE</strong></div><div><small>Capital allocation</small><strong>₹3,00,000</strong></div><div><small>Fast / slow SMA</small><strong>20 / 50</strong></div><div><small>Rebalance</small><strong>15 minutes</strong></div></div></section></div><aside className="stack"><section className="card readiness"><span className="readiness-ring">82<small>%</small></span><h2>Live readiness</h2><p>Paper performance is ready. Broker and billing checks still run at activation.</p><div className="check-list"><span><Icon name="check" size={16}/>30+ paper trades</span><span><Icon name="check" size={16}/>Risk limits configured</span><span><Icon name="check" size={16}/>Audit logging active</span><span className="pending-check">○ Broker session verified today</span><span className="pending-check">○ Subscription active</span></div><button className="button primary full" onClick={onLive}>Review live requirements</button></section><section className="card warning-card"><Icon name="shield"/><div><strong>Funds stay at your broker</strong><p>QuantFlow cannot receive or withdraw trading capital. It only sends authorised orders through your connected account.</p></div></section></aside></div>;
}

function Portfolio() {
  return <div className="stack"><section className="card portfolio-summary"><div><p className="eyebrow">Broker-held assets</p><div className="hero-value">{formatInr(demoPortfolio.totalValue)}</div><p className="gain">+₹18,640 today</p></div><div className="summary-split"><div><small>Invested</small><strong>{formatInr(demoPortfolio.investedValue)}</strong></div><div><small>Available cash</small><strong>{formatInr(demoPortfolio.buyingPower)}</strong></div><div><small>Custodian</small><strong>Zerodha</strong></div></div><a className="button primary" href="https://kite.zerodha.com/" target="_blank" rel="noreferrer">Continue to Zerodha <Icon name="external" size={16}/></a></section><div className="notice"><Icon name="shield"/><div><strong>Withdrawals remain broker-controlled</strong><p>For your security, withdrawal requests are completed inside Zerodha. QuantFlow never stores bank details or moves client money.</p></div></div><PositionsTable/></div>;
}

function Orders() {
  return <section className="card table-card"><div className="section-head"><div><p className="eyebrow">Execution ledger</p><h2>Recent orders</h2></div><div className="filters"><button className="chip active">All</button><button className="chip">Paper</button><button className="chip">Live</button></div></div><div className="table-wrap"><table><thead><tr><th>Time</th><th>Instrument</th><th>Side</th><th>Quantity</th><th>Average</th><th>Mode</th><th>Status</th></tr></thead><tbody>{orders.map((order, index) => <tr key={`${order.time}-${index}`}><td>{order.time}</td><td><strong>{order.symbol}</strong><small>NSE</small></td><td className={order.side === "BUY" ? "gain" : "loss"}>{order.side}</td><td>{order.qty}</td><td>{formatInr(order.price, 2)}</td><td><span className="status-pill paper">{order.mode}</span></td><td><span className="status-pill complete"><Icon name="check" size={13}/>{order.status}</span></td></tr>)}</tbody></table></div></section>;
}

function Risk() {
  return <div className="two-column risk-page"><div className="stack"><section className="card risk-hero"><span className="big-shield"><Icon name="shield" size={40}/></span><div><p className="eyebrow">Portfolio protection</p><h2>All controls are healthy</h2><p>Every order is rejected unless it passes each server-side rule immediately before execution.</p></div><span className="status-pill protected">Protected</span></section><section className="card"><div className="section-head"><div><p className="eyebrow">Hard limits</p><h2>Execution policy</h2></div><button className="button secondary">Edit limits</button></div><div className="limit-list"><div><span>Maximum daily loss</span><strong>2.0%</strong><progress max="100" value="34"/></div><div><span>Maximum single position</span><strong>20%</strong><progress max="100" value="61"/></div><div><span>Orders per minute</span><strong>5</strong><progress max="100" value="20"/></div><div><span>Allowed exchanges</span><strong>NSE · NFO</strong></div></div></section></div><aside className="stack"><section className="card kill-card"><span className="kill-icon">!</span><h2>Emergency kill switch</h2><p>Immediately block new orders and request cancellation of pending orders across every strategy.</p><button className="button danger full">Activate kill switch</button></section><section className="card"><p className="eyebrow">Safety architecture</p><div className="check-list"><span><Icon name="check" size={16}/>Pre-trade validation</span><span><Icon name="check" size={16}/>Idempotent client order IDs</span><span><Icon name="check" size={16}/>Encrypted broker tokens</span><span><Icon name="check" size={16}/>Immutable audit events</span><span><Icon name="check" size={16}/>Paper mode by default</span></div></section></aside></div>;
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
      const response = await fetch("/api/billing/subscriptions", { method: "POST" });
      if (!response.ok) throw new Error("Billing is not configured in this environment");
      const payload = await response.json();
      await loadRazorpayCheckout();
      if (!window.Razorpay) throw new Error("Razorpay Checkout is unavailable");
      const checkout = new window.Razorpay({
        key: payload.subscription.keyId,
        subscription_id: payload.subscription.id,
        name: "QuantFlow",
        description: "QuantFlow Pro monthly subscription",
        prefill: { name: user.displayName, email: user.email },
        theme: { color: "#3e6cf4" },
        handler: async (result) => {
          const verification = await fetch("/api/billing/verify", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ paymentId: result.razorpay_payment_id, subscriptionId: result.razorpay_subscription_id, signature: result.razorpay_signature }),
          });
          showToast(verification.ok ? "Payment authenticated. Subscription activation is being confirmed." : "Payment returned, but server verification failed.");
        },
      });
      checkout.open();
    } catch (error) { showToast(error instanceof Error ? error.message : "Checkout unavailable"); }
  };
  return <div className="billing-grid"><section className="card plan-card"><span className="status-pill protected">Recommended</span><p className="eyebrow">QuantFlow Pro</p><div className="plan-price">₹1,499<small>/month + GST</small></div><p>Portfolio sync, paper strategies, live-mode controls, execution history, and priority support.</p><div className="check-list"><span><Icon name="check" size={16}/>Up to 5 strategies</span><span><Icon name="check" size={16}/>Zerodha portfolio sync</span><span><Icon name="check" size={16}/>Live execution safety gate</span><span><Icon name="check" size={16}/>90-day audit history</span></div><button className="button primary full" onClick={startCheckout}>Subscribe with Razorpay</button><small className="fine-print">Trading capital is not collected by this payment. This pays only for QuantFlow software.</small></section><section className="card invoice-card"><p className="eyebrow">Billing account</p><h2>No active subscription</h2><p>Use Razorpay’s hosted checkout to create the mandate. Subscription status changes only after a signed webhook is processed.</p><div className="secure-row"><Icon name="shield"/><div><strong>Server verified</strong><span>HMAC-SHA256 signatures and duplicate-event protection</span></div></div></section></div>;
}

function Settings({ theme, onTheme, notifications, setNotifications, showToast }: { theme: ThemeId; onTheme: (theme: ThemeId) => void; notifications: { orders: boolean; risk: boolean; digest: boolean }; setNotifications: React.Dispatch<React.SetStateAction<{ orders: boolean; risk: boolean; digest: boolean }>>; showToast: (message: string) => void }) {
  const toggle = (key: "orders" | "risk" | "digest") => setNotifications((current) => ({ ...current, [key]: !current[key] }));
  return <div className="settings-stack"><section className="card"><div className="section-head"><div><p className="eyebrow">Appearance</p><h2>Choose your workspace theme</h2><p>Saved to your account and applied on your next visit.</p></div></div><div className="theme-grid">{themeOptions.map((option) => <button key={option.id} className={theme === option.id ? `theme-option ${option.id} selected` : `theme-option ${option.id}`} onClick={() => onTheme(option.id)}><span className="theme-preview"><i/><i/><i/><b/></span><span><strong>{option.name}</strong><small>{option.caption}</small></span>{theme === option.id && <em><Icon name="check" size={14}/></em>}</button>)}</div></section><div className="settings-columns"><section className="card"><p className="eyebrow">Broker connection</p><div className="connection-row"><span className="broker-logo">Z</span><div><h2>Zerodha</h2><p>Demo portfolio is active. Connect a real Kite session when server credentials are configured.</p></div><a className="button secondary" href="/api/broker/zerodha/login">Connect</a></div><div className="secure-note"><Icon name="shield"/><span>Access tokens are encrypted server-side and expire at 6:00 AM the following day.</span></div></section><section className="card"><p className="eyebrow">Notifications</p><div className="toggle-list"><Toggle label="Order updates" caption="Fills, rejections, and cancellations" checked={notifications.orders} onClick={() => toggle("orders")}/><Toggle label="Risk alerts" caption="Limit warnings and kill-switch events" checked={notifications.risk} onClick={() => toggle("risk")}/><Toggle label="Weekly digest" caption="Performance and strategy summary" checked={notifications.digest} onClick={() => toggle("digest")}/></div><button className="button primary" onClick={() => showToast("Notification preferences saved")}>Save preferences</button></section></div></div>;
}

function Toggle({ label, caption, checked, onClick }: { label: string; caption: string; checked: boolean; onClick: () => void }) {
  return <button className="toggle-row" onClick={onClick} role="switch" aria-checked={checked}><span><strong>{label}</strong><small>{caption}</small></span><i className={checked ? "toggle on" : "toggle"}><b/></i></button>;
}
