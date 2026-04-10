import { useState, useEffect } from "react";
import { useThreats } from "@/hooks/use-api";
import { TacticalCard, TacticalButton, Badge } from "@/components/ui/tactical-components";
import { Bell, BellOff, CheckCheck, Trash2, AlertTriangle, Shield, Activity } from "lucide-react";
import { formatMilitaryTime, cn, formatSeverity } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";

interface Notification {
  id: string;
  type: 'threat' | 'system' | 'processing';
  title: string;
  message: string;
  severity?: string;
  timestamp: Date;
  read: boolean;
  threatId?: number;
}

const STORAGE_KEY = 'sentinel_notifications';
const SEEN_THREATS_KEY = 'sentinel_seen_threat_ids';

function loadNotifications(): Notification[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw).map((n: any) => ({ ...n, timestamp: new Date(n.timestamp) }));
  } catch { return []; }
}

function saveNotifications(notifs: Notification[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(notifs.slice(0, 200)));
}

function getSeenThreatIds(): Set<number> {
  try {
    const raw = localStorage.getItem(SEEN_THREATS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch { return new Set(); }
}

function addSeenThreatIds(ids: number[]) {
  const existing = getSeenThreatIds();
  ids.forEach(id => existing.add(id));
  localStorage.setItem(SEEN_THREATS_KEY, JSON.stringify([...existing]));
}

export default function Notifications() {
  const { data: threats } = useThreats();
  const queryClient = useQueryClient();
  const [notifications, setNotifications] = useState<Notification[]>(loadNotifications);
  const [filter, setFilter] = useState<'all' | 'unread' | 'threats' | 'system'>('all');

  // Sync threats into notifications — only NEW ones not seen before
  useEffect(() => {
    if (!threats) return;
    const seenIds = getSeenThreatIds();
    const newThreats = threats.filter(t => !seenIds.has(t.id));
    if (newThreats.length === 0) return;

    const newNotifs: Notification[] = newThreats.map(t => ({
      id: `threat-${t.id}`,
      type: 'threat' as const,
      title: `${t.severity.toUpperCase()} — ${t.type.toUpperCase()} DETECTED`,
      message: t.description,
      severity: t.severity,
      timestamp: new Date(t.createdAt),
      read: t.isInvestigated,
      threatId: t.id,
    }));

    addSeenThreatIds(newThreats.map(t => t.id));

    setNotifications(prev => {
      const existingIds = new Set(prev.map(n => n.id));
      const toAdd = newNotifs.filter(n => !existingIds.has(n.id));
      if (toAdd.length === 0) return prev;
      const merged = [...toAdd, ...prev].sort(
        (a, b) => b.timestamp.getTime() - a.timestamp.getTime()
      );
      saveNotifications(merged);
      return merged;
    });
  }, [threats]);

  // Listen for WebSocket events
  useEffect(() => {
    const handler = (e: Event) => {
      const msg = (e as CustomEvent).detail;
      if (msg?.type === 'videoProgress' && msg.payload?.status === 'complete') {
        const notif: Notification = {
          id: `proc-${Date.now()}`,
          type: 'processing',
          title: 'VIDEO PROCESSING COMPLETE',
          message: `Video ${msg.payload.videoId} analysis finished. Detections saved.`,
          timestamp: new Date(),
          read: false,
        };
        setNotifications(prev => {
          const next = [notif, ...prev];
          saveNotifications(next);
          return next;
        });
        queryClient.invalidateQueries({ queryKey: [api.videos.list.path] });
        queryClient.invalidateQueries({ queryKey: [api.threats.list.path] });
      }
      if (msg?.type === 'videoProgress' && msg.payload?.status === 'failed') {
        const notif: Notification = {
          id: `fail-${Date.now()}`,
          type: 'system',
          title: 'VIDEO PROCESSING FAILED',
          message: msg.payload.error || 'ML service unavailable.',
          severity: 'high',
          timestamp: new Date(),
          read: false,
        };
        setNotifications(prev => {
          const next = [notif, ...prev];
          saveNotifications(next);
          return next;
        });
      }
    };
    window.addEventListener('ws-message', handler);
    return () => window.removeEventListener('ws-message', handler);
  }, [queryClient]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const filtered = notifications.filter(n => {
    if (filter === 'unread') return !n.read;
    if (filter === 'threats') return n.type === 'threat';
    if (filter === 'system') return n.type !== 'threat';
    return true;
  });

  const markAllRead = () => {
    setNotifications(prev => {
      const next = prev.map(n => ({ ...n, read: true }));
      saveNotifications(next);
      return next;
    });
  };

  const markRead = (id: string) => {
    setNotifications(prev => {
      const next = prev.map(n => n.id === id ? { ...n, read: true } : n);
      saveNotifications(next);
      return next;
    });
  };

  const deleteNotif = (id: string) => {
    setNotifications(prev => {
      const next = prev.filter(n => n.id !== id);
      saveNotifications(next);
      return next;
    });
  };

  const clearAll = () => {
    if (!confirm('Clear all notifications?')) return;
    setNotifications([]);
    localStorage.removeItem(STORAGE_KEY);
  };

  const icon = (n: Notification) => {
    if (n.type === 'threat') return <AlertTriangle className={cn("w-4 h-4 shrink-0",
      n.severity === 'critical' ? 'text-destructive' :
      n.severity === 'high' ? 'text-orange-500' : 'text-yellow-500')} />;
    if (n.type === 'processing') return <Activity className="w-4 h-4 shrink-0 text-primary" />;
    return <Shield className="w-4 h-4 shrink-0 text-muted-foreground" />;
  };

  return (
    <div className="space-y-6 flex flex-col h-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-widest text-white flex items-center gap-3">
            <Bell className="w-6 h-6 text-primary" />
            Notifications
            {unreadCount > 0 && (
              <Badge variant="destructive" className="ml-1">{unreadCount} NEW</Badge>
            )}
          </h2>
          <p className="text-muted-foreground text-sm">All system events, threat alerts, and processing updates.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {unreadCount > 0 && (
            <TacticalButton size="sm" variant="outline" onClick={markAllRead}>
              <CheckCheck className="w-3 h-3 mr-1" /> Mark all read
            </TacticalButton>
          )}
          {notifications.length > 0 && (
            <TacticalButton size="sm" variant="destructive" onClick={clearAll}>
              <Trash2 className="w-3 h-3 mr-1" /> Clear all
            </TacticalButton>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 bg-card border border-border p-1 rounded-sm w-fit">
        {(['all', 'unread', 'threats', 'system'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={cn("px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors",
              filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-white")}>
            {f}
          </button>
        ))}
      </div>

      {/* List */}
      <TacticalCard className="flex-1 overflow-hidden flex flex-col p-0 border-t-4 border-t-primary">
        <div className="overflow-y-auto flex-1">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-muted-foreground">
              <BellOff className="w-10 h-10 mb-3 opacity-30" />
              <p className="text-xs uppercase tracking-widest">No notifications</p>
            </div>
          ) : filtered.map(n => (
            <div key={n.id}
              onClick={() => markRead(n.id)}
              className={cn(
                "flex items-start gap-4 px-6 py-4 border-b border-border/50 cursor-pointer transition-colors hover:bg-secondary/20",
                !n.read && "bg-primary/5 border-l-2 border-l-primary"
              )}>
              <div className="mt-0.5">{icon(n)}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className={cn("text-xs font-bold uppercase tracking-wider",
                    !n.read ? "text-white" : "text-muted-foreground")}>
                    {n.title}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {n.severity && (
                      <Badge className={formatSeverity(n.severity)}>{n.severity}</Badge>
                    )}
                    <span className="text-[10px] text-muted-foreground font-mono whitespace-nowrap">
                      {formatMilitaryTime(n.timestamp.toISOString())}
                    </span>
                    <button onClick={e => { e.stopPropagation(); deleteNotif(n.id); }}
                      className="text-muted-foreground hover:text-destructive transition-colors">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground truncate">{n.message}</p>
              </div>
              {!n.read && (
                <div className="w-2 h-2 rounded-full bg-primary shrink-0 mt-1.5" />
              )}
            </div>
          ))}
        </div>
      </TacticalCard>
    </div>
  );
}
