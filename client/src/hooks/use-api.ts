import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl, type VideoResponse, type ThreatResponse } from "@shared/routes";

// --- VIDEOS ---
export function useVideos() {
  return useQuery({
    queryKey: [api.videos.list.path],
    queryFn: async () => {
      const res = await fetch(api.videos.list.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch videos");
      return res.json() as Promise<any[]>; // Bypass exact zod parsing on client due to custom schema complexities, rely on types
    },
  });
}

export function useVideo(id: number) {
  return useQuery({
    queryKey: [api.videos.get.path, id],
    queryFn: async () => {
      const url = buildUrl(api.videos.get.path, { id });
      const res = await fetch(url, { credentials: "include" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to fetch video");
      return res.json() as Promise<VideoResponse>;
    },
    enabled: !!id,
  });
}

export function useUploadVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: File | FormData) => {
      const formData = input instanceof FormData ? input : (() => {
        const fd = new FormData();
        fd.append("video", input);
        return fd;
      })();
      
      const res = await fetch(api.videos.upload.path, {
        method: api.videos.upload.method,
        body: formData,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to upload video");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.videos.list.path] });
    },
  });
}

// --- THREATS ---
export function useThreats() {
  return useQuery({
    queryKey: [api.threats.list.path],
    queryFn: async () => {
      const res = await fetch(api.threats.list.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch threats");
      return res.json() as Promise<ThreatResponse[]>;
    },
  });
}

export function useInvestigateThreat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, isInvestigated, isFalsePositive }: { id: number, isInvestigated: boolean, isFalsePositive?: boolean }) => {
      const url = buildUrl(api.threats.investigate.path, { id });
      const res = await fetch(url, {
        method: api.threats.investigate.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isInvestigated, isFalsePositive }),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to update threat");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.threats.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.videos.list.path] });
    },
  });
}

// --- ANALYTICS ---
export function useAnalytics() {
  return useQuery({
    queryKey: [api.analytics.get.path],
    queryFn: async () => {
      const res = await fetch(api.analytics.get.path, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch analytics");
      return res.json() as Promise<{
        threatsOverTime: { date: string, count: number }[],
        threatTypes: { type: string, count: number }[],
        severityBreakdown: { severity: string, count: number }[]
      }>;
    },
  });
}

// --- ML HEALTH ---
export function useMLHealth() {
  return useQuery({
    queryKey: ["/api/ml/health"],
    queryFn: async () => {
      const res = await fetch("/api/ml/health", { credentials: "include" });
      if (!res.ok) return { status: 'offline', mode: 'simulation' };
      return res.json() as Promise<{ status: string; mode: string }>;
    },
    refetchInterval: 15000, // Poll every 15s
    retry: false,
  });
}

// --- DELETE THREAT ---
export function useDeleteThreat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/threats/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete threat");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.threats.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.analytics.get.path] });
    },
  });
}
export function useDeleteVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/videos/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete video");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.videos.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.threats.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.analytics.get.path] });
    },
  });
}

// --- WATCHLIST ---
export function useWatchlist() {
  return useQuery({
    queryKey: ["/api/watchlist"],
    queryFn: async () => {
      const res = await fetch("/api/watchlist", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch watchlist");
      return res.json() as Promise<any[]>;
    },
  });
}

export function useAddWatchlistEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (formData: FormData) => {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to add watchlist entry");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] }),
  });
}

export function useUpdateWatchlistEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Record<string, any> }) => {
      const res = await fetch(`/api/watchlist/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to update watchlist entry");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] }),
  });
}

export function useDeleteWatchlistEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/watchlist/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete watchlist entry");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] }),
  });
}

// --- RESTRICTED ZONES ---
export function useZones() {
  return useQuery({
    queryKey: ["/api/zones"],
    queryFn: async () => {
      const res = await fetch("/api/zones", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch zones");
      return res.json() as Promise<any[]>;
    },
  });
}

export function useAddZone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (zone: { name: string; coordinates: number[][]; threatLevel: string; description?: string }) => {
      const res = await fetch("/api/zones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(zone),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to add zone");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/zones"] }),
  });
}

export function useUpdateZone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Record<string, any> }) => {
      const res = await fetch(`/api/zones/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to update zone");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/zones"] }),
  });
}

export function useDeleteZone() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/zones/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete zone");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/zones"] }),
  });
}

// --- INCIDENTS ---
export function useIncidents(filters?: { status?: string; severity?: string }) {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.severity) params.set("severity", filters.severity);
  const qs = params.toString();

  return useQuery({
    queryKey: ["/api/incidents", filters],
    queryFn: async () => {
      const res = await fetch(`/api/incidents${qs ? `?${qs}` : ""}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch incidents");
      return res.json() as Promise<any[]>;
    },
  });
}

export function useCreateIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (incident: { title: string; description: string; severity: string; assignedTo?: string; relatedThreats?: number[] }) => {
      const res = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(incident),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to create incident");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/incidents"] }),
  });
}

export function useUpdateIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Record<string, any> }) => {
      const res = await fetch(`/api/incidents/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to update incident");
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/incidents"] }),
  });
}

// --- SYSTEM STATUS ---
export function useSystemStatus() {
  return useQuery({
    queryKey: ["/api/system/status"],
    queryFn: async () => {
      const res = await fetch("/api/system/status", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch system status");
      return res.json() as Promise<{
        activeVideos: number;
        totalThreats: number;
        criticalThreats: number;
        mlServiceStatus: "online" | "offline";
        voiceAssistantActive: boolean;
        watchlistSize: number;
        systemHealth: { cpu: number; memory: number; disk: number };
        lastUpdate: string;
      }>;
    },
    refetchInterval: 10000,
  });
}

// --- VIDEO HEATMAP ---
export function useVideoHeatmap(videoId: number) {
  return useQuery({
    queryKey: [`/api/videos/${videoId}/heatmap`],
    queryFn: async () => {
      const res = await fetch(`/api/videos/${videoId}/heatmap`, { credentials: 'include' });
      if (!res.ok) return null;
      return res.json() as Promise<{ heatmap: string } | null>;
    },
    enabled: !!videoId,
    retry: false,
  });
}
