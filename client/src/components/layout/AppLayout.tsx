import React, { useState, useEffect, useRef } from "react";
import { Link, useLocation } from "wouter";
import { Activity, Shield, Upload, BarChart, LogOut, Crosshair, AlertTriangle, Command, X, Bell } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useWebSocket } from "@/hooks/use-websocket";
import { TacticalButton } from "@/components/ui/tactical-components";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { useMLHealth } from "@/hooks/use-api";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { user, logout } = useAuth();
  const { isConnected } = useWebSocket();
  const { data: mlHealth } = useMLHealth();

  // Transient alert queue — only NEW threats from WebSocket, auto-dismiss after 5s
  interface LiveAlert { id: string; type: string; severity: string; confidence: number; description: string }
  const [liveAlerts, setLiveAlerts] = useState<LiveAlert[]>([]);
  const timerRefs = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismissAlert = (id: string) => {
    clearTimeout(timerRefs.current[id]);
    delete timerRefs.current[id];
    setLiveAlerts(prev => prev.filter(a => a.id !== id));
  };

  // Listen to WebSocket for new threat/live alerts
  useEffect(() => {
    const handler = (e: Event) => {
      const msg = (e as CustomEvent).detail;
      if (msg?.type === 'threatAlert' || msg?.type === 'liveAlert') {
        const payload = msg.payload;
        const detections = msg.type === 'liveAlert'
          ? (payload?.detections || [])
          : [payload];
        detections
          .filter((d: any) => d?.severity === 'critical' || d?.severity === 'high')
          .forEach((d: any) => {
            const alertId = `${Date.now()}-${Math.random()}`;
            const alert: LiveAlert = {
              id: alertId,
              type: d.type || 'unknown',
              severity: d.severity,
              confidence: d.confidence || 0,
              description: d.description || '',
            };
            setLiveAlerts(prev => [alert, ...prev].slice(0, 4));
            timerRefs.current[alertId] = setTimeout(() => dismissAlert(alertId), 5000);
          });
      }
    };
    window.addEventListener('ws-message', handler);
    return () => window.removeEventListener('ws-message', handler);
  }, []);

  // Live UTC + local clock
  const [zuluTime, setZuluTime] = useState('');
  const [localTime, setLocalTime] = useState('');
  useEffect(() => {
    const fmt = () => {
      const now = new Date();
      const hh = String(now.getUTCHours()).padStart(2, '0');
      const mm = String(now.getUTCMinutes()).padStart(2, '0');
      const ss = String(now.getUTCSeconds()).padStart(2, '0');
      setZuluTime(`${hh}:${mm}:${ss}`);
      setLocalTime(now.toLocaleTimeString('en-IN', {
        hour12: false,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }));
    };
    fmt();
    const id = setInterval(fmt, 1000);
    return () => clearInterval(id);
  }, []);

  // Browser geolocation — no hardcoded coords
  const [coords, setCoords] = useState<{ lat: string; lon: string } | null>(null);
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const latStr = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`;
        const lonStr = `${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
        setCoords({ lat: latStr, lon: lonStr });
      },
      () => {} // permission denied — coords stays null, nothing shown
    );
  }, []);
  
  const mlOnline = mlHealth?.status === 'online';

  // Unread notification count from localStorage
  const [unreadCount, setUnreadCount] = useState(0);
  useEffect(() => {
    const count = () => {
      try {
        const raw = localStorage.getItem('sentinel_notifications');
        if (!raw) return setUnreadCount(0);
        const notifs = JSON.parse(raw);
        setUnreadCount(notifs.filter((n: any) => !n.read).length);
      } catch { setUnreadCount(0); }
    };
    count();
    const id = setInterval(count, 3000);
    return () => clearInterval(id);
  }, []);

  const navItems = [
    { href: "/", label: "Dashboard", icon: Activity },
    { href: "/command", label: "Command Center", icon: Command },
    { href: "/threats", label: "Threat Log", icon: Shield },
    { href: "/upload", label: "Data Ingest", icon: Upload },
    { href: "/analytics", label: "Analytics", icon: BarChart },
    { href: "/live", label: "Live Feed", icon: Crosshair },
    { href: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
  ];

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background relative">
      <div className="crt-overlay" />
      
      {/* SIDEBAR */}
      <aside className="w-64 border-r border-border/50 bg-card/50 flex flex-col z-10 backdrop-blur-md">
        <div className="p-6 border-b border-border/50 flex items-center gap-3">
          <Crosshair className="w-8 h-8 text-primary animate-pulse" />
          <div>
            <h1 className="font-bold text-lg tracking-widest text-primary">NSG</h1>
            <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Command Center</p>
          </div>
        </div>

        <div className="p-4 space-y-2 text-xs font-bold border-b border-border/50 bg-background/50">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">UPLINK</span>
            <span className={cn("flex items-center gap-2", isConnected ? "text-primary" : "text-destructive")}>
              <span className={cn("w-2 h-2 rounded-full animate-pulse", isConnected ? "bg-primary" : "bg-destructive")} />
              {isConnected ? "SECURE" : "OFFLINE"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">ML ENGINE</span>
            <span className={cn("flex items-center gap-2", mlOnline ? "text-emerald-400" : "text-yellow-500")}>
              <span className={cn("w-2 h-2 rounded-full", mlOnline ? "bg-emerald-400 animate-pulse" : "bg-yellow-500")} />
              {mlOnline ? "LIVE" : "SIM"}
            </span>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive = location === item.href;
            return (
              <Link key={item.href} href={item.href} className={cn(
                "flex items-center gap-3 px-4 py-2.5 rounded-sm transition-all duration-200 group border border-transparent",
                isActive ? "bg-primary/10 text-primary border-primary/30" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
              )}>
                <item.icon className={cn("w-4 h-4 transition-transform shrink-0", isActive ? "scale-110" : "group-hover:scale-110")} />
                <span className="uppercase tracking-wider font-medium text-xs flex-1">{item.label}</span>
                {'badge' in item && item.badge > 0 && (
                  <span className="bg-destructive text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border/50 shrink-0">
          <div className="flex items-center gap-2 mb-3 px-1">
            <div className="w-8 h-8 rounded-sm bg-primary/20 border border-primary/30 flex items-center justify-center shrink-0">
              <span className="font-bold text-primary text-xs">
                {(user?.username?.[0] || user?.firstName?.[0] || 'U').toUpperCase()}
              </span>
            </div>
            <div className="overflow-hidden flex-1">
              <p className="text-xs font-bold text-foreground truncate">
                {user?.username || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Operator'}
              </p>
              <p className="text-[10px] text-primary uppercase">Active Clearance</p>
            </div>
          </div>
          <TacticalButton variant="outline" className="w-full text-xs py-2" onClick={() => logout()}>
            <LogOut className="w-3 h-3 mr-1" /> Terminate Session
          </TacticalButton>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 flex flex-col relative z-0">
        <header className="h-16 border-b border-border/50 bg-card/30 flex items-center px-6 justify-between backdrop-blur-sm">
          <div className="flex items-center gap-4 text-xs text-muted-foreground font-mono">
            <span>SYS.TIME: <span className="text-primary">{zuluTime} Z</span></span>
            <span className="text-muted-foreground/40">|</span>
            <span>LOCAL: <span className="text-primary/70">{localTime}</span></span>
            {coords && (
              <>
                <span>|</span>
                <span>LAT: <span className="text-primary">{coords.lat}</span></span>
                <span>|</span>
                <span>LONG: <span className="text-primary">{coords.lon}</span></span>
              </>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-auto p-6 scroll-smooth">
          <AnimatePresence mode="wait">
            <motion.div
              key={location}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* LIVE ALERT FEED — transient, auto-dismisses after 5s */}
      <div className="fixed top-20 right-6 z-50 flex flex-col gap-3 w-80 pointer-events-none">
        <AnimatePresence>
          {liveAlerts.map((alert) => (
            <motion.div
              key={alert.id}
              initial={{ opacity: 0, x: 100 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 100 }}
              transition={{ duration: 0.3 }}
              className={cn(
                "p-4 border backdrop-blur-md rounded-sm shadow-xl pointer-events-auto relative overflow-hidden",
                alert.severity === 'critical' ? 'bg-destructive/20 border-destructive/50' :
                'bg-orange-500/20 border-orange-500/50'
              )}
            >
              {/* Auto-dismiss progress bar */}
              <motion.div
                className={cn("absolute bottom-0 left-0 h-0.5",
                  alert.severity === 'critical' ? 'bg-destructive' : 'bg-orange-500')}
                initial={{ width: '100%' }}
                animate={{ width: '0%' }}
                transition={{ duration: 5, ease: 'linear' }}
              />
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <AlertTriangle className={cn("w-5 h-5 mt-0.5 animate-pulse shrink-0",
                    alert.severity === 'critical' ? 'text-destructive' : 'text-orange-500')} />
                  <div>
                    <h4 className="font-bold text-xs uppercase text-foreground tracking-widest">
                      {alert.severity.toUpperCase()} — {alert.type.toUpperCase()}
                    </h4>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      Conf: {(alert.confidence * 100).toFixed(1)}%
                    </p>
                    {alert.description && (
                      <p className="text-[10px] text-muted-foreground truncate max-w-[180px]">{alert.description}</p>
                    )}
                    <Link href="/threats" className="text-[10px] text-primary hover:underline uppercase mt-1 inline-block">
                      View details →
                    </Link>
                  </div>
                </div>
                <button
                  onClick={() => dismissAlert(alert.id)}
                  className="text-muted-foreground hover:text-white transition-colors shrink-0 mt-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
