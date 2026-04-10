import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { storage } from '../storage';
import type { InsertThreat } from '@shared/schema';
import { httpPost } from './http-post';

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

export interface MLDetection {
  type: 'weapon' | 'face' | 'vehicle' | 'speech' | 'bag';
  class?: string;
  confidence: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  timestamp: number;
  boundingBox?: { x: number; y: number; w: number; h: number } | null;
  description: string;
}

export interface TrackInfo {
  track_id: number;
  class: string;
  bbox: { x: number; y: number; w: number; h: number };
  center: [number, number];
  frames_stationary: number;
  speed: number;
  trajectory: [number, number][];
}

export interface RuleTrigger {
  rule: string;
  severity: string;
  description: string;
  track_id?: number;
}

export interface MLVideoResult {
  detections: (MLDetection & { tracks?: number[] })[];
  timeline: { timestamp: number; event: string; severity: string; description: string }[];
  heatmap: string | null;   // base64 PNG
  totalFrames: number;
  duration: number;
  fps: number;
  resolution: { width: number; height: number };
}

export async function checkMLService(): Promise<boolean> {
  try {
    const res = await fetch(`${ML_SERVICE_URL}/health`, { signal: AbortSignal.timeout(3000) });
    const data = await res.json();
    return data.status === 'healthy';
  } catch {
    return false;
  }
}

/**
 * Sync a watchlist entry (with optional photo) to the ML face recognition DB.
 */
export async function syncWatchlistToML(
  name: string,
  threatLevel: string,
  notes: string | null,
  photoPath: string | null
): Promise<void> {
  try {
    const FormDataNode = (await import('form-data')).default;
    const fd = new FormDataNode();
    fd.append('name', name);
    fd.append('threat_level', threatLevel);
    fd.append('notes', notes || '');
    if (photoPath && fs.existsSync(photoPath)) {
      fd.append('photo', fs.createReadStream(photoPath));
    }
    await fetch(`${ML_SERVICE_URL}/watchlist/sync`, {
      method: 'POST',
      body: fd as any,
      headers: fd.getHeaders(),
      signal: AbortSignal.timeout(10000),
    });
    console.log(`[ML] Watchlist synced: ${name}`);
  } catch (e) {
    console.warn(`[ML] Watchlist sync failed (non-critical): ${e}`);
  }
}

/**
 * Main entry: process uploaded video with real ML pipeline.
 * If ML service is offline, marks video as failed — no silent simulation.
 */
export async function processVideoWithML(
  videoId: number,
  filePath: string,
  broadcast: (type: string, payload: any) => void
): Promise<void> {
  console.log(`[ML] Processing video ${videoId}`);

  const mlAvailable = await checkMLService();
  if (!mlAvailable) {
    console.error('[ML] Service offline — cannot process video. Start the Python ML service.');
    await storage.updateVideoProgress(videoId, 0, 'failed');
    broadcast('videoProgress', { videoId, progress: 0, status: 'failed',
      error: 'ML service offline. Start the Python service: cd ml-service && python app.py' });
    return;
  }

  try {
    await storage.updateVideoProgress(videoId, 5, 'processing');
    broadcast('videoProgress', { videoId, progress: 5, status: 'processing' });

    // ── 1. Send video to ML service ──────────────────────────────────────────
    const FormDataNode = (await import('form-data')).default;
    const formData = new FormDataNode();
    const videoBuffer = fs.readFileSync(filePath);
    formData.append('video', videoBuffer, {
      filename: path.basename(filePath) + '.mp4',
      contentType: 'video/mp4',
    });
    formData.append('video_id', String(videoId));

    broadcast('videoProgress', { videoId, progress: 15, status: 'processing' });

    const { status: mlStatus, body: mlBody } = await httpPost(
      `${ML_SERVICE_URL}/detect/video`, formData, 300_000
    );
    if (mlStatus < 200 || mlStatus >= 300) {
      throw new Error(`ML error ${mlStatus}: ${mlBody.slice(0, 200)}`);
    }
    const result: MLVideoResult = JSON.parse(mlBody);
    console.log(`[ML] ${result.detections.length} detections, ${result.timeline.length} timeline events`);

    await storage.updateVideoProgress(videoId, 50, 'processing');
    broadcast('videoProgress', { videoId, progress: 50, status: 'processing' });

    // ── 2. Persist detections ────────────────────────────────────────────────
    const total = result.detections.length;
    for (let i = 0; i < total; i++) {
      const d = result.detections[i];
      const threat: InsertThreat = {
        videoId,
        type: (d.type === 'bag' ? 'face' : d.type) as InsertThreat['type'],
        severity: d.severity as InsertThreat['severity'],
        confidence: d.confidence,
        timestamp: d.timestamp,
        description: d.description,
        boundingBox: d.boundingBox ?? null,
        isInvestigated: false,
      };
      const saved = await storage.createThreat(threat);
      if (d.severity === 'high' || d.severity === 'critical') {
        broadcast('threatAlert', saved);
      }
      const progress = 50 + Math.floor((i / total) * 30);
      broadcast('videoProgress', { videoId, progress, status: 'processing' });
    }

    // ── 3. Persist timeline events as threats (rule-based) ───────────────────
    for (const ev of result.timeline) {
      if (ev.event === 'DETECTION') continue; // already saved above
      await storage.createThreat({
        videoId,
        type: 'face',
        severity: ev.severity as InsertThreat['severity'],
        confidence: 1.0,
        timestamp: ev.timestamp,
        description: `[RULE:${ev.event}] ${ev.description}`,
        boundingBox: null,
        isInvestigated: false,
      });
    }

    // ── 4. Store heatmap if present ──────────────────────────────────────────
    if (result.heatmap) {
      await storage.saveVideoHeatmap(videoId, result.heatmap);
    }

    // ── 5. Update video duration ─────────────────────────────────────────────
    if (result.duration) {
      await storage.updateVideoDuration(videoId, result.duration);
    }

    await storage.updateVideoProgress(videoId, 85, 'processing');
    broadcast('videoProgress', { videoId, progress: 85, status: 'processing' });

    // ── 6. Audio processing ──────────────────────────────────────────────────
    await processAudioWithML(videoId, filePath, broadcast);

    await storage.updateVideoProgress(videoId, 100, 'complete');
    broadcast('videoProgress', { videoId, progress: 100, status: 'complete' });
    console.log(`[ML] Video ${videoId} complete`);

  } catch (err) {
    console.error('[ML] Error:', err);
    await storage.updateVideoProgress(videoId, 0, 'failed');
    broadcast('videoProgress', { videoId, progress: 0, status: 'failed' });
  }
}

async function processAudioWithML(
  videoId: number,
  filePath: string,
  broadcast: (type: string, payload: any) => void
): Promise<void> {
  try {
    const FormDataNode = (await import('form-data')).default;
    const fd1 = new FormDataNode();
    const videoBuffer = fs.readFileSync(filePath);
    fd1.append('video', videoBuffer, {
      filename: 'video.mp4', contentType: 'video/mp4',
    });
    const { status: audioStatus, body: audioBody } = await httpPost(
      `${ML_SERVICE_URL}/extract-audio`, fd1, 60_000
    );
    if (audioStatus < 200 || audioStatus >= 300) return;

    const audioPath = filePath.replace(path.extname(filePath), '.wav');
    fs.writeFileSync(audioPath, Buffer.from(audioBody, 'binary'));

    const fd2 = new FormDataNode();
    const audioFileBuffer = fs.readFileSync(audioPath);
    fd2.append('audio', audioFileBuffer, {
      filename: 'audio.wav', contentType: 'audio/wav',
    });
    const { status: txStatus, body: txBody } = await httpPost(
      `${ML_SERVICE_URL}/transcribe`, fd2, 120_000
    );

    if (txStatus >= 200 && txStatus < 300) {
      const tx = JSON.parse(txBody);
      for (const t of tx.threats) {
        const saved = await storage.createThreat({
          videoId, type: 'speech',
          severity: t.severity, confidence: t.confidence,
          timestamp: t.timestamp, description: t.description,
          boundingBox: null, isInvestigated: false,
        });
        if (t.severity === 'high' || t.severity === 'critical') broadcast('threatAlert', saved);
      }
    }
    if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
  } catch (e) {
    console.error('[ML] Audio error:', e);
  }
}

export async function processFrameWithML(
  videoId: number,
  frameBuffer: Buffer,
  timestamp: number
): Promise<{ detections: MLDetection[]; tracks: TrackInfo[]; rules: RuleTrigger[]; threat_score: number }> {
  try {
    const FormDataNode = (await import('form-data')).default;
    const fd = new FormDataNode();
    fd.append('frame', frameBuffer, {
      filename: 'frame.jpg', contentType: 'image/jpeg', knownLength: frameBuffer.length,
    });
    fd.append('timestamp', String(timestamp));
    fd.append('video_id', String(videoId));

    const res = await fetch(`${ML_SERVICE_URL}/detect/frame`, {
      method: 'POST', body: fd as any, headers: fd.getHeaders(),
    });
    if (!res.ok) throw new Error(res.statusText);
    return await res.json();
  } catch {
    return { detections: [], tracks: [], rules: [], threat_score: 0 };
  }
}

async function simulateProcessing(
  videoId: number,
  broadcast: (type: string, payload: any) => void
): Promise<void> {
  // Simulation removed — all processing uses the real ML pipeline.
  // Start the Python service: cd ml-service && python app.py
  await storage.updateVideoProgress(videoId, 0, 'failed');
  broadcast('videoProgress', { videoId, progress: 0, status: 'failed',
    error: 'ML service offline. Start: cd ml-service && python app.py' });
}
