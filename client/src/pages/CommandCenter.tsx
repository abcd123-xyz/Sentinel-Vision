import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useWebSocket } from '@/hooks/use-websocket';
import {
  useThreats, useVideos, useSystemStatus,
  useWatchlist, useAddWatchlistEntry, useUpdateWatchlistEntry, useDeleteWatchlistEntry,
  useZones, useAddZone, useUpdateZone, useDeleteZone,
  useIncidents, useCreateIncident, useUpdateIncident,
} from '@/hooks/use-api';
import {
  AlertTriangle, Shield, Eye, Mic, MicOff, Users, MapPin,
  Plus, Trash2, Edit, CheckCircle, XCircle, Clock,
} from 'lucide-react';

// ─── helpers ────────────────────────────────────────────────────────────────

const SEVERITY_COLORS: Record<string, string> = {
  critical: 'bg-red-500',
  high: 'bg-orange-500',
  medium: 'bg-yellow-500',
  low: 'bg-blue-500',
};

const SEVERITY_BORDER: Record<string, string> = {
  critical: 'border-l-red-500',
  high: 'border-l-orange-500',
  medium: 'border-l-yellow-500',
  low: 'border-l-blue-500',
};

const STATUS_ICON: Record<string, React.ReactNode> = {
  open: <Clock className="h-4 w-4 text-yellow-500" />,
  investigating: <Eye className="h-4 w-4 text-blue-500" />,
  resolved: <CheckCircle className="h-4 w-4 text-green-500" />,
  closed: <XCircle className="h-4 w-4 text-gray-500" />,
};

// ─── CommandCenter ───────────────────────────────────────────────────────────

export function CommandCenter() {
  const [voiceAssistantEnabled, setVoiceAssistantEnabled] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string>('');

  // Read tab hint from voice navigation
  const [activeTab, setActiveTab] = useState(() => {
    const hint = sessionStorage.getItem('voice_nav_tab');
    if (hint) { sessionStorage.removeItem('voice_nav_tab'); return hint; }
    return 'alerts';
  });

  const { data: threats } = useThreats();
  const { data: videos } = useVideos();
  const { data: systemStatus } = useSystemStatus();
  const { isConnected } = useWebSocket();

  const activeAlerts = (threats ?? [])
    .filter((t: any) => !t.isInvestigated)
    .slice(0, 10);

  const toggleVoiceAssistant = async () => {
    try {
      const endpoint = voiceAssistantEnabled ? '/api/voice/stop' : '/api/voice/start';
      const res = await fetch(endpoint, { method: 'POST', credentials: 'include' });
      if (res.ok) {
        setVoiceAssistantEnabled(v => !v);
        setVoiceStatus(voiceAssistantEnabled ? 'Voice assistant stopped.' : 'Voice assistant active — listening...');
        setTimeout(() => setVoiceStatus(''), 4000);
      }
    } catch {
      setVoiceStatus('Voice assistant unavailable (ML service offline)');
      setTimeout(() => setVoiceStatus(''), 4000);
    }
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="text-3xl font-bold">NSG Command Center</h1>
        <div className="flex items-center gap-3 flex-wrap">
          <Button
            onClick={toggleVoiceAssistant}
            variant={voiceAssistantEnabled ? 'default' : 'outline'}
            className="flex items-center gap-2"
          >
            {voiceAssistantEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            Voice Assistant
          </Button>
          <Badge variant={systemStatus?.mlServiceStatus === 'online' ? 'default' : 'destructive'}>
            ML: {systemStatus?.mlServiceStatus ?? 'checking…'}
          </Badge>
          <Badge variant={isConnected ? 'default' : 'destructive'}>
            WS: {isConnected ? 'live' : 'offline'}
          </Badge>
        </div>
      </div>

      {voiceStatus && (
        <div className={`flex items-center gap-2 px-4 py-2 rounded border text-sm ${voiceAssistantEnabled ? 'border-green-500/40 bg-green-500/10 text-green-400' : 'border-border bg-secondary/30 text-muted-foreground'}`}>
          {voiceAssistantEnabled && <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />}
          {voiceStatus}
        </div>
      )}

      {/* Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Active Videos', value: systemStatus?.activeVideos ?? 0, icon: <Eye className="h-4 w-4 text-muted-foreground" /> },
          { label: 'Total Threats', value: systemStatus?.totalThreats ?? 0, icon: <Shield className="h-4 w-4 text-muted-foreground" /> },
          { label: 'Critical', value: systemStatus?.criticalThreats ?? 0, icon: <AlertTriangle className="h-4 w-4 text-red-500" />, red: true },
          { label: 'Watchlist', value: systemStatus?.watchlistSize ?? 0, icon: <Users className="h-4 w-4 text-muted-foreground" /> },
        ].map(({ label, value, icon, red }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">{label}</CardTitle>
              {icon}
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${red ? 'text-red-600' : ''}`}>{value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="alerts">Live Alerts</TabsTrigger>
          <TabsTrigger value="threats">Threat Analysis</TabsTrigger>
          <TabsTrigger value="incidents">Incidents</TabsTrigger>
          <TabsTrigger value="watchlist">Watchlist</TabsTrigger>
          <TabsTrigger value="zones">Restricted Zones</TabsTrigger>
        </TabsList>

        <TabsContent value="alerts">
          <LiveAlertsPanel alerts={activeAlerts} />
        </TabsContent>

        <TabsContent value="threats">
          <ThreatAnalysisPanel threats={threats ?? []} />
        </TabsContent>

        <TabsContent value="incidents">
          <IncidentsPanel />
        </TabsContent>

        <TabsContent value="watchlist">
          <WatchlistPanel />
        </TabsContent>

        <TabsContent value="zones">
          <RestrictedZonesPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Live Alerts ─────────────────────────────────────────────────────────────

function LiveAlertsPanel({ alerts }: { alerts: any[] }) {
  return (
    <Card>
      <CardHeader><CardTitle>Real-Time Threat Alerts</CardTitle></CardHeader>
      <CardContent>
        <div className="space-y-3">
          {alerts.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">No active alerts</p>
          ) : alerts.map((alert: any) => (
            <Alert key={alert.id} className={`border-l-4 ${SEVERITY_BORDER[alert.severity] ?? ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <AlertDescription className="font-medium">{alert.description}</AlertDescription>
                  <div className="flex flex-wrap gap-4 mt-1 text-xs text-muted-foreground">
                    <span>Type: {alert.type}</span>
                    <span>Confidence: {(alert.confidence * 100).toFixed(1)}%</span>
                    {alert.video?.title && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3" />{alert.video.title}
                      </span>
                    )}
                  </div>
                </div>
                <Badge className={SEVERITY_COLORS[alert.severity]}>{alert.severity.toUpperCase()}</Badge>
              </div>
            </Alert>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Threat Analysis ──────────────────────────────────────────────────────────

function ThreatAnalysisPanel({ threats }: { threats: any[] }) {
  const byType = threats.reduce((acc: Record<string, number>, t: any) => {
    acc[t.type] = (acc[t.type] ?? 0) + 1;
    return acc;
  }, {});

  const bySeverity = threats.reduce((acc: Record<string, number>, t: any) => {
    acc[t.severity] = (acc[t.severity] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>By Type</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Object.entries(byType).map(([type, count]) => (
              <div key={type} className="text-center p-4 border rounded-lg">
                <div className="text-2xl font-bold">{count as number}</div>
                <div className="text-sm text-muted-foreground capitalize">{type}</div>
              </div>
            ))}
            {Object.keys(byType).length === 0 && (
              <p className="col-span-4 text-muted-foreground text-center py-4">No threat data</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>By Severity</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {(['critical', 'high', 'medium', 'low'] as const).map(sev => (
              <div key={sev} className="text-center p-4 border rounded-lg">
                <div className={`text-2xl font-bold ${sev === 'critical' ? 'text-red-600' : sev === 'high' ? 'text-orange-500' : ''}`}>
                  {bySeverity[sev] ?? 0}
                </div>
                <div className="text-sm text-muted-foreground capitalize">{sev}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Incidents ────────────────────────────────────────────────────────────────

function IncidentsPanel() {
  const { data: incidents, isLoading } = useIncidents();
  const createIncident = useCreateIncident();
  const updateIncident = useUpdateIncident();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', severity: 'medium', assignedTo: '' });

  const handleCreate = async () => {
    if (!form.title || !form.description) return;
    await createIncident.mutateAsync({
      title: form.title,
      description: form.description,
      severity: form.severity,
      assignedTo: form.assignedTo || undefined,
    });
    setForm({ title: '', description: '', severity: 'medium', assignedTo: '' });
    setOpen(false);
  };

  const handleStatusChange = (id: number, status: string) => {
    updateIncident.mutate({ id, updates: { status } });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Incident Management</CardTitle>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" />New Incident</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Incident</DialogTitle></DialogHeader>
            <div className="space-y-3 mt-2">
              <div>
                <Label>Title</Label>
                <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Incident title" />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Describe the incident" />
              </div>
              <div>
                <Label>Severity</Label>
                <Select value={form.severity} onValueChange={v => setForm(f => ({ ...f, severity: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['low', 'medium', 'high', 'critical'].map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Assigned To (optional)</Label>
                <Input value={form.assignedTo} onChange={e => setForm(f => ({ ...f, assignedTo: e.target.value }))} placeholder="Username" />
              </div>
              <Button onClick={handleCreate} disabled={createIncident.isPending} className="w-full">
                {createIncident.isPending ? 'Creating…' : 'Create Incident'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-muted-foreground text-center py-8">Loading…</p>
        ) : (incidents ?? []).length === 0 ? (
          <p className="text-muted-foreground text-center py-8">No incidents recorded</p>
        ) : (
          <div className="space-y-3">
            {(incidents ?? []).map((inc: any) => (
              <div key={inc.id} className={`p-4 border rounded-lg border-l-4 ${SEVERITY_BORDER[inc.severity] ?? ''}`}>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    {STATUS_ICON[inc.status]}
                    <span className="font-semibold">{inc.title}</span>
                    <Badge className={SEVERITY_COLORS[inc.severity]}>{inc.severity}</Badge>
                  </div>
                  <Select value={inc.status} onValueChange={v => handleStatusChange(inc.id, v)}>
                    <SelectTrigger className="w-36 h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['open', 'investigating', 'resolved', 'closed'].map(s => (
                        <SelectItem key={s} value={s}>{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{inc.description}</p>
                <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
                  {inc.assignedTo && <span>Assigned: {inc.assignedTo}</span>}
                  <span>Created: {new Date(inc.createdAt).toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Watchlist ────────────────────────────────────────────────────────────────

function WatchlistPanel() {
  const { data: watchlist, isLoading } = useWatchlist();
  const addEntry = useAddWatchlistEntry();
  const updateEntry = useUpdateWatchlistEntry();
  const deleteEntry = useDeleteWatchlistEntry();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', alias: '', threatLevel: 'medium', notes: '' });
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const handleAdd = async () => {
    if (!form.name) return;
    const fd = new FormData();
    fd.append('name', form.name);
    fd.append('alias', form.alias);
    fd.append('threatLevel', form.threatLevel);
    fd.append('notes', form.notes);
    if (photoFile) fd.append('photo', photoFile);
    await addEntry.mutateAsync(fd);
    setForm({ name: '', alias: '', threatLevel: 'medium', notes: '' });
    setPhotoFile(null);
    setOpen(false);
  };

  const toggleActive = (entry: any) => {
    updateEntry.mutate({ id: entry.id, updates: { isActive: !entry.isActive } });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Watchlist Management</CardTitle>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" />Add Person</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Add to Watchlist</DialogTitle></DialogHeader>
            <div className="space-y-3 mt-2">
              <div>
                <Label>Full Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Full name" />
              </div>
              <div>
                <Label>Alias (optional)</Label>
                <Input value={form.alias} onChange={e => setForm(f => ({ ...f, alias: e.target.value }))} placeholder="Known alias" />
              </div>
              <div>
                <Label>Threat Level</Label>
                <Select value={form.threatLevel} onValueChange={v => setForm(f => ({ ...f, threatLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['low', 'medium', 'high', 'critical'].map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Notes</Label>
                <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Additional notes" />
              </div>
              <div>
                <Label>Photo (for facial recognition)</Label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={e => setPhotoFile(e.target.files?.[0] || null)}
                  className="w-full text-sm text-muted-foreground file:mr-3 file:py-1 file:px-3 file:border file:border-border file:bg-secondary file:text-white file:text-xs file:cursor-pointer"
                />
                {photoFile && <p className="text-xs text-primary mt-1">{photoFile.name}</p>}
              </div>
              <Button onClick={handleAdd} disabled={addEntry.isPending} className="w-full">
                {addEntry.isPending ? 'Adding…' : 'Add to Watchlist'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-muted-foreground text-center py-8">Loading…</p>
        ) : (watchlist ?? []).length === 0 ? (
          <p className="text-muted-foreground text-center py-8">No persons on watchlist</p>
        ) : (
          <div className="space-y-3">
            {(watchlist ?? []).map((entry: any) => (
              <div key={entry.id} className={`p-4 border rounded-lg flex items-start justify-between gap-2 ${!entry.isActive ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-3">
                  {entry.photo ? (
                    <img src={entry.photo} alt={entry.name} className="w-10 h-10 rounded-full object-cover border border-border" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-lg font-bold">
                      {entry.name[0].toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{entry.name}</span>
                      {entry.alias && <span className="text-xs text-muted-foreground">({entry.alias})</span>}
                      <Badge className={SEVERITY_COLORS[entry.threatLevel]}>{entry.threatLevel}</Badge>
                    </div>
                    {entry.notes && <p className="text-xs text-muted-foreground mt-0.5">{entry.notes}</p>}
                    <p className="text-xs text-muted-foreground">Added: {new Date(entry.addedAt).toLocaleDateString()}</p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => toggleActive(entry)}>
                    {entry.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => deleteEntry.mutate(entry.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Restricted Zones ─────────────────────────────────────────────────────────

function ZoneCanvas({ onChange }: { onChange: (coords: number[][]) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [points, setPoints] = useState<number[][]>([]);

  const draw = (pts: number[][]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 40) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,canvas.height); ctx.stroke(); }
    for (let y = 0; y < canvas.height; y += 40) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(canvas.width,y); ctx.stroke(); }
    if (pts.length === 0) return;
    // Polygon fill
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach(p => ctx.lineTo(p[0], p[1]));
    ctx.closePath();
    ctx.fillStyle = 'rgba(239,68,68,0.15)';
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Points
    pts.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(p[0], p[1], 5, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#22c55e' : '#ef4444';
      ctx.fill();
    });
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    const next = [...points, [x, y]];
    setPoints(next);
    draw(next);
    onChange(next);
  };

  const handleClear = () => { setPoints([]); draw([]); onChange([]); };

  useEffect(() => { draw(points); }, []); // initial draw

  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center">
        <Label>Draw Zone (click to add points)</Label>
        <button onClick={handleClear} className="text-xs text-muted-foreground hover:text-white underline">Clear</button>
      </div>
      <canvas
        ref={canvasRef}
        width={400} height={200}
        onClick={handleClick}
        className="w-full border border-border bg-black cursor-crosshair rounded"
        style={{ imageRendering: 'pixelated' }}
      />
      <p className="text-xs text-muted-foreground">{points.length} points · green = start · click to add · clear to reset</p>
    </div>
  );
}

function RestrictedZonesPanel() {
  const { data: zones, isLoading } = useZones();
  const addZone = useAddZone();
  const updateZone = useUpdateZone();
  const deleteZone = useDeleteZone();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', threatLevel: 'high', description: '' });
  const [drawnCoords, setDrawnCoords] = useState<number[][]>([]);
  const [error, setError] = useState('');

  const handleAdd = async () => {
    setError('');
    if (!form.name) return setError('Name is required');
    if (drawnCoords.length < 3) return setError('Draw at least 3 points to define a zone');
    await addZone.mutateAsync({ name: form.name, coordinates: drawnCoords, threatLevel: form.threatLevel as any, description: form.description || undefined });
    setForm({ name: '', threatLevel: 'high', description: '' });
    setDrawnCoords([]);
    setOpen(false);
  };

  const toggleActive = (zone: any) => {
    updateZone.mutate({ id: zone.id, updates: { isActive: !zone.isActive } });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Restricted Zones</CardTitle>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" />Add Zone</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Add Restricted Zone</DialogTitle></DialogHeader>
            <div className="space-y-3 mt-2">
              <div>
                <Label>Zone Name</Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Perimeter North" />
              </div>
              <div>
                <Label>Threat Level</Label>
                <Select value={form.threatLevel} onValueChange={v => setForm(f => ({ ...f, threatLevel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['medium', 'high', 'critical'].map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Description</Label>
                <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Optional description" />
              </div>
              <ZoneCanvas onChange={setDrawnCoords} />
              {error && <p className="text-xs text-red-500">{error}</p>}
              <Button onClick={handleAdd} disabled={addZone.isPending} className="w-full">
                {addZone.isPending ? 'Adding…' : 'Add Zone'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-muted-foreground text-center py-8">Loading…</p>
        ) : (zones ?? []).length === 0 ? (
          <p className="text-muted-foreground text-center py-8">No restricted zones configured</p>
        ) : (
          <div className="space-y-3">
            {(zones ?? []).map((zone: any) => (
              <div key={zone.id} className={`p-4 border rounded-lg flex items-start justify-between gap-2 ${!zone.isActive ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-3">
                  <MapPin className={`h-5 w-5 shrink-0 ${zone.threatLevel === 'critical' ? 'text-red-500' : zone.threatLevel === 'high' ? 'text-orange-500' : 'text-yellow-500'}`} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{zone.name}</span>
                      <Badge className={SEVERITY_COLORS[zone.threatLevel]}>{zone.threatLevel}</Badge>
                      {!zone.isActive && <Badge variant="outline">Inactive</Badge>}
                    </div>
                    {zone.description && <p className="text-xs text-muted-foreground mt-0.5">{zone.description}</p>}
                    <p className="text-xs text-muted-foreground">
                      {zone.coordinates?.length ?? 0} coordinate points · Added {new Date(zone.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => toggleActive(zone)}>
                    {zone.isActive ? 'Disable' : 'Enable'}
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => deleteZone.mutate(zone.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
