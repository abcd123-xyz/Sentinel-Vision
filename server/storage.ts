import { type Video, type InsertVideo, type Threat, type InsertThreat, videos, threats } from "@shared/schema";
import { db } from "./db";
import { eq, desc } from "drizzle-orm";

export interface IStorage {
  // Videos
  getVideos(): Promise<Video[]>;
  getVideo(id: number): Promise<Video | undefined>;
  createVideo(video: InsertVideo): Promise<Video>;
  updateVideoProgress(id: number, progress: number, status: string): Promise<Video>;
  
  // Threats
  getThreats(): Promise<Threat[]>;
  getThreatsByVideo(videoId: number): Promise<Threat[]>;
  createThreat(threat: InsertThreat): Promise<Threat>;
  investigateThreat(id: number, isInvestigated: boolean): Promise<Threat | undefined>;
}

export class DatabaseStorage implements IStorage {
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
  
  async updateVideoProgress(id: number, progress: number, status: string): Promise<Video> {
    const [updated] = await db.update(videos)
      .set({ progress, status })
      .where(eq(videos.id, id))
      .returning();
    return updated;
  }
  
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
    const [updated] = await db.update(threats)
      .set({ isInvestigated })
      .where(eq(threats.id, id))
      .returning();
    return updated;
  }
}

export const storage = new DatabaseStorage();