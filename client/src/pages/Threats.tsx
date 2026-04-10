import { useState } from "react";
import { useThreats, useInvestigateThreat, useDeleteThreat } from "@/hooks/use-api";
import { TacticalCard, TacticalButton, Badge } from "@/components/ui/tactical-components";
import { CheckCircle, AlertTriangle, ShieldCheck, Download, Trash2 } from "lucide-react";
import { formatMilitaryTime, cn, formatSeverity } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";

function exportCsv(threats: any[]) {
  const header = ['ID','Timestamp','Severity','Type','Confidence','Description','Video','Investigated'];
  const rows = threats.map(t => [
    t.id,
    formatMilitaryTime(t.createdAt),
    t.severity,
    t.type,
    (t.confidence * 100).toFixed(1) + '%',
    `"${(t.description || '').replace(/"/g, '""')}"`,
    `"${(t.video?.title || '').replace(/"/g, '""')}"`,
    t.isInvestigated ? 'Yes' : 'No',
  ]);
  const csv = [header, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `threats_${new Date().toISOString().slice(0,10)}.csv`;
  a.click(); URL.revokeObjectURL(url);
}

export default function Threats() {
  const { data: threats, isLoading } = useThreats();
  const investigate = useInvestigateThreat();
  const deleteThreat = useDeleteThreat();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'active' | 'investigated'>('active');
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const bulkDeleteInvestigated = async () => {
    if (!confirm('Delete all investigated/cleared threats? This cannot be undone.')) return;
    setBulkDeleting(true);
    await fetch('/api/threats/bulk/investigated', { method: 'DELETE', credentials: 'include' });
    queryClient.invalidateQueries({ queryKey: [api.threats.list.path] });
    queryClient.invalidateQueries({ queryKey: [api.analytics.get.path] });
    setBulkDeleting(false);
  };

  if (isLoading) return <div className="text-primary animate-pulse font-mono">RETRIEVING THREAT LOGS...</div>;

  const filteredThreats = threats?.filter(t => {
    if (filter === 'active') return !t.isInvestigated;
    if (filter === 'investigated') return t.isInvestigated;
    return true;
  }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="space-y-6 flex flex-col h-full">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-widest text-white flex items-center gap-3">
            Threat Log <Badge variant="destructive" className="ml-2">{threats?.filter(t => !t.isInvestigated).length || 0} ACTION REQ</Badge>
          </h2>
          <p className="text-muted-foreground text-sm">Comprehensive record of all automated detections.</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 bg-card border border-border p-1 rounded-sm">
            {(['all', 'active', 'investigated'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors",
                  filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-white"
                )}
              >
                {f}
              </button>
            ))}
          </div>
          <TacticalButton size="sm" variant="outline" onClick={() => filteredThreats && exportCsv(filteredThreats)}>
            <Download className="w-3 h-3 mr-1" /> EXPORT CSV
          </TacticalButton>
          {filter === 'investigated' && threats?.some(t => t.isInvestigated) && (
            <TacticalButton size="sm" variant="destructive" onClick={bulkDeleteInvestigated} disabled={bulkDeleting}>
              <Trash2 className="w-3 h-3 mr-1" /> {bulkDeleting ? 'DELETING...' : 'PURGE CLEARED'}
            </TacticalButton>
          )}
        </div>
      </div>

      <TacticalCard className="flex-1 overflow-hidden flex flex-col p-0 border-t-4 border-t-primary">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-secondary/50 border-b border-border">
              <tr>
                <th className="px-6 py-4 font-bold">Timestamp (ZULU)</th>
                <th className="px-6 py-4 font-bold">Severity</th>
                <th className="px-6 py-4 font-bold">Type</th>
                <th className="px-6 py-4 font-bold">Source Video</th>
                <th className="px-6 py-4 font-bold">Confidence</th>
                <th className="px-6 py-4 font-bold text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredThreats?.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                    <ShieldCheck className="w-12 h-12 mx-auto mb-4 opacity-50" />
                    NO THREATS FOUND MATCHING CURRENT FILTER.
                  </td>
                </tr>
              ) : filteredThreats?.map((threat) => (
                <tr 
                  key={threat.id} 
                  className={cn(
                    "border-b border-border/50 transition-colors hover:bg-secondary/20",
                    !threat.isInvestigated && "bg-destructive/5"
                  )}
                >
                  <td className="px-6 py-4 font-mono text-muted-foreground whitespace-nowrap">
                    {formatMilitaryTime(threat.createdAt)}
                  </td>
                  <td className="px-6 py-4">
                    <Badge className={formatSeverity(threat.severity)}>{threat.severity}</Badge>
                  </td>
                  <td className="px-6 py-4 font-bold text-white uppercase">{threat.type}</td>
                  <td className="px-6 py-4 text-primary font-mono max-w-[200px] truncate" title={threat.video.title}>
                    {threat.video.title}
                  </td>
                  <td className="px-6 py-4 font-mono">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-background overflow-hidden border border-border">
                        <div className="h-full bg-primary" style={{ width: `${threat.confidence * 100}%` }} />
                      </div>
                      {(threat.confidence * 100).toFixed(1)}%
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    {!threat.isInvestigated ? (
                      <div className="flex items-center justify-end gap-2">
                        <TacticalButton
                          size="sm" variant="outline" className="text-xs py-1"
                          disabled={investigate.isPending}
                          onClick={() => investigate.mutate({ id: threat.id, isInvestigated: true })}
                        >
                          <AlertTriangle className="w-3 h-3 mr-1" /> Confirm
                        </TacticalButton>
                        <TacticalButton
                          size="sm" variant="ghost"
                          className="text-xs py-1 text-muted-foreground hover:text-yellow-400"
                          disabled={investigate.isPending}
                          title="Mark as false positive — teaches the ML model to be more selective"
                          onClick={() => investigate.mutate({ id: threat.id, isInvestigated: true, isFalsePositive: true })}
                        >
                          False +
                        </TacticalButton>
                        <TacticalButton
                          size="sm" variant="ghost"
                          className="text-xs py-1 text-muted-foreground hover:text-destructive"
                          disabled={deleteThreat.isPending}
                          title="Permanently delete this detection"
                          onClick={() => { if (confirm('Delete this detection permanently?')) deleteThreat.mutate(threat.id); }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </TacticalButton>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-primary text-xs font-bold flex items-center gap-1 uppercase tracking-widest">
                          <CheckCircle className="w-4 h-4" /> Cleared
                        </span>
                        <TacticalButton
                          size="sm" variant="ghost"
                          className="text-xs py-1 text-muted-foreground hover:text-destructive"
                          disabled={deleteThreat.isPending}
                          title="Permanently delete this detection"
                          onClick={() => { if (confirm('Delete this detection permanently?')) deleteThreat.mutate(threat.id); }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </TacticalButton>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </TacticalCard>
    </div>
  );
}
