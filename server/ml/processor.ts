import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { storage } from '../storage';
import type { InsertThreat } from '@shared/schema';

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

export interface MLDetection {
  type: 'weapon' | 'face' | 'vehicle' | 'speech';
  class?: string;
  confidence: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  timestamp: number;
  boundingBox?: {
    x: number;
    y: number;
    w: number;
    h: number;
  } | null;
  description: string;
}

/**
 * Check if ML service is available
 */
export async function checkMLService(): Promise<boolean> {
  try {
    const response = await fetch(`${ML_SERVICE_URL}/health`);
    const data = await response.json();
    return data.status === 'healthy';
  } catch (error) {
    console.error('ML service is not available:', error);
    return false;
  }
}

/**
 * Process entire video file with real ML models
 */
export async function processVideoWithML(
  videoId: number,
  filePath: string,
  broadcast: (type: string, payload: any) => void
): Promise<void> {
  console.log(`[ML] Starting real-time processing for video ${videoId}`);
  
  // Check if ML service is available
  const mlAvailable = await checkMLService();
  
  if (!mlAvailable) {
    console.warn('[ML] ML service not available, falling back to simulation');
    await simulateProcessing(videoId, broadcast);
    return;
  }

  try {
    // Update status to processing
    await storage.updateVideoProgress(videoId, 10, 'processing');
    broadcast('videoProgress', { videoId, progress: 10, status: 'processing' });

    // Send video to ML service
    const formData = new FormData();
    formData.append('video', fs.createReadStream(filePath));

    console.log(`[ML] Sending video to ML service...`);
    const response = await fetch(`${ML_SERVICE_URL}/detect/video`, {
      method: 'POST',
      body: formData as any,
      headers: formData.getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`ML service error: ${response.statusText}`);
    }

    const result = await response.json();
    console.log(`[ML] Detected ${result.detections.length} threats`);

    // Update progress
    await storage.updateVideoProgress(videoId, 50, 'processing');
    broadcast('videoProgress', { videoId, progress: 50, status: 'processing' });

    // Save detections to database and broadcast
    let detectionCount = 0;
    for (const detection of result.detections) {
      const threat: InsertThreat = {
        videoId,
        type: detection.type,
        severity: detection.severity,
        confidence: detection.confidence,
        timestamp: detection.timestamp,
        description: detection.description,
        boundingBox: detection.boundingBox || null,
        isInvestigated: false,
      };

      const savedThreat = await storage.createThreat(threat);
      
      // Broadcast only high/critical threats immediately
      if (detection.severity === 'high' || detection.severity === 'critical') {
        broadcast('threatAlert', savedThreat);
      }
      
      detectionCount++;
      
      // Update progress incrementally
      const progress = 50 + Math.floor((detectionCount / result.detections.length) * 30);
      await storage.updateVideoProgress(videoId, progress, 'processing');
      broadcast('videoProgress', { videoId, progress, status: 'processing' });
    }

    // Process audio (if available)
    await processAudioWithML(videoId, filePath, broadcast);

    // Mark as complete
    await storage.updateVideoProgress(videoId, 100, 'complete');
    broadcast('videoProgress', { videoId, progress: 100, status: 'complete' });

    console.log(`[ML] Processing complete for video ${videoId}`);
  } catch (error) {
    console.error('[ML] Error processing video:', error);
    await storage.updateVideoProgress(videoId, 0, 'failed');
    broadcast('videoProgress', { videoId, progress: 0, status: 'failed' });
  }
}

/**
 * Process audio track with Whisper + NLP
 */
async function processAudioWithML(
  videoId: number,
  filePath: string,
  broadcast: (type: string, payload: any) => void
): Promise<void> {
  try {
    console.log(`[ML] Extracting and analyzing audio...`);
    
    // Extract audio
    const formData = new FormData();
    formData.append('video', fs.createReadStream(filePath));

    const audioResponse = await fetch(`${ML_SERVICE_URL}/extract-audio`, {
      method: 'POST',
      body: formData as any,
      headers: formData.getHeaders(),
    });

    if (!audioResponse.ok) {
      console.log('[ML] No audio track or extraction failed');
      return;
    }

    const audioBuffer = await audioResponse.arrayBuffer();
    const audioPath = filePath.replace(path.extname(filePath), '.wav');
    fs.writeFileSync(audioPath, Buffer.from(audioBuffer));

    // Transcribe and analyze
    const transcribeFormData = new FormData();
    transcribeFormData.append('audio', fs.createReadStream(audioPath));

    const transcribeResponse = await fetch(`${ML_SERVICE_URL}/transcribe`, {
      method: 'POST',
      body: transcribeFormData as any,
      headers: transcribeFormData.getHeaders(),
    });

    if (transcribeResponse.ok) {
      const result = await transcribeResponse.json();
      console.log(`[ML] Transcription complete. Found ${result.threats.length} audio threats`);

      // Save audio threats
      for (const threat of result.threats) {
        const savedThreat = await storage.createThreat({
          videoId,
          type: 'speech',
          severity: threat.severity,
          confidence: threat.confidence,
          timestamp: threat.timestamp,
          description: threat.description,
          boundingBox: null,
          isInvestigated: false,
        });

        if (threat.severity === 'high' || threat.severity === 'critical') {
          broadcast('threatAlert', savedThreat);
        }
      }
    }

    // Cleanup
    if (fs.existsSync(audioPath)) {
      fs.unlinkSync(audioPath);
    }
  } catch (error) {
    console.error('[ML] Error processing audio:', error);
  }
}

/**
 * Process single frame (for real-time streaming)
 */
export async function processFrameWithML(
  videoId: number,
  frameBuffer: Buffer,
  timestamp: number
): Promise<MLDetection[]> {
  try {
    const formData = new FormData();
    formData.append('frame', frameBuffer, { filename: 'frame.jpg' });
    formData.append('timestamp', timestamp.toString());

    const response = await fetch(`${ML_SERVICE_URL}/detect/frame`, {
      method: 'POST',
      body: formData as any,
      headers: formData.getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`ML service error: ${response.statusText}`);
    }

    const result = await response.json();
    return result.detections;
  } catch (error) {
    console.error('[ML] Error processing frame:', error);
    return [];
  }
}

/**
 * Fallback simulation when ML service is unavailable
 */
async function simulateProcessing(
  videoId: number,
  broadcast: (type: string, payload: any) => void
): Promise<void> {
  let progress = 0;
  
  const interval = setInterval(async () => {
    progress += 10;
    
    // Simulate detections at intervals
    if (progress === 30) {
      const threat = await storage.createThreat({
        videoId,
        type: 'weapon',
        severity: 'critical',
        confidence: 0.95,
        timestamp: 3.5,
        description: '[SIMULATED] Weapon detected',
        boundingBox: { x: 120, y: 150, w: 200, h: 60 },
        isInvestigated: false,
      });
      broadcast('threatAlert', threat);
    }
    
    if (progress === 60) {
      const threat = await storage.createThreat({
        videoId,
        type: 'speech',
        severity: 'high',
        confidence: 0.88,
        timestamp: 8.2,
        description: '[SIMULATED] Suspicious speech detected',
        boundingBox: null,
        isInvestigated: false,
      });
      broadcast('threatAlert', threat);
    }
    
    const status = progress >= 100 ? 'complete' : 'processing';
    await storage.updateVideoProgress(videoId, progress, status);
    broadcast('videoProgress', { videoId, progress, status });
    
    if (progress >= 100) {
      clearInterval(interval);
    }
  }, 2000);
}
