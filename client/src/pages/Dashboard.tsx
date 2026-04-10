import { useState } from "react";
import { Link } from "wouter";
import { useVideos, useThreats } from "@/hooks/use-api";
import { TacticalCard, Badge, TacticalButton } from "@/components/ui/tactical-components";
import { Video as VideoIcon, AlertTriangle, ShieldCheck, Activity, ExternalLink } from "lucide-react";
import { formatMilitaryTime, cn, formatSeverity } from "@/lib/utils";

// Standard ML inference resolution for bounding box percentage conversion
const ML_FRAME_WIDTH = 640;
const ML_FRAME_HEIGHT = 480;

function toBBoxPercent(box: { x: number; y: number; w: number; h: number }) {
  return {
    left: `${(box.x / ML_FRAME_WIDTH) * 100}%`,
    top: `${(box.y / ML_FRAME_HEIGHT) * 100}%`,
    width: `${(box.w / ML_FRAME_WIDTH) * 100}%`,
    height: `${(box.h / ML_FRAME_HEIGHT) * 100}%`,
  };
}

export default function Dashboard() {
  const { data: videos, isLoading: loadingVids } = useVideos();
  const { data: threats, isLoading: loadingThreats } = useThreats();
  const [expandedVideo, setExpandedVideo] = useState<number | null>(null);

  if (loadingVids || loadingThreats) {
    return <div className="text-primary animate-pulse flex items-center gap-2"><Activity /> CALIBRATING SENSORS...</div>;
  }

  const activeThreatsCount = threats?.filter(t => !t.isInvestigated).length || 0;
  const processedVideos = videos?.filter(v => v.status === 'complete').length || 0;

  return (
    <div className="space-y-6 h-full flex flex-col">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-widest text-white">Live Operations</h2>
          <p className="text-muted-foreground text-sm">Real-time surveillance matrix</p>
        </div>
        <div className="flex gap-4">
          <TacticalCard className="py-2 px-6 flex flex-col items-end">
            <span className="text-[10px] text-muted-foreground uppercase">Active Threats</span>
            <span className={cn("text-2xl font-black", activeThreatsCount > 0 ? "text-destructive" : "text-primary")}>
              {activeThreatsCount}
            </span>
          </TacticalCard>
          <TacticalCard className="py-2 px-6 flex flex-col items-end">
            <span className="text-[10px] text-muted-foreground uppercase">Nodes Online</span>
            <span className="text-2xl font-black text-primary">{videos?.length || 0}</span>
          </TacticalCard>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1">
        {/* Video Wall */}
        <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 auto-rows-max">
          {(!videos || videos.length === 0) && (
            <div className="col-span-full h-64 border border-dashed border-border flex items-center justify-center text-muted-foreground">
              NO VIDEO FEEDS AVAILABLE. INGEST DATA TO COMMENCE.
            </div>
          )}
          {videos?.slice(0, 6).map((video) => (
            <TacticalCard key={video.id} className="p-0 overflow-hidden relative group aspect-video bg-black flex items-center justify-center">
              {video.status === 'processing' ? (
                <div className="text-center w-full p-4">
                  <Activity className="w-8 h-8 text-primary mx-auto mb-2 animate-pulse" />
                  <p className="text-xs text-primary mb-2">ANALYZING FRAMES</p>
                  <div className="w-full h-1 bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${video.progress}%` }} />
                  </div>
                </div>
              ) : video.status === 'pending' ? (
                <div className="text-muted-foreground text-sm">QUEUED...</div>
              ) : (
              <>
                  {/* Real video preview */}
                  <video
                    src={video.url}
                    className="absolute inset-0 w-full h-full object-cover opacity-60"
                    muted
                    loop
                    playsInline
                    onMouseEnter={(e) => e.currentTarget.play()}
                    onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                    onError={(e) => { (e.currentTarget as HTMLVideoElement).style.display = 'none'; }}
                  />
                  {/* Fallback if video can't load */}
                  <div className="absolute inset-0 bg-gradient-to-br from-black/80 to-black/40 -z-0" />
                  <div className="absolute inset-0 border border-primary/20 pointer-events-none" />
                  
                  {/* Real bounding boxes from ML detections */}
                  {(() => {
                    const videoThreats = threats?.filter(t => t.videoId === video.id && !t.isInvestigated) || [];
                    return videoThreats.slice(0, 5).map((threat, idx) => {
                      const box = threat.boundingBox as { x: number; y: number; w: number; h: number } | null;
                      const pos = box ? toBBoxPercent(box) : { left: '35%', top: '25%', width: '30%', height: '50%' };
                      return (
                        <div 
                          key={idx} 
                          className={cn("absolute border-2 shadow-[0_0_10px_rgba(220,38,38,0.8)] z-10 transition-all")}
                          style={{
                            ...pos,
                            borderColor: threat.severity === 'critical' ? '#dc2626' : threat.severity === 'high' ? '#f97316' : '#eab308'
                          }}
                        >
                          <span className="absolute -top-5 left-0 bg-destructive text-white text-[8px] px-1 font-bold whitespace-nowrap">
                            {threat.type.toUpperCase()} {(threat.confidence * 100).toFixed(0)}%
                          </span>
                        </div>
                      );
                    });
                  })()}

                  <div className="absolute top-2 left-2 flex gap-2 z-20">
                    {(() => {
                      const videoThreatCount = threats?.filter(t => t.videoId === video.id && !t.isInvestigated).length || 0;
                      return (
                        <Badge variant={videoThreatCount > 0 ? 'destructive' : 'default'}>
                          {video.title}
                        </Badge>
                      );
                    })()}
                  </div>
                  <div className="absolute top-2 right-2 flex items-center gap-1 z-20">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-[10px] text-red-500 font-bold tracking-widest">REC</span>
                  </div>
                  <Link href={`/video/${video.id}`} className="absolute bottom-2 right-2 bg-black/50 p-1 hover:bg-primary/50 transition-colors z-20 text-white rounded">
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                </>
              )}
            </TacticalCard>
          ))}
        </div>

        {/* Live Threat Log */}
        <TacticalCard className="h-full max-h-[800px] flex flex-col">
          <div className="flex items-center gap-2 mb-4 border-b border-border/50 pb-2">
            <AlertTriangle className="w-5 h-5 text-warning" />
            <h3 className="font-bold text-sm uppercase text-white">Latest Detections</h3>
          </div>
          
          <div className="flex-1 overflow-y-auto space-y-3 pr-2">
            {(!threats || threats.length === 0) && (
              <p className="text-muted-foreground text-xs text-center mt-10 flex flex-col items-center">
                <ShieldCheck className="w-8 h-8 mb-2 opacity-50" />
                SECTOR CLEAR. NO THREATS DETECTED.
              </p>
            )}
            
            {threats?.filter(t => !t.isInvestigated).slice(0, 10).map(threat => (
              <div key={threat.id} className="p-3 border border-border/50 bg-secondary/30 hover:bg-secondary/50 transition-colors group relative">
                <div className={cn("absolute left-0 top-0 bottom-0 w-1", 
                  threat.severity === 'critical' ? 'bg-destructive' :
                  threat.severity === 'high' ? 'bg-orange-600' :
                  'bg-yellow-500'
                )} />
                <div className="flex justify-between items-start mb-2 pl-2">
                  <Badge className={formatSeverity(threat.severity)}>{threat.severity}</Badge>
                  <span className="text-[10px] text-muted-foreground font-mono">{formatMilitaryTime(threat.createdAt)}</span>
                </div>
                <div className="pl-2">
                  <p className="text-sm font-bold text-white uppercase">{threat.type} DETECTED</p>
                  <p className="text-xs text-muted-foreground mt-1 truncate">{threat.description}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-[10px] bg-black px-2 py-1 border border-border text-primary font-mono">
                      CONF: {(threat.confidence * 100).toFixed(1)}%
                    </span>
                    <span className="text-[10px] text-muted-foreground uppercase">SRC: {threat.video?.title || "UNKNOWN SOURCE"}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </TacticalCard>
      </div>
    </div>
  );
}
