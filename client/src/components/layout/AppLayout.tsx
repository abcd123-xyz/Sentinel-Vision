import React, { useState } from "react";
import { Link, useLocation } from "wouter";
import { Activity, Shield, Video, Upload, BarChart, LogOut, Crosshair, AlertTriangle } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useWebSocket } from "@/hooks/use-websocket";
import { TacticalButton } from "@/components/ui/tactical-components";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { useThreats } from "@/hooks/use-api";

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { user, logout } = useAuth();
  const { isConnected } = useWebSocket();
  const { data: threats } = useThreats();
  
  // Get recent active alerts that are NOT investigated
  const activeAlerts = threats?.filter(t => !t.isInvestigated).slice(0, 3) || [];

  const navItems = [
    { href: "/", label: "Dashboard", icon: Activity },
    { href: "/threats", label: "Threat Log", icon: Shield },
    { href: "/upload", label: "Data Ingest", icon: Upload },
    { href: "/analytics", label: "Analytics", icon: BarChart },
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

        <div className="p-4 flex items-center justify-between text-xs font-bold border-b border-border/50 bg-background/50">
          <span className="text-muted-foreground">UPLINK STATUS</span>
          <span className={cn("flex items-center gap-2", isConnected ? "text-primary" : "text-destructive")}>
            <span className={cn("w-2 h-2 rounded-full animate-pulse", isConnected ? "bg-primary" : "bg-destructive")} />
            {isConnected ? "SECURE" : "OFFLINE"}
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          {navItems.map((item) => {
            const isActive = location === item.href;
            return (
              <Link key={item.href} href={item.href} className={cn(
                "flex items-center gap-3 px-4 py-3 rounded-sm transition-all duration-200 group border border-transparent",
                isActive ? "bg-primary/10 text-primary border-primary/30" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
              )}>
                <item.icon className={cn("w-5 h-5 transition-transform", isActive ? "scale-110" : "group-hover:scale-110")} />
                <span className="uppercase tracking-wider font-medium text-sm">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border/50">
          <div className="flex items-center gap-3 mb-4 px-2">
            <div className="w-10 h-10 rounded-sm bg-primary/20 border border-primary/30 flex items-center justify-center">
              <span className="font-bold text-primary">{user?.firstName?.[0] || 'O'}P</span>
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-bold text-foreground truncate">{user?.firstName} {user?.lastName}</p>
              <p className="text-[10px] text-primary uppercase">Active Clearance</p>
            </div>
          </div>
          <TacticalButton variant="outline" className="w-full text-xs" onClick={() => logout()}>
            <LogOut className="w-4 h-4" /> Terminate Session
          </TacticalButton>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 flex flex-col relative z-0">
        <header className="h-16 border-b border-border/50 bg-card/30 flex items-center px-6 justify-between backdrop-blur-sm">
          <div className="flex items-center gap-4 text-xs text-muted-foreground font-mono">
            <span>SYS.TIME: <span className="text-primary">{new Date().toISOString().split('T')[1].slice(0, 8)} Z</span></span>
            <span>|</span>
            <span>LAT: 28.5673° N</span>
            <span>|</span>
            <span>LONG: 77.1009° E</span>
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

      {/* LIVE ALERT FEED (Slide-in) */}
      <div className="fixed top-20 right-6 z-50 flex flex-col gap-3 w-80 pointer-events-none">
        <AnimatePresence>
          {activeAlerts.map((alert) => (
            <motion.div
              key={alert.id}
              initial={{ opacity: 0, x: 100 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 100 }}
              className={cn(
                "p-4 border backdrop-blur-md rounded-sm shadow-xl pointer-events-auto",
                alert.severity === 'critical' ? 'bg-destructive/20 border-destructive/50 glow-destructive' :
                alert.severity === 'high' ? 'bg-orange-500/20 border-orange-500/50' :
                'bg-yellow-500/20 border-yellow-500/50'
              )}
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className={cn("w-6 h-6 mt-1 animate-pulse", 
                  alert.severity === 'critical' ? 'text-destructive' : 'text-orange-500')} 
                />
                <div>
                  <h4 className="font-bold text-sm uppercase text-foreground">Threat Detected</h4>
                  <p className="text-xs text-muted-foreground mt-1">Type: <span className="text-white">{alert.type.toUpperCase()}</span></p>
                  <p className="text-xs text-muted-foreground">Confidence: <span className="text-white">{(alert.confidence * 100).toFixed(1)}%</span></p>
                  <Link href="/threats" className="text-[10px] text-primary hover:underline uppercase mt-2 inline-block">View details &gt;&gt;</Link>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
