import { pgTable, text, serial, integer, boolean, timestamp, jsonb, varchar, doublePrecision } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
export * from "./models/auth";
import { users } from "./models/auth";

// Enhanced videos table for NSG requirements
export const videos = pgTable("videos", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  filename: text("filename").notNull(),
  url: text("url").notNull(),
  status: text("status", { enum: ["pending", "processing", "complete", "failed"] }).default("pending").notNull(),
  duration: doublePrecision("duration"),
  progress: integer("progress").default(0),
  uploaderId: varchar("uploader_id").references(() => users.id),
  source: text("source", { enum: ["upload", "drone", "bodycam", "cctv", "robot"] }).default("upload").notNull(),
  location: text("location"),
  priority: text("priority", { enum: ["low", "medium", "high", "critical"] }).default("medium").notNull(),
  classification: text("classification", { enum: ["public", "restricted", "confidential", "secret"] }).default("restricted").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Enhanced threats table
export const threats = pgTable("threats", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id").references(() => videos.id).notNull(),
  type: text("type", { enum: ["weapon", "face", "vehicle", "speech", "behavior", "explosive", "suspicious_object"] }).notNull(),
  severity: text("severity", { enum: ["low", "medium", "high", "critical"] }).notNull(),
  confidence: doublePrecision("confidence").notNull(),
  timestamp: doublePrecision("timestamp").notNull(),
  description: text("description").notNull(),
  boundingBox: jsonb("bounding_box"), // { x, y, w, h }
  isInvestigated: boolean("is_investigated").default(false).notNull(),
  investigatedBy: varchar("investigated_by").references(() => users.id),
  investigatedAt: timestamp("investigated_at"),
  actionTaken: text("action_taken"),
  falsePositive: boolean("false_positive").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// NSG-specific watchlist table
export const watchlist = pgTable("watchlist", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  alias: text("alias"),
  threatLevel: text("threat_level", { enum: ["low", "medium", "high", "critical"] }).notNull(),
  faceEncoding: text("face_encoding").notNull(),
  photo: text("photo"),
  notes: text("notes"),
  addedBy: varchar("added_by").references(() => users.id).notNull(),
  addedAt: timestamp("added_at").defaultNow().notNull(),
  lastSeen: timestamp("last_seen"),
  isActive: boolean("is_active").default(true).notNull(),
});

// Restricted zones for vehicle monitoring
export const restrictedZones = pgTable("restricted_zones", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  coordinates: jsonb("coordinates").notNull(), // Polygon coordinates
  threatLevel: text("threat_level", { enum: ["medium", "high", "critical"] }).default("high").notNull(),
  description: text("description"),
  isActive: boolean("is_active").default(true).notNull(),
  createdBy: varchar("created_by").references(() => users.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Incident management
export const incidents = pgTable("incidents", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  severity: text("severity", { enum: ["low", "medium", "high", "critical"] }).notNull(),
  status: text("status", { enum: ["open", "investigating", "resolved", "closed"] }).default("open").notNull(),
  assignedTo: varchar("assigned_to").references(() => users.id),
  createdBy: varchar("created_by").references(() => users.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at"),
  relatedThreats: jsonb("related_threats"), // Array of threat IDs
  actionsTaken: text("actions_taken"),
});

// System audit logs
export const systemLogs = pgTable("system_logs", {
  id: serial("id").primaryKey(),
  level: text("level", { enum: ["info", "warning", "error", "critical"] }).notNull(),
  message: text("message").notNull(),
  component: text("component").notNull(), // 'ml-service', 'server', 'client'
  userId: varchar("user_id").references(() => users.id),
  metadata: jsonb("metadata"),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

// Relations
export const videoRelations = relations(videos, ({ many, one }) => ({
  threats: many(threats),
  uploader: one(users, {
    fields: [videos.uploaderId],
    references: [users.id],
  }),
}));

export const threatRelations = relations(threats, ({ one }) => ({
  video: one(videos, {
    fields: [threats.videoId],
    references: [videos.id],
  }),
  investigator: one(users, {
    fields: [threats.investigatedBy],
    references: [users.id],
  }),
}));

export const watchlistRelations = relations(watchlist, ({ one }) => ({
  addedByUser: one(users, {
    fields: [watchlist.addedBy],
    references: [users.id],
  }),
}));

export const incidentRelations = relations(incidents, ({ one }) => ({
  assignedUser: one(users, {
    fields: [incidents.assignedTo],
    references: [users.id],
  }),
  createdByUser: one(users, {
    fields: [incidents.createdBy],
    references: [users.id],
  }),
}));

// Schemas
export const insertVideoSchema = createInsertSchema(videos).omit({ id: true, createdAt: true });
export const insertThreatSchema = createInsertSchema(threats).omit({ id: true, createdAt: true });
export const insertWatchlistSchema = createInsertSchema(watchlist).omit({ id: true, addedAt: true });
export const insertIncidentSchema = createInsertSchema(incidents).omit({ id: true, createdAt: true });

// Types
export type Video = typeof videos.$inferSelect;
export type InsertVideo = z.infer<typeof insertVideoSchema>;
export type Threat = typeof threats.$inferSelect;
export type InsertThreat = z.infer<typeof insertThreatSchema>;
export type WatchlistEntry = typeof watchlist.$inferSelect;
export type InsertWatchlistEntry = z.infer<typeof insertWatchlistSchema>;
export type RestrictedZone = typeof restrictedZones.$inferSelect;
export type Incident = typeof incidents.$inferSelect;
export type InsertIncident = z.infer<typeof insertIncidentSchema>;
export type SystemLog = typeof systemLogs.$inferSelect;

export type JobStatus = "pending" | "processing" | "complete" | "failed";
export type ThreatType = "weapon" | "face" | "vehicle" | "speech" | "behavior" | "explosive" | "suspicious_object";
export type SeverityLevel = "low" | "medium" | "high" | "critical";
export type VideoSource = "upload" | "drone" | "bodycam" | "cctv" | "robot";
export type Classification = "public" | "restricted" | "confidential" | "secret";

export type VideoResponse = Video & { threats?: Threat[] };
export type ThreatResponse = Threat & { video?: Video };
export type IncidentResponse = Incident & { 
  assignedUser?: typeof users.$inferSelect;
  createdByUser?: typeof users.$inferSelect;
};