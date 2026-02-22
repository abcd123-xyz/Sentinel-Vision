import { pgTable, text, serial, integer, boolean, timestamp, jsonb, varchar, doublePrecision } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
export * from "./models/auth";
import { users } from "./models/auth";

export const videos = pgTable("videos", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  filename: text("filename").notNull(),
  url: text("url").notNull(),
  status: text("status", { enum: ["pending", "processing", "complete", "failed"] }).default("pending").notNull(),
  duration: doublePrecision("duration"),
  progress: integer("progress").default(0),
  uploaderId: varchar("uploader_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const threats = pgTable("threats", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id").references(() => videos.id).notNull(),
  type: text("type", { enum: ["weapon", "face", "vehicle", "speech"] }).notNull(),
  severity: text("severity", { enum: ["low", "medium", "high", "critical"] }).notNull(),
  confidence: doublePrecision("confidence").notNull(),
  timestamp: doublePrecision("timestamp").notNull(),
  description: text("description").notNull(),
  boundingBox: jsonb("bounding_box"), // { x, y, w, h }
  isInvestigated: boolean("is_investigated").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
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
}));

// Base Schemas
export const insertVideoSchema = createInsertSchema(videos).omit({ id: true, createdAt: true });
export const insertThreatSchema = createInsertSchema(threats).omit({ id: true, createdAt: true });

// Types
export type Video = typeof videos.$inferSelect;
export type InsertVideo = z.infer<typeof insertVideoSchema>;
export type Threat = typeof threats.$inferSelect;
export type InsertThreat = z.infer<typeof insertThreatSchema>;

export type JobStatus = "pending" | "processing" | "complete" | "failed";

export type VideoResponse = Video & { threats?: Threat[] };
