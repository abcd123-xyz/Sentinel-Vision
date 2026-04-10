import { useRef, useState, useEffect } from "react";
import { useRoute, Link } from "wouter";
import { useVideo, useDeleteVideo } from "@/hooks/use-api";
import { TacticalCard, TacticalButton, Badge } from "@/components/ui/tactical-components";
import { ArrowLeft, Trash2, Play, Pause, AlertTriangle, Map, Clock } from "lucide-react";
import { cn, formatSeverity } from "@/lib/utils";

const ML_W = 640, ML_H = 480;

function formatTime(s: number) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
}

export default function VideoDetail() {
  const [, params]  = useRoute("/video/:id");
  const videoId     = parseInt(params?.id || "0");
  const { data: video, isLoading } = useVideo(videoId);
  const deleteVideo = useDeleteVideo();
  const videoRef    = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying]     = useState(false);
  const [duration, setDuration]       = useState(0);
  const [tab, setTab]                 = useState<'detections' | 'timeline' | 'heatmap'>('detections');
  const [heatmap, setHeatmap]         = useState<string | null>(null);
  // Natural video dimensions (from metadata)
  const [vidW, setVidW] = useState(ML_W);
  const [vidH, setVidH] = useState(ML_H);

  const threats = video?.threats || [];
  const visibleThreats = threats.filter(t => Math.abs(t.timestamp - currentTime) < 2);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const onTime     = () => setCurrentTime(vid.currentTime);
    const onDuration = () => {
      setDuration(vid.duration || 0);
      // Capture natural video dimensions once metadata loads
      if (vid.videoWidth)  setVidW(vid.videoWidth);
      if (vid.videoHeight) setVidH(vid.videoHeight);
    };
    const onPlay     = () => setIsPlaying(true);
    const onPause    = () => setIsPlaying(false);
    vid.addEventListener('timeupdate', onTime);
    vid.addEventListener('loadedmetadata', onDuration);
    vid.addEventListener('play', onPlay);
    vid.addEventListener('pause', onPause);
    return () => {
      vid.removeEventListener('timeupdate', onTime);
      vid.removeEventListener('loadedmetadata', onDuration);
      vid.removeEventListener('play', onPlay);
      vid.removeEventListener('pause', onPause);
    };
  }, [video]);

  // Fetch heatmap when tab selected
  useEffect(() => {
    if (tab !== 'heatmap' || heatmap || !videoId) return;
    fetch(`/api/videos/${videoId}/heatmap`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => d?.heatmap && setHeatmap(d.heatmap))
      .catch(() => {});
  }, [tab, videoId, heatmap]);

  const seekTo = (t: number) => { if (videoRef.current) videoRef.current.currentTime = t; };
  const togglePlay = () => { if (videoRef.current) isPlaying ? videoRef.current.pause() : videoRef.current.play(); };

  // Build timeline from rule-based threats
  const timelineEvents = threats
    .filter(t => t.description.startsWith('[RULE:'))
    .sort((a, b) => a.timestamp - b.timestamp);

  if (isLoading) return <div className="text-primary animate-pulse font-mono">LOADING...</div>;
  if (!video) return (
    <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
      <p className="font-bold uppercase">Video not found</p>
      <Link href="/" className="text-primary text-sm mt-2 hover:underline">Back to Dashboard</Link>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Link href="/"><TacticalButton variant="ghost" size="sm"><ArrowLeft className="w-4 h-4" /> BACK</TacticalButton></Link>
          <div>
            <h2 className="text-xl font-bold uppercase tracking-widest text-white">{video.title}</h2>
            <p className="text-muted-foreground text-xs font-mono">{threats.length} detections · {video.status?.toUpperCase()}</p>
          </div>
        </div>
        <TacticalButton variant="destructive" size="sm" disabled={deleteVideo.isPending}
          onClick={() => { if (confirm('Delete this video?')) deleteVideo.mutate(videoId, { onSuccess: () => { window.location.href = '/'; } }); }}>
          <Trash2 className="w-4 h-4" /> DELETE
        </TacticalButton>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Player */}
        <TacticalCard className="lg:col-span-2 p-0 overflow-hidden">
          <div ref={containerRef} className="relative aspect-video bg-black">
            <video ref={videoRef} src={video.url} className="w-full h-full object-contain" playsInline />
            {visibleThreats.map((t, i) => {
              const box = t.boundingBox as { x:number;y:number;w:number;h:number } | null;
              if (!box) return null;
              return (
                <div key={i} className="absolute border-2 z-10 pointer-events-none transition-all"
                  style={{
                    left: `${(box.x/vidW)*100}%`, top: `${(box.y/vidH)*100}%`,
                    width: `${(box.w/vidW)*100}%`, height: `${(box.h/vidH)*100}%`,
                    borderColor: t.severity==='critical'?'#dc2626':t.severity==='high'?'#f97316':'#eab308',
                    boxShadow: `0 0 8px ${t.severity==='critical'?'rgba(220,38,38,0.7)':'rgba(249,115,22,0.5)'}`,
                  }}>
                  <span className="absolute -top-5 left-0 bg-destructive text-white text-[8px] px-1 font-bold whitespace-nowrap">
                    {t.type.toUpperCase()} {(t.confidence*100).toFixed(0)}%
                  </span>
                </div>
              );
            })}
          </div>

          {/* Controls + timeline */}
          <div className="bg-card border-t border-border/50 p-3 space-y-2">
            <div className="flex items-center gap-3">
              <button onClick={togglePlay} className="text-primary hover:text-white transition-colors">
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>
              <span className="text-xs font-mono text-muted-foreground w-24">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
              <div className="flex-1 relative h-6 cursor-pointer"
                onClick={e => { const r = e.currentTarget.getBoundingClientRect(); seekTo((e.clientX-r.left)/r.width*duration); }}>
                <div className="absolute top-2.5 left-0 right-0 h-1 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary" style={{ width: `${duration?(currentTime/duration)*100:0}%` }} />
                </div>
                {threats.map((t, i) => (
                  <div key={i}
                    className={cn("absolute top-0 w-1 h-6 cursor-pointer hover:scale-150 transition-transform",
                      t.severity==='critical'?'bg-destructive':t.severity==='high'?'bg-orange-500':'bg-yellow-500')}
                    style={{ left: `${duration?(t.timestamp/duration)*100:0}%` }}
                    title={`${t.type} @ ${formatTime(t.timestamp)}`}
                    onClick={e => { e.stopPropagation(); seekTo(t.timestamp); }} />
                ))}
              </div>
            </div>
          </div>
        </TacticalCard>

        {/* Right panel with tabs */}
        <TacticalCard className="flex flex-col max-h-[700px]">
          {/* Tabs */}
          <div className="flex border-b border-border/50 mb-3">
            {([['detections','Detections',AlertTriangle],['timeline','Timeline',Clock],['heatmap','Heatmap',Map]] as const).map(([key, label, Icon]) => (
              <button key={key} onClick={() => setTab(key as any)}
                className={cn("flex-1 flex items-center justify-center gap-1 py-2 text-[10px] font-bold uppercase transition-colors",
                  tab === key ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-white')}>
                <Icon className="w-3 h-3" />{label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* Detections tab */}
            {tab === 'detections' && (
              <div className="space-y-2">
                {threats.length === 0 && <p className="text-muted-foreground text-xs text-center mt-8">No detections.</p>}
                {threats.map(t => (
                  <div key={t.id}
                    className={cn("p-3 border border-border/50 bg-secondary/30 relative cursor-pointer hover:bg-secondary/50 transition-colors",
                      Math.abs(t.timestamp-currentTime)<2 && 'ring-1 ring-primary')}
                    onClick={() => seekTo(t.timestamp)}>
                    <div className={cn("absolute left-0 top-0 bottom-0 w-1",
                      t.severity==='critical'?'bg-destructive':t.severity==='high'?'bg-orange-600':'bg-yellow-500')} />
                    <div className="pl-2">
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-xs font-bold text-white uppercase">{t.type}</span>
                        <Badge className={formatSeverity(t.severity)}>{t.severity}</Badge>
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate">{t.description}</p>
                      <div className="flex justify-between mt-1">
                        <span className="text-[10px] bg-black px-2 py-0.5 border border-border text-primary font-mono">{(t.confidence*100).toFixed(1)}%</span>
                        <span className="text-[10px] text-muted-foreground font-mono">@ {formatTime(t.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Timeline tab */}
            {tab === 'timeline' && (
              <div className="space-y-2">
                {timelineEvents.length === 0 && (
                  <p className="text-muted-foreground text-xs text-center mt-8">No rule events recorded.</p>
                )}
                {timelineEvents.map((ev, i) => (
                  <div key={i} className="flex gap-3 cursor-pointer hover:bg-secondary/30 p-2 rounded transition-colors"
                    onClick={() => seekTo(ev.timestamp)}>
                    <div className="flex flex-col items-center">
                      <span className="text-[10px] font-mono text-primary whitespace-nowrap">{formatTime(ev.timestamp)}</span>
                      {i < timelineEvents.length-1 && <div className="w-px flex-1 bg-border/50 mt-1" />}
                    </div>
                    <div className={cn("flex-1 p-2 border text-[10px] font-mono",
                      ev.severity==='critical'?'border-destructive/50 text-destructive bg-destructive/5':
                      ev.severity==='high'?'border-orange-500/50 text-orange-400 bg-orange-500/5':
                      'border-yellow-500/50 text-yellow-400 bg-yellow-500/5')}>
                      <div className="font-bold mb-0.5">{ev.description.replace(/\[RULE:[^\]]+\] /,'')}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Heatmap tab */}
            {tab === 'heatmap' && (
              <div className="flex flex-col items-center gap-3 p-2">
                {heatmap ? (
                  <>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Activity density map</p>
                    <div className="relative w-full border border-border/50 rounded overflow-hidden bg-black">
                      {/* Show the video frame underneath */}
                      <video src={video.url} className="w-full opacity-40 object-contain" muted playsInline />
                      {/* Overlay heatmap with blend */}
                      <img
                        src={`data:image/png;base64,${heatmap}`}
                        alt="Activity heatmap"
                        className="absolute inset-0 w-full h-full object-contain mix-blend-screen opacity-80"
                      />
                    </div>
                    <div className="flex items-center gap-4 text-[10px] font-mono text-muted-foreground">
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" /> Low activity</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-green-500 inline-block" /> Medium</span>
                      <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-sm bg-red-500 inline-block" /> High activity</span>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-2 mt-8 text-center">
                    <Map className="w-10 h-10 text-muted-foreground/30" />
                    <p className="text-muted-foreground text-xs">
                      {video.status === 'complete'
                        ? 'No heatmap — video may have no tracked movement.'
                        : video.status === 'processing'
                        ? 'Video still processing...'
                        : 'Video processing failed. Start the ML service and re-upload.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </TacticalCard>
      </div>
    </div>
  );
}
