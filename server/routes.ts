import express, { type Express } from "express";
import { type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { setupAuth, registerAuthRoutes } from "./replit_integrations/auth";
import multer from "multer";
import path from "path";
import fs from "fs";

const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({ dest: uploadDir });

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  await setupAuth(app);
  registerAuthRoutes(app);
  
  // Serve uploaded files
  app.use("/uploads", express.static(uploadDir));
  
  // Setup WebSocket Server
  const wss = new WebSocketServer({ server: httpServer, path: "/ws" });
  
  wss.on("connection", (socket) => {
    console.log("Client connected via WebSocket");
  });
  
  const broadcast = (type: string, payload: any) => {
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type, payload }));
      }
    });
  };

  // Video routes
  app.get(api.videos.list.path, async (req, res) => {
    const allVideos = await storage.getVideos();
    res.json(allVideos);
  });
  
  app.get(api.videos.get.path, async (req, res) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });
    
    const videoThreats = await storage.getThreatsByVideo(id);
    res.json({ ...video, threats: videoThreats });
  });
  
  app.post(api.videos.upload.path, upload.single("file"), async (req: any, res) => {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }
    
    const uploaderId = req.user?.claims?.sub || null;
    
    const video = await storage.createVideo({
      title: req.body.title || req.file.originalname,
      filename: req.file.filename,
      url: `/uploads/${req.file.filename}`,
      status: "pending",
      duration: 0,
      progress: 0,
      uploaderId
    });
    
    // Simulate ML/NLP processing queue
    simulateProcessing(video.id, broadcast);
    
    res.status(201).json(video);
  });
  
  app.get(api.threats.list.path, async (req, res) => {
    const allThreats = await storage.getThreats();
    const threatsWithVideos = await Promise.all(allThreats.map(async (threat) => {
      const video = await storage.getVideo(threat.videoId);
      return { ...threat, video };
    }));
    res.json(threatsWithVideos);
  });
  
  app.patch(api.threats.investigate.path, async (req, res) => {
    const id = parseInt(req.params.id);
    const { isInvestigated } = req.body;
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    
    const updated = await storage.investigateThreat(id, isInvestigated);
    if (!updated) return res.status(404).json({ message: "Threat not found" });
    res.json(updated);
  });
  
  app.get(api.analytics.get.path, async (req, res) => {
    // Dummy analytics data simulating YOLO/Whisper output aggregates
    res.json({
      threatsOverTime: [
        { date: "2026-02-15", count: 12 },
        { date: "2026-02-16", count: 19 },
        { date: "2026-02-17", count: 15 },
        { date: "2026-02-18", count: 25 },
        { date: "2026-02-19", count: 22 },
        { date: "2026-02-20", count: 30 },
      ],
      threatTypes: [
        { type: "weapon", count: 45 },
        { type: "face", count: 120 },
        { type: "vehicle", count: 32 },
        { type: "speech", count: 18 },
      ],
      severityBreakdown: [
        { severity: "low", count: 100 },
        { severity: "medium", count: 65 },
        { severity: "high", count: 35 },
        { severity: "critical", count: 15 },
      ]
    });
  });

  return httpServer;
}

async function simulateProcessing(videoId: number, broadcast: (type: string, payload: any) => void) {
  let progress = 0;
  
  const interval = setInterval(async () => {
    progress += 10;
    
    // Simulate YOLOv8/BERT/Whisper detections at certain intervals
    if (progress === 30) {
      const threat = await storage.createThreat({
        videoId,
        type: "weapon",
        severity: "critical",
        confidence: 0.95,
        timestamp: 3.5,
        description: "[YOLOv8] Automatic weapon (AK-47) detected in frame",
        boundingBox: { x: 120, y: 150, w: 200, h: 60 },
        isInvestigated: false
      });
      broadcast("threatAlert", threat);
    }
    
    if (progress === 60) {
      const threat = await storage.createThreat({
        videoId,
        type: "speech",
        severity: "high",
        confidence: 0.88,
        timestamp: 8.2,
        description: "[Whisper+BERT] Suspicious vocalization: 'Drop the weapons'",
        boundingBox: null,
        isInvestigated: false
      });
      broadcast("threatAlert", threat);
    }
    
    if (progress === 80) {
      const threat = await storage.createThreat({
        videoId,
        type: "face",
        severity: "medium",
        confidence: 0.91,
        timestamp: 12.0,
        description: "[YOLOv8] Unrecognized subject entering restricted zone",
        boundingBox: { x: 300, y: 50, w: 100, h: 100 },
        isInvestigated: false
      });
      broadcast("threatAlert", threat);
    }

    const status = progress >= 100 ? "complete" : "processing";
    await storage.updateVideoProgress(videoId, progress, status);
    
    broadcast("videoProgress", { videoId, progress, status });
    
    if (progress >= 100) {
      clearInterval(interval);
    }
  }, 2000);
}
