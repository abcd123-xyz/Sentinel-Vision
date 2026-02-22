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
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("video", file);
      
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
    mutationFn: async ({ id, isInvestigated }: { id: number, isInvestigated: boolean }) => {
      const url = buildUrl(api.threats.investigate.path, { id });
      const res = await fetch(url, {
        method: api.threats.investigate.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isInvestigated }),
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to update threat");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.threats.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.videos.list.path] }); // Invalidate videos too if threats nested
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
