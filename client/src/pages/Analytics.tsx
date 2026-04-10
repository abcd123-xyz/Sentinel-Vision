import { useAnalytics } from "@/hooks/use-api";
import { TacticalCard } from "@/components/ui/tactical-components";
import { BarChart, LineChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell } from "recharts";
import { Activity } from "lucide-react";

const COLORS = ['#059669', '#dc2626', '#f97316', '#eab308'];

export default function Analytics() {
  const { data, isLoading } = useAnalytics();

  if (isLoading) return <div className="text-primary animate-pulse font-mono">COMPILING STATISTICS...</div>;

  // Fallback mock data if API is empty for visual demonstration
  const mockData = {
    threatsOverTime: [
      { date: '00:00', count: 4 }, { date: '04:00', count: 2 }, { date: '08:00', count: 15 },
      { date: '12:00', count: 22 }, { date: '16:00', count: 18 }, { date: '20:00', count: 7 }
    ],
    threatTypes: [
      { type: 'weapon', count: 45 }, { type: 'speech', count: 28 }, 
      { type: 'face', count: 62 }, { type: 'vehicle', count: 15 }
    ],
    severityBreakdown: [
      { severity: 'critical', count: 12 }, { severity: 'high', count: 35 },
      { severity: 'medium', count: 58 }, { severity: 'low', count: 45 }
    ]
  };

  // Use real data if available, otherwise fall back to mock for visual demo
  const hasRealData = data?.threatsOverTime && data.threatsOverTime.length > 0;
  const displayData = hasRealData ? data! : mockData;

  // Format date labels for readability
  const formattedOverTime = displayData.threatsOverTime.map(d => ({
    ...d,
    date: hasRealData
      ? new Date(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : d.date,
  }));

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-card border border-border p-3 shadow-lg font-mono text-sm">
          <p className="text-white font-bold mb-1">{label}</p>
          <p className="text-primary">COUNT: {payload[0].value}</p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-widest text-white">System Analytics</h2>
          <p className="text-muted-foreground text-sm">Historical threat data and performance metrics.</p>
        </div>
        <span className={`text-xs font-mono px-2 py-1 border ${hasRealData ? 'border-primary/50 text-primary' : 'border-yellow-500/50 text-yellow-500'}`}>
          {hasRealData ? '● LIVE DATA' : '○ DEMO DATA'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TacticalCard className="p-6">
          <h3 className="text-sm font-bold uppercase text-muted-foreground mb-6">Detection Trends (24H)</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={formattedOverTime}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
                <XAxis dataKey="date" stroke="#666" tick={{ fill: '#666', fontSize: 12 }} />
                <YAxis stroke="#666" tick={{ fill: '#666', fontSize: 12 }} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="count" stroke="#059669" strokeWidth={3} dot={{ r: 4, fill: '#059669', strokeWidth: 0 }} activeDot={{ r: 6, fill: '#10b981' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </TacticalCard>

        <TacticalCard className="p-6">
          <h3 className="text-sm font-bold uppercase text-muted-foreground mb-6">Threat Typology</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={displayData.threatTypes} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" horizontal={false} />
                <XAxis type="number" stroke="#666" tick={{ fill: '#666', fontSize: 12 }} />
                <YAxis dataKey="type" type="category" stroke="#666" tick={{ fill: '#fff', fontSize: 12 }} width={80} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                <Bar dataKey="count" fill="#059669" radius={[0, 4, 4, 0]}>
                  {displayData.threatTypes.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </TacticalCard>

        <TacticalCard className="p-6 lg:col-span-2">
          <h3 className="text-sm font-bold uppercase text-muted-foreground mb-6">Severity Distribution</h3>
          <div className="h-64 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={displayData.severityBreakdown}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="count"
                  nameKey="severity"
                  label={({ name, percent }) => `${name.toUpperCase()} ${(percent * 100).toFixed(0)}%`}
                  labelLine={false}
                >
                  {displayData.severityBreakdown.map((entry, index) => {
                    const colorMap: Record<string, string> = { critical: '#dc2626', high: '#ea580c', medium: '#eab308', low: '#3b82f6' };
                    return <Cell key={`cell-${index}`} fill={colorMap[entry.severity] || '#059669'} />;
                  })}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
                <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </TacticalCard>
      </div>
    </div>
  );
}
