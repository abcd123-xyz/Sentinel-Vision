import { useRef, useState, useEffect, useCallback } from "react";
import { TacticalCard, TacticalButton, Badge } from "@/components/ui/tactical-components";
import { Camera, CameraOff, AlertTriangle, Activity, Wifi, WifiOff, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMLHealth } from "@/hooks/use-api";

interface BBox { x: number; y: number; w: number; h: number }
interface Detection {
  type: string; class?: string; confidence: number;
  severity: string; timestamp: number; boundingBox?: BBox; description: string;
}
interface Track {
  track_id: number; class: string; bbox: BBox;
  center: [number, number]; frames_stationary: number; speed: number;
  trajectory: [number, number][];
}
interface Rule { rule: string; severity: string; description: string; track_id?: number }

const SEV_COLOR: Record<string, string> = {
  critical: '#dc2626', high: '#f97316', medium: '#eab308', low: '#3b82f6'
};

export default function LiveFeed() {
  const videoRef    = useRef<HTMLVideoElement>(null);
  const canvasRef   = useRef<HTMLCanvasElement>(null);
  const overlayRef  = useRef<HTMLCanvasElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef   = useRef<MediaStream | null>(null);

  const [mode, setMode]           = useState<'webcam' | 'rtsp'>('webcam');
  const [rtspUrl, setRtspUrl]     = useState('');
  const [rtspStreamId]            = useState(() => `rtsp_${Date.now()}`);
  const [isStreaming, setIsStreaming] = useState(false);
  const [detections, setDetections]  = useState<Detection[]>([]);
  const [tracks, setTracks]          = useState<Track[]>([]);
  const [rules, setRules]            = useState<Rule[]>([]);
  const [threatScore, setThreatScore] = useState(0);
  const [fps, setFps]                = useState(0);
  const [frameCount, setFrameCount]  = useState(0);
  const { data: mlHealth }           = useMLHealth();
  const mlOnline = mlHealth?.status === 'online';

  // ── Webcam start/stop ──────────────────────────────────────────────────────
  const startWebcam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      setIsStreaming(true);
    } catch (err) { console.error('Camera denied:', err); }
  }, []);

  const stopStream = useCallback(async () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    // Stop RTSP stream on server
    if (mode === 'rtsp') {
      await fetch('/api/stream/stop', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stream_id: rtspStreamId }),
      }).catch(() => {});
    }
    setIsStreaming(false);
    setDetections([]); setTracks([]); setRules([]); setThreatScore(0);
  }, [mode, rtspStreamId]);

  // ── RTSP start ─────────────────────────────────────────────────────────────
  const startRtsp = useCallback(async () => {
    if (!rtspUrl.trim()) return;
    try {
      const res = await fetch('/api/stream/start', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rtspUrl, stream_id: rtspStreamId }),
      });
      if (!res.ok) throw new Error('Failed to start RTSP stream');
      setIsStreaming(true);
    } catch (err) { console.error('RTSP start failed:', err); }
  }, [rtspUrl, rtspStreamId]);

  // ── Frame processing loop (webcam) ────────────────────────────────────────
  useEffect(() => {
    if (!isStreaming || !mlOnline || mode !== 'webcam') return;
    let fpsFrames = 0, lastFpsTs = Date.now();

    intervalRef.current = setInterval(async () => {
      const video  = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      const ctx = canvas.getContext('2d')!;
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      ctx.drawImage(video, 0, 0);

      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const fd = new FormData();
        fd.append('frame', blob, 'frame.jpg');
        fd.append('timestamp', String(Date.now() / 1000));
        fd.append('video_id', 'live_webcam');
        try {
          const res = await fetch('/api/ml/detect-frame', { method: 'POST', body: fd, credentials: 'include' });
          if (!res.ok) return;
          const data = await res.json();
          setDetections(data.detections || []);
          setTracks(data.tracks || []);
          setRules(data.rules || []);
          setThreatScore(data.threat_score || 0);
          fpsFrames++;
          setFrameCount(c => c + 1);
          const now = Date.now();
          if (now - lastFpsTs >= 1000) { setFps(fpsFrames); fpsFrames = 0; lastFpsTs = now; }
        } catch { /* ML offline */ }
      }, 'image/jpeg', 0.95);
    }, 500);

    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isStreaming, mlOnline, mode]);

  // ── RTSP polling loop ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!isStreaming || !mlOnline || mode !== 'rtsp') return;
    let fpsFrames = 0, lastFpsTs = Date.now();

    intervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/stream/latest/${rtspStreamId}`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        setDetections(data.detections || []);
        setTracks(data.tracks || []);
        setRules(data.rules || []);
        setThreatScore(data.threat_score || 0);
        fpsFrames++;
        setFrameCount(c => c + 1);
        const now = Date.now();
        if (now - lastFpsTs >= 1000) { setFps(fpsFrames); fpsFrames = 0; lastFpsTs = now; }
      } catch { /* ML offline */ }
    }, 500);

    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isStreaming, mlOnline, mode, rtspStreamId]);

  // ── Draw overlay (bounding boxes + tracking IDs + trajectories) ───────────
  useEffect(() => {
    const overlay = overlayRef.current;
    const video   = videoRef.current;
    if (!overlay || !video) return;
    const ctx = overlay.getContext('2d')!;
    overlay.width  = video.videoWidth  || 640;
    overlay.height = video.videoHeight || 480;
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    // Draw trajectories
    for (const t of tracks) {
      if (t.trajectory.length < 2) continue;
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(0,255,200,0.4)';
      ctx.lineWidth = 1;
      ctx.moveTo(t.trajectory[0][0], t.trajectory[0][1]);
      for (const pt of t.trajectory.slice(1)) ctx.lineTo(pt[0], pt[1]);
      ctx.stroke();
    }

    // Draw detection boxes
    for (const det of detections) {
      if (!det.boundingBox) continue;
      const { x, y, w, h } = det.boundingBox;
      const color = SEV_COLOR[det.severity] || '#3b82f6';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);
      const label = `${det.type.toUpperCase()} ${(det.confidence * 100).toFixed(0)}%`;
      ctx.font = 'bold 11px monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = color;
      ctx.fillRect(x, y - 18, tw + 8, 18);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x + 4, y - 5);
    }

    // Draw tracking IDs
    for (const t of tracks) {
      const { x, y, w, h } = t.bbox;
      ctx.strokeStyle = 'rgba(0,255,200,0.7)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(0,255,200,0.9)';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(`ID:${t.track_id}`, x + 2, y + 12);
      if (t.frames_stationary > 30) {
        ctx.fillStyle = '#eab308';
        ctx.fillText('LOITER', x + 2, y + 24);
      }
    }
  }, [detections, tracks]);

  const scoreColor = threatScore >= 70 ? 'text-destructive' : threatScore >= 40 ? 'text-orange-500' : 'text-primary';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-widest text-white">Live Feed</h2>
          <p className="text-muted-foreground text-sm">Real-time detection · tracking · threat scoring</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {isStreaming && (
            <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground">
              <span>FPS <span className="text-primary">{fps}</span></span>
              <span>FRAMES <span className="text-primary">{frameCount}</span></span>
              <span className={cn("font-bold text-sm", scoreColor)}>SCORE {threatScore.toFixed(0)}</span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-red-500 font-bold">LIVE</span>
              </span>
            </div>
          )}
          {/* Mode toggle */}
          <div className="flex gap-1 border border-border rounded overflow-hidden">
            {(['webcam','rtsp'] as const).map(m => (
              <button key={m} onClick={() => { if (!isStreaming) setMode(m); }}
                className={cn("px-3 py-1 text-xs font-mono uppercase transition-colors",
                  mode === m ? 'bg-primary text-black' : 'text-muted-foreground hover:text-white')}>
                {m}
              </button>
            ))}
          </div>
          {mode === 'rtsp' && !isStreaming && (
            <input value={rtspUrl} onChange={e => setRtspUrl(e.target.value)}
              placeholder="rtsp://..." className="bg-secondary border border-border text-white text-xs px-2 py-1 w-48 font-mono" />
          )}
          <TacticalButton variant={isStreaming ? 'destructive' : 'default'}
            onClick={isStreaming ? stopStream : mode === 'rtsp' ? startRtsp : startWebcam}>
            {isStreaming ? <><CameraOff className="w-4 h-4" /> STOP</> : <><Camera className="w-4 h-4" /> START</>}
          </TacticalButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Video canvas */}
        <TacticalCard className="lg:col-span-2 p-0 overflow-hidden">
          <div className="relative aspect-video bg-black flex items-center justify-center">
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-contain" muted playsInline />
            <canvas ref={canvasRef} className="hidden" />
            <canvas ref={overlayRef} className="absolute inset-0 w-full h-full object-contain pointer-events-none" />
            {!isStreaming && (
              <div className="flex flex-col items-center gap-3 text-muted-foreground z-10">
                <Camera className="w-16 h-16 opacity-20" />
                <p className="text-xs uppercase tracking-widest">Feed inactive — press START</p>
              </div>
            )}
            {isStreaming && !mlOnline && (
              <div className="absolute bottom-3 left-3 z-20 bg-yellow-500/20 border border-yellow-500/50 px-3 py-1 text-xs text-yellow-400 font-bold">
                ML OFFLINE — start Python service
              </div>
            )}
            {/* Threat score bar */}
            {isStreaming && (
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-secondary z-20">
                <div className={cn("h-full transition-all", threatScore >= 70 ? 'bg-destructive' : threatScore >= 40 ? 'bg-orange-500' : 'bg-primary')}
                  style={{ width: `${threatScore}%` }} />
              </div>
            )}
          </div>
        </TacticalCard>

        {/* Right panel: detections + rules + tracks */}
        <div className="flex flex-col gap-3 max-h-[600px]">
          {/* Rule triggers */}
          {rules.length > 0 && (
            <TacticalCard className="p-3">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-4 h-4 text-destructive" />
                <span className="text-xs font-bold uppercase text-white">Active Rules</span>
              </div>
              <div className="space-y-1">
                {rules.map((r, i) => (
                  <div key={i} className={cn("text-xs px-2 py-1 border font-mono",
                    r.severity === 'critical' ? 'border-destructive/50 text-destructive bg-destructive/10' :
                    r.severity === 'high' ? 'border-orange-500/50 text-orange-400 bg-orange-500/10' :
                    'border-yellow-500/50 text-yellow-400 bg-yellow-500/10')}>
                    {r.rule.replace(/_/g,' ')}
                  </div>
                ))}
              </div>
            </TacticalCard>
          )}

          {/* Live detections */}
          <TacticalCard className="flex flex-col flex-1 overflow-hidden">
            <div className="flex items-center gap-2 mb-3 border-b border-border/50 pb-2">
              <Activity className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold uppercase text-white">Detections</span>
              <Badge className="ml-auto">{detections.length}</Badge>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {detections.length === 0 && <p className="text-muted-foreground text-xs text-center mt-6">
                {isStreaming && mlOnline ? 'No threats in frame' : 'Waiting...'}
              </p>}
              {detections.map((d, i) => (
                <div key={i} className="p-2 border border-border/50 bg-secondary/30 relative">
                  <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: SEV_COLOR[d.severity] }} />
                  <div className="pl-2">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-white uppercase">{d.type}</span>
                      <span className="text-[10px] font-mono" style={{ color: SEV_COLOR[d.severity] }}>{d.severity}</span>
                    </div>
                    <span className="text-[10px] text-primary font-mono">CONF {(d.confidence*100).toFixed(1)}%</span>
                  </div>
                </div>
              ))}
            </div>
          </TacticalCard>

          {/* Active tracks */}
          {tracks.length > 0 && (
            <TacticalCard className="p-3">
              <div className="flex items-center gap-2 mb-2">
                <Target className="w-4 h-4 text-primary" />
                <span className="text-xs font-bold uppercase text-white">Tracks</span>
                <Badge className="ml-auto">{tracks.length}</Badge>
              </div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {tracks.map(t => (
                  <div key={t.track_id} className="flex items-center justify-between text-[10px] font-mono text-muted-foreground border-b border-border/30 pb-1">
                    <span className="text-primary">ID:{t.track_id} {t.class}</span>
                    <span>{t.frames_stationary > 30 ? '⚠ LOITER' : `${t.speed.toFixed(0)}px/f`}</span>
                  </div>
                ))}
              </div>
            </TacticalCard>
          )}
        </div>
      </div>
    </div>
  );
}
