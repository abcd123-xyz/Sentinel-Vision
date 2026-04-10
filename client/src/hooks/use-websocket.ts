import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type ThreatResponse } from "@shared/routes";
import { toast } from "@/hooks/use-toast";

interface WebSocketMessage {
  type: string;
  payload: any;
}

// Audio alarm for critical/high threats
function playAlertSound(severity: string) {
  try {
    const ctx = new AudioContext();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);

    if (severity === 'critical') {
      oscillator.frequency.value = 880;
      gain.gain.value = 0.3;
      oscillator.start();
      // Double beep for critical
      setTimeout(() => { gain.gain.value = 0; }, 150);
      setTimeout(() => { gain.gain.value = 0.3; }, 250);
      setTimeout(() => { oscillator.stop(); ctx.close(); }, 400);
    } else {
      oscillator.frequency.value = 660;
      gain.gain.value = 0.2;
      oscillator.start();
      setTimeout(() => { oscillator.stop(); ctx.close(); }, 200);
    }
  } catch {
    // Audio not supported, silently ignore
  }
}

export function useWebSocket() {
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    
    const connect = () => {
      wsRef.current = new WebSocket(wsUrl);

      wsRef.current.onopen = () => {
        setIsConnected(true);
        console.log("[WS] Connected to Tactical Uplink");
      };

      wsRef.current.onclose = () => {
        setIsConnected(false);
        console.log("[WS] Connection lost. Reconnecting in 3s...");
        setTimeout(connect, 3000);
      };

      wsRef.current.onmessage = (event) => {
        try {
          const msg: WebSocketMessage = JSON.parse(event.data);

          // Broadcast to any listeners (e.g. AppLayout alert panel)
          window.dispatchEvent(new CustomEvent('ws-message', { detail: msg }));
          
          if (msg.type === "threatAlert") {
            const newThreat = msg.payload as ThreatResponse;
            queryClient.setQueryData<ThreatResponse[]>([api.threats.list.path], (old) => {
              if (!old) return [newThreat];
              if (old.some(t => t.id === newThreat.id)) return old;
              return [newThreat, ...old];
            });
            queryClient.invalidateQueries({ queryKey: [api.analytics.get.path] });

            // Real-time toast notification
            const severity = (newThreat as any).severity || 'medium';
            toast({
              title: `THREAT DETECTED: ${(newThreat as any).type?.toUpperCase() || 'UNKNOWN'}`,
              description: (newThreat as any).description || 'New threat identified by ML pipeline',
              variant: severity === 'critical' || severity === 'high' ? 'destructive' : 'default',
            });

            // Audio alarm for high/critical
            if (severity === 'critical' || severity === 'high') {
              playAlertSound(severity);
            }
          }
          
          if (msg.type === "liveAlert") {
            const severity = msg.payload?.detections?.[0]?.severity || 'medium';
            if (severity === 'critical' || severity === 'high') {
              playAlertSound(severity);
              toast({
                title: `LIVE ALERT: ${msg.payload?.rules?.[0]?.rule?.replace(/_/g,' ') || 'THREAT DETECTED'}`,
                description: msg.payload?.rules?.[0]?.description || 'High-severity detection on live feed',
                variant: 'destructive',
              });
            }
          }

          if (msg.type === "videoProgress") {
            const { videoId, progress, status } = msg.payload;
            queryClient.setQueryData<any[]>([api.videos.list.path], (old) => {
              if (!old) return old;
              return old.map(v => v.id === videoId ? { ...v, progress, status } : v);
            });
            
            if (status === 'complete') {
              queryClient.invalidateQueries({ queryKey: [api.videos.get.path, videoId] });
              toast({
                title: 'VIDEO PROCESSING COMPLETE',
                description: `Video ${videoId} analysis finished. Check threats page.`,
              });
            }
            if (status === 'failed') {
              toast({
                title: 'VIDEO PROCESSING FAILED',
                description: msg.payload.error || 'ML service unavailable. Start: cd ml-service && python app.py',
                variant: 'destructive',
              });
            }
          }

          if (msg.type === 'voiceAction') {
            const { action, payload } = msg.payload;
            if (action === 'navigate' && payload?.path) {
              // Store tab hint if provided, then navigate
              if (payload.tab) {
                sessionStorage.setItem('voice_nav_tab', payload.tab);
              }
              window.location.href = payload.path;
            }
            if (action === 'emergency') {
              toast({
                title: '🚨 EMERGENCY PROTOCOL ACTIVATED',
                description: payload?.message || 'Voice command triggered emergency protocol.',
                variant: 'destructive',
              });
              playAlertSound('critical');
              document.body.style.outline = '4px solid #dc2626';
              setTimeout(() => { document.body.style.outline = ''; }, 3000);
            }
            if (action === 'alert') {
              toast({
                title: '⚠ MANUAL ALERT RAISED',
                description: payload?.message || 'Voice command triggered manual alert.',
                variant: 'destructive',
              });
              playAlertSound('high');
            }
          }
        } catch (err) {
          console.error("[WS] Parse error", err);
        }
      };
    };

    connect();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [queryClient]);

  return { isConnected };
}
