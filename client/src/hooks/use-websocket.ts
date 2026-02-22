import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type ThreatResponse } from "@shared/routes";

interface WebSocketMessage {
  type: string;
  data: any;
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
          
          if (msg.type === "threatAlert") {
            const newThreat = msg.data as ThreatResponse;
            queryClient.setQueryData<ThreatResponse[]>([api.threats.list.path], (old) => {
              if (!old) return [newThreat];
              // Ensure no duplicates
              if (old.some(t => t.id === newThreat.id)) return old;
              return [newThreat, ...old];
            });
            // Also invalidate to be safe
            queryClient.invalidateQueries({ queryKey: [api.analytics.get.path] });
          }
          
          if (msg.type === "videoProgress") {
            const { videoId, progress, status } = msg.data;
            queryClient.setQueryData<any[]>([api.videos.list.path], (old) => {
              if (!old) return old;
              return old.map(v => v.id === videoId ? { ...v, progress, status } : v);
            });
            
            // If completed, invalidate to get the latest threats
            if (status === 'complete') {
              queryClient.invalidateQueries({ queryKey: [api.videos.get.path, videoId] });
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
