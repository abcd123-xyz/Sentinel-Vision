import {
  type Video, type InsertVideo,
  type Threat, type InsertThreat,
  videos, threats,
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, sql, count } from "drizzle-orm";
import { pool } from "./db";

// ─── NSG types (kept local to avoid schema migration requirement) ────────────
export interface WatchlistEntry {
  id: number;
  name: string;
  alias: string | null;
  threatLevel: "low" | "medium" | "high" | "critical";
  photo: string | null;
  notes: string | null;
  addedBy: string;
  addedAt: string;
  lastSeen: string | null;
  isActive: boolean;
}

export interface RestrictedZone {
  id: number;
  name: string;
  coordinates: number[][];
  threatLevel: "medium" | "high" | "critical";
  description: string | null;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
}

export interface Incident {
  id: number;
  title: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  status: "open" | "investigating" | "resolved" | "closed";
  assignedTo: string | null;
  createdBy: string;
  createdAt: string;
  resolvedAt: string | null;
  relatedThreats: number[] | null;
  actionsTaken: string | null;
}

export interface IStorage {
  // Videos
  getVideos(): Promise<Video[]>;
  getVideo(id: number): Promise<Video | undefined>;
  createVideo(video: InsertVideo): Promise<Video>;
  updateVideoProgress(id: number, progress: number, status: "pending" | "processing" | "complete" | "failed"): Promise<Video>;
  updateVideoDuration(id: number, duration: number): Promise<void>;
  saveVideoHeatmap(id: number, heatmapBase64: string): Promise<void>;
  deleteVideoAndThreats(videoId: number): Promise<void>;

  // Threats
  getThreats(): Promise<Threat[]>;
  getThreatsByVideo(videoId: number): Promise<Threat[]>;
  createThreat(threat: InsertThreat): Promise<Threat>;
  investigateThreat(id: number, isInvestigated: boolean): Promise<Threat | undefined>;

  // Analytics
  getAnalytics(): Promise<{
    threatsOverTime: { date: string; count: number }[];
    threatTypes: { type: string; count: number }[];
    severityBreakdown: { severity: string; count: number }[];
  }>;
  getAnalyticsForUser(userId: string | null): Promise<{
    threatsOverTime: { date: string; count: number }[];
    threatTypes: { type: string; count: number }[];
    severityBreakdown: { severity: string; count: number }[];
  }>;

  // Watchlist
  getWatchlist(): Promise<WatchlistEntry[]>;
  addWatchlistEntry(entry: Omit<WatchlistEntry, "id" | "addedAt" | "lastSeen">): Promise<WatchlistEntry>;
  updateWatchlistEntry(id: number, updates: Partial<WatchlistEntry>): Promise<WatchlistEntry | undefined>;
  deleteWatchlistEntry(id: number): Promise<void>;

  // Restricted Zones
  getZones(): Promise<RestrictedZone[]>;
  addZone(zone: Omit<RestrictedZone, "id" | "createdAt">): Promise<RestrictedZone>;
  updateZone(id: number, updates: Partial<RestrictedZone>): Promise<RestrictedZone | undefined>;
  deleteZone(id: number): Promise<void>;

  // Incidents
  getIncidents(filters?: { status?: string; severity?: string }): Promise<Incident[]>;
  getIncident(id: number): Promise<Incident | undefined>;
  createIncident(incident: Omit<Incident, "id" | "createdAt" | "resolvedAt">): Promise<Incident>;
  updateIncident(id: number, updates: Partial<Incident>): Promise<Incident | undefined>;
}

export class DatabaseStorage implements IStorage {
  // ── ensure NSG tables exist (idempotent) ──────────────────────────────────
  async ensureNsgTables(): Promise<void> {
    // Ensure heatmap column exists on videos table
    await pool.query(`ALTER TABLE videos ADD COLUMN IF NOT EXISTS heatmap TEXT`).catch(() => {});

    await pool.query(`
      CREATE TABLE IF NOT EXISTS watchlist (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        alias TEXT,
        threat_level TEXT NOT NULL DEFAULT 'medium',
        photo TEXT,
        notes TEXT,
        added_by TEXT NOT NULL DEFAULT 'admin',
        added_at TIMESTAMPTZ DEFAULT NOW(),
        last_seen TIMESTAMPTZ,
        is_active BOOLEAN DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS restricted_zones (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        coordinates JSONB NOT NULL DEFAULT '[]',
        threat_level TEXT NOT NULL DEFAULT 'high',
        description TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_by TEXT NOT NULL DEFAULT 'admin',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS incidents (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'open',
        assigned_to TEXT,
        created_by TEXT NOT NULL DEFAULT 'admin',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        resolved_at TIMESTAMPTZ,
        related_threats JSONB,
        actions_taken TEXT
      );
    `);
  }

  // ── Videos ────────────────────────────────────────────────────────────────
  async getVideos(): Promise<Video[]> {
    return await db.select().from(videos).orderBy(desc(videos.createdAt));
  }

  async getVideo(id: number): Promise<Video | undefined> {
    const [video] = await db.select().from(videos).where(eq(videos.id, id));
    return video;
  }

  async createVideo(video: InsertVideo): Promise<Video> {
    const [newVideo] = await db.insert(videos).values(video).returning();
    return newVideo;
  }

  async updateVideoProgress(id: number, progress: number, status: "pending" | "processing" | "complete" | "failed"): Promise<Video> {
    const [updated] = await db.update(videos).set({ progress, status }).where(eq(videos.id, id)).returning();
    return updated;
  }

  async updateVideoDuration(id: number, duration: number): Promise<void> {
    await db.update(videos).set({ duration }).where(eq(videos.id, id));
  }

  async saveVideoHeatmap(id: number, heatmapBase64: string): Promise<void> {
    // Store heatmap in the DB as a data URL in the heatmap column (raw SQL, no schema migration needed)
    await pool.query(
      `UPDATE videos SET heatmap = $1 WHERE id = $2`,
      [heatmapBase64, id]
    ).catch(() => {
      // Column may not exist yet — add it silently
      pool.query(`ALTER TABLE videos ADD COLUMN IF NOT EXISTS heatmap TEXT`).then(() =>
        pool.query(`UPDATE videos SET heatmap = $1 WHERE id = $2`, [heatmapBase64, id])
      ).catch(() => {});
    });
  }

  async deleteVideoAndThreats(videoId: number): Promise<void> {
    await db.delete(threats).where(eq(threats.videoId, videoId));
    await db.delete(videos).where(eq(videos.id, videoId));
  }

  // ── Threats ───────────────────────────────────────────────────────────────
  async getThreats(): Promise<Threat[]> {
    return await db.select().from(threats).orderBy(desc(threats.createdAt));
  }

  async getThreatsByVideo(videoId: number): Promise<Threat[]> {
    return await db.select().from(threats).where(eq(threats.videoId, videoId)).orderBy(desc(threats.createdAt));
  }

  async createThreat(threat: InsertThreat): Promise<Threat> {
    const [newThreat] = await db.insert(threats).values(threat).returning();
    return newThreat;
  }

  async investigateThreat(id: number, isInvestigated: boolean): Promise<Threat | undefined> {
    const [updated] = await db.update(threats).set({ isInvestigated }).where(eq(threats.id, id)).returning();
    return updated;
  }

  // ── Analytics ─────────────────────────────────────────────────────────────
  async getAnalytics() {
    return this.getAnalyticsForUser(null);
  }

  async getAnalyticsForUser(userId: string | null) {
    // Build a subquery to scope threats to user's videos
    const videoFilter = userId
      ? `AND t.video_id IN (SELECT id FROM videos WHERE uploader_id = '${userId}')`
      : '';

    const threatsOverTime = await pool.query(`
      SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as date, COUNT(*) as count
      FROM threats t
      WHERE created_at >= NOW() - INTERVAL '30 days' ${videoFilter}
      GROUP BY date_trunc('day', created_at)
      ORDER BY date_trunc('day', created_at)
    `);

    const threatTypes = await pool.query(`
      SELECT type, COUNT(*) as count FROM threats t WHERE 1=1 ${videoFilter} GROUP BY type
    `);

    const severityBreakdown = await pool.query(`
      SELECT severity, COUNT(*) as count FROM threats t WHERE 1=1 ${videoFilter} GROUP BY severity
    `);

    return {
      threatsOverTime: threatsOverTime.rows.map(r => ({ date: r.date, count: Number(r.count) })),
      threatTypes: threatTypes.rows.map(r => ({ type: r.type, count: Number(r.count) })),
      severityBreakdown: severityBreakdown.rows.map(r => ({ severity: r.severity, count: Number(r.count) })),
    };
  }

  // ── Watchlist ─────────────────────────────────────────────────────────────
  async getWatchlist(): Promise<WatchlistEntry[]> {
    const { rows } = await pool.query(`SELECT * FROM watchlist ORDER BY added_at DESC`);
    return rows.map(this._mapWatchlist);
  }

  async addWatchlistEntry(entry: Omit<WatchlistEntry, "id" | "addedAt" | "lastSeen">): Promise<WatchlistEntry> {
    const { rows } = await pool.query(
      `INSERT INTO watchlist (name, alias, threat_level, photo, notes, added_by, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [entry.name, entry.alias ?? null, entry.threatLevel, entry.photo ?? null, entry.notes ?? null, entry.addedBy, entry.isActive ?? true],
    );
    return this._mapWatchlist(rows[0]);
  }

  async updateWatchlistEntry(id: number, updates: Partial<WatchlistEntry>): Promise<WatchlistEntry | undefined> {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (updates.name !== undefined)        { fields.push(`name=$${idx++}`);         values.push(updates.name); }
    if (updates.alias !== undefined)       { fields.push(`alias=$${idx++}`);        values.push(updates.alias); }
    if (updates.threatLevel !== undefined) { fields.push(`threat_level=$${idx++}`); values.push(updates.threatLevel); }
    if (updates.notes !== undefined)       { fields.push(`notes=$${idx++}`);        values.push(updates.notes); }
    if (updates.isActive !== undefined)    { fields.push(`is_active=$${idx++}`);    values.push(updates.isActive); }
    if (updates.lastSeen !== undefined)    { fields.push(`last_seen=$${idx++}`);    values.push(updates.lastSeen); }

    if (!fields.length) return undefined;
    values.push(id);

    const { rows } = await pool.query(
      `UPDATE watchlist SET ${fields.join(', ')} WHERE id=$${idx} RETURNING *`,
      values,
    );
    return rows[0] ? this._mapWatchlist(rows[0]) : undefined;
  }

  async deleteWatchlistEntry(id: number): Promise<void> {
    await pool.query(`DELETE FROM watchlist WHERE id=$1`, [id]);
  }

  private _mapWatchlist(row: any): WatchlistEntry {
    return {
      id: row.id,
      name: row.name,
      alias: row.alias,
      threatLevel: row.threat_level,
      photo: row.photo,
      notes: row.notes,
      addedBy: row.added_by,
      addedAt: row.added_at,
      lastSeen: row.last_seen,
      isActive: row.is_active,
    };
  }

  // ── Restricted Zones ──────────────────────────────────────────────────────
  async getZones(): Promise<RestrictedZone[]> {
    const { rows } = await pool.query(`SELECT * FROM restricted_zones ORDER BY created_at DESC`);
    return rows.map(this._mapZone);
  }

  async addZone(zone: Omit<RestrictedZone, "id" | "createdAt">): Promise<RestrictedZone> {
    const { rows } = await pool.query(
      `INSERT INTO restricted_zones (name, coordinates, threat_level, description, is_active, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [zone.name, JSON.stringify(zone.coordinates), zone.threatLevel, zone.description ?? null, zone.isActive ?? true, zone.createdBy],
    );
    return this._mapZone(rows[0]);
  }

  async updateZone(id: number, updates: Partial<RestrictedZone>): Promise<RestrictedZone | undefined> {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (updates.name !== undefined)        { fields.push(`name=$${idx++}`);         values.push(updates.name); }
    if (updates.coordinates !== undefined) { fields.push(`coordinates=$${idx++}`);  values.push(JSON.stringify(updates.coordinates)); }
    if (updates.threatLevel !== undefined) { fields.push(`threat_level=$${idx++}`); values.push(updates.threatLevel); }
    if (updates.description !== undefined) { fields.push(`description=$${idx++}`);  values.push(updates.description); }
    if (updates.isActive !== undefined)    { fields.push(`is_active=$${idx++}`);    values.push(updates.isActive); }

    if (!fields.length) return undefined;
    values.push(id);

    const { rows } = await pool.query(
      `UPDATE restricted_zones SET ${fields.join(', ')} WHERE id=$${idx} RETURNING *`,
      values,
    );
    return rows[0] ? this._mapZone(rows[0]) : undefined;
  }

  async deleteZone(id: number): Promise<void> {
    await pool.query(`DELETE FROM restricted_zones WHERE id=$1`, [id]);
  }

  private _mapZone(row: any): RestrictedZone {
    return {
      id: row.id,
      name: row.name,
      coordinates: row.coordinates,
      threatLevel: row.threat_level,
      description: row.description,
      isActive: row.is_active,
      createdBy: row.created_by,
      createdAt: row.created_at,
    };
  }

  // ── Incidents ─────────────────────────────────────────────────────────────
  async getIncidents(filters?: { status?: string; severity?: string }): Promise<Incident[]> {
    let q = `SELECT * FROM incidents`;
    const conditions: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (filters?.status)   { conditions.push(`status=$${idx++}`);   values.push(filters.status); }
    if (filters?.severity) { conditions.push(`severity=$${idx++}`); values.push(filters.severity); }
    if (conditions.length) q += ` WHERE ${conditions.join(' AND ')}`;
    q += ` ORDER BY created_at DESC`;

    const { rows } = await pool.query(q, values);
    return rows.map(this._mapIncident);
  }

  async getIncident(id: number): Promise<Incident | undefined> {
    const { rows } = await pool.query(`SELECT * FROM incidents WHERE id=$1`, [id]);
    return rows[0] ? this._mapIncident(rows[0]) : undefined;
  }

  async createIncident(incident: Omit<Incident, "id" | "createdAt" | "resolvedAt">): Promise<Incident> {
    const { rows } = await pool.query(
      `INSERT INTO incidents (title, description, severity, status, assigned_to, created_by, related_threats, actions_taken)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        incident.title,
        incident.description,
        incident.severity,
        incident.status ?? 'open',
        incident.assignedTo ?? null,
        incident.createdBy,
        incident.relatedThreats ? JSON.stringify(incident.relatedThreats) : null,
        incident.actionsTaken ?? null,
      ],
    );
    return this._mapIncident(rows[0]);
  }

  async updateIncident(id: number, updates: Partial<Incident>): Promise<Incident | undefined> {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (updates.title !== undefined)         { fields.push(`title=$${idx++}`);          values.push(updates.title); }
    if (updates.description !== undefined)   { fields.push(`description=$${idx++}`);    values.push(updates.description); }
    if (updates.severity !== undefined)      { fields.push(`severity=$${idx++}`);       values.push(updates.severity); }
    if (updates.status !== undefined)        { fields.push(`status=$${idx++}`);         values.push(updates.status); }
    if (updates.assignedTo !== undefined)    { fields.push(`assigned_to=$${idx++}`);    values.push(updates.assignedTo); }
    if (updates.actionsTaken !== undefined)  { fields.push(`actions_taken=$${idx++}`);  values.push(updates.actionsTaken); }
    if (updates.status === 'resolved' || updates.status === 'closed') {
      fields.push(`resolved_at=$${idx++}`);
      values.push(new Date().toISOString());
    }

    if (!fields.length) return undefined;
    values.push(id);

    const { rows } = await pool.query(
      `UPDATE incidents SET ${fields.join(', ')} WHERE id=$${idx} RETURNING *`,
      values,
    );
    return rows[0] ? this._mapIncident(rows[0]) : undefined;
  }

  private _mapIncident(row: any): Incident {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      severity: row.severity,
      status: row.status,
      assignedTo: row.assigned_to,
      createdBy: row.created_by,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
      relatedThreats: row.related_threats,
      actionsTaken: row.actions_taken,
    };
  }
}

export const storage = new DatabaseStorage();
