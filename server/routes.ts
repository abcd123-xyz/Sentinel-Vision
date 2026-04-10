import express, { type Express } from "express";
import { type Server } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { setupAuth, registerAuthRoutes, isAuthenticated } from "./auth/local-auth";
import { processVideoWithML, checkMLService, syncWatchlistToML } from "./ml/processor";
import { httpPost } from "./ml/http-post";
import multer from "multer";
import path from "path";
import fs from "fs";
import bcrypt from "bcryptjs";
import { pool } from "./db";
import os from "os";

const uploadDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({ dest: uploadDir });

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // Ensure NSG tables exist before handling requests
  await (storage as any).ensureNsgTables?.();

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

  // Video routes (protected)
  app.get(api.videos.list.path, isAuthenticated, async (req: any, res) => {
    const userId = req.user?.id;
    const allVideos = await storage.getVideos();
    // Only show videos uploaded by this user
    // Videos with null uploaderId are legacy — assign them to admin or hide them
    const userVideos = allVideos.filter(v => v.uploaderId === userId);
    res.json(userVideos);
  });
  
  app.get(api.videos.get.path, isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });
    
    const videoThreats = await storage.getThreatsByVideo(id);
    res.json({ ...video, threats: videoThreats });
  });
  
  app.post(api.videos.upload.path, isAuthenticated, upload.single("video"), async (req: any, res) => {

    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }
    
    const uploaderId = req.user?.id || null;
    
    const video = await storage.createVideo({
      title: req.body.title || req.file.originalname,
      filename: req.file.filename,
      url: `/uploads/${req.file.filename}`,
      status: "pending",
      duration: 0,
      progress: 0,
      uploaderId
    });
    
    // Process video with real ML models
    const videoPath = path.join(process.cwd(), 'uploads', req.file.filename);
    processVideoWithML(video.id, videoPath, broadcast);
    
    res.status(201).json(video);
  });
  
  // Threats — filtered to current user's videos only
  app.get(api.threats.list.path, isAuthenticated, async (req: any, res) => {
    const userId = req.user?.id;
    const allThreats = await storage.getThreats();
    const allVideos = await storage.getVideos();

    // Get this user's video IDs
    const userVideoIds = new Set(
      allVideos.filter(v => v.uploaderId === userId).map(v => v.id)
    );

    // Filter threats to only those from user's videos
    const userThreats = allThreats.filter(t => userVideoIds.has(t.videoId));

    const threatsWithVideos = await Promise.all(userThreats.map(async (threat) => {
      const video = await storage.getVideo(threat.videoId);
      return { ...threat, video };
    }));
    res.json(threatsWithVideos);
  });
  
  app.patch(api.threats.investigate.path, isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    const { isInvestigated, isFalsePositive } = req.body;
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });

    const updated = await storage.investigateThreat(id, isInvestigated);
    if (!updated) return res.status(404).json({ message: "Threat not found" });

    // Send feedback to ML service for adaptive learning (non-blocking)
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';
    fetch(`${ML_SERVICE_URL}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        class_name: updated.type === 'weapon' ? 'knife' : updated.type,
        threat_type: updated.type,
        was_confirmed: isFalsePositive === true ? false : isInvestigated,
        confidence: updated.confidence,
      }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {}); // fire-and-forget

    res.json(updated);
  });
  
  // Delete individual threat
  app.delete("/api/threats/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await pool.query("DELETE FROM threats WHERE id = $1", [id]);
    res.json({ message: "Threat deleted" });
  });

  // Bulk delete all investigated threats
  app.delete("/api/threats/bulk/investigated", isAuthenticated, async (_req, res) => {
    const { rowCount } = await pool.query("DELETE FROM threats WHERE is_investigated = TRUE");
    res.json({ message: `Deleted ${rowCount} investigated threats` });
  });

  app.get(api.analytics.get.path, isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user?.id;
      const analytics = await (storage as any).getAnalyticsForUser(userId);
      res.json(analytics);
    } catch (error) {
      console.error("Analytics query error:", error);
      res.status(500).json({ message: "Failed to fetch analytics" });
    }
  });

  // Proxy live frame detection to ML service
  app.post("/api/ml/detect-frame", isAuthenticated, upload.single("frame"), async (req: any, res) => {
    if (!req.file) return res.status(400).json({ message: "No frame" });

    const filePath = req.file.path;
    try {
      const frameBuffer = fs.readFileSync(filePath);
      fs.unlinkSync(filePath);

      const FormDataNode = (await import('form-data')).default;
      const formData = new FormDataNode();
      formData.append('frame', frameBuffer, {
        filename: 'frame.jpg',
        contentType: 'image/jpeg',
      });
      formData.append('timestamp', req.body.timestamp || String(Date.now() / 1000));
      formData.append('video_id', req.body.video_id || 'live');

      const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';
      const { status, body } = await httpPost(`${ML_SERVICE_URL}/detect/frame`, formData, 8000);

      if (status < 200 || status >= 300) {
        console.error(`[ML] detect/frame ${status}: ${body.slice(0, 200)}`);
        return res.status(502).json({ message: 'ML service error', detections: [], tracks: [], rules: [] });
      }

      const data = JSON.parse(body);
      if (data.detections?.some((d: any) => d.severity === 'critical' || d.severity === 'high')) {
        broadcast('liveAlert', { source: 'live', ...data });
      }
      res.json(data);
    } catch (error: any) {
      if (fs.existsSync(filePath)) try { fs.unlinkSync(filePath); } catch {}
      console.error('[ML] detect-frame exception:', error?.message || error);
      res.status(502).json({ message: 'ML service unavailable', detections: [], tracks: [], rules: [] });
    }
  });

  // Get video heatmap
  app.get("/api/videos/:id/heatmap", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    try {
      const { rows } = await pool.query(`SELECT heatmap FROM videos WHERE id = $1`, [id]);
      if (!rows[0]?.heatmap) return res.status(404).json({ message: "No heatmap available" });
      res.json({ heatmap: rows[0].heatmap });
    } catch {
      res.status(404).json({ message: "No heatmap available" });
    }
  });

  // Start/stop RTSP or webcam stream via ML service
  app.post("/api/stream/start", isAuthenticated, async (req: any, res) => {
    const { url, stream_id } = req.body;
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';
    try {
      const mlRes = await fetch(`${ML_SERVICE_URL}/stream/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url || '0', stream_id }),
      });
      const data = await mlRes.json();
      res.json(data);
    } catch {
      res.status(502).json({ message: 'ML service unavailable' });
    }
  });

  app.post("/api/stream/stop", isAuthenticated, async (req: any, res) => {
    const { stream_id } = req.body;
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';
    try {
      const mlRes = await fetch(`${ML_SERVICE_URL}/stream/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stream_id }),
      });
      const data = await mlRes.json();
      res.json(data);
    } catch {
      res.status(502).json({ message: 'ML service unavailable' });
    }
  });

  app.get("/api/stream/latest/:stream_id", isAuthenticated, async (req, res) => {
    const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';
    try {
      const mlRes = await fetch(`${ML_SERVICE_URL}/stream/latest/${req.params.stream_id}`);
      const data = await mlRes.json();
      res.json(data);
    } catch {
      res.status(502).json({ detections: [], tracks: [], rules: [] });
    }
  });

  // ML service health check (proxied)
  app.get("/api/ml/health", isAuthenticated, async (req, res) => {
    const isHealthy = await checkMLService();
    res.json({
      status: isHealthy ? 'online' : 'offline',
      mode: isHealthy ? 'live' : 'simulation',
    });
  });

  // Change password
  app.patch("/api/user/password", isAuthenticated, async (req: any, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "Current password and new password are required" });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters" });
    }

    try {
      const userId = req.user?.id;
      if (!userId) return res.status(401).json({ message: "Not authenticated" });

      const result = await pool.query("SELECT * FROM users WHERE id = $1", [userId]);
      const user = result.rows[0];
      if (!user) return res.status(404).json({ message: "User not found" });

      // Verify current password (supports both hashed and plain-text)
      const isMatch = user.password.startsWith('$2')
        ? await bcrypt.compare(currentPassword, user.password)
        : user.password === currentPassword;

      if (!isMatch) {
        return res.status(401).json({ message: "Current password is incorrect" });
      }

      // Hash and save new password
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await pool.query("UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2", [hashedPassword, userId]);

      res.json({ message: "Password updated successfully" });
    } catch (error) {
      console.error("[AUTH] Password change error:", error);
      res.status(500).json({ message: "Failed to update password" });
    }
  });

  // Delete video + associated threats
  app.delete("/api/videos/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });

    const video = await storage.getVideo(id);
    if (!video) return res.status(404).json({ message: "Video not found" });

    // Delete threats first, then video
    await storage.deleteVideoAndThreats(id);

    // Delete file from disk
    const filePath = path.join(uploadDir, video.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    res.json({ message: "Video deleted" });
  });

  // ── WATCHLIST ──────────────────────────────────────────────────────────────
  app.get("/api/watchlist", isAuthenticated, async (_req, res) => {
    const list = await storage.getWatchlist();
    res.json(list);
  });

  app.post("/api/watchlist", isAuthenticated, upload.single("photo"), async (req: any, res) => {
    const { name, alias, threatLevel, notes } = req.body;
    if (!name || !threatLevel) return res.status(400).json({ message: "name and threatLevel are required" });

    const photo = req.file ? `/uploads/${req.file.filename}` : null;
    const entry = await storage.addWatchlistEntry({
      name, alias: alias || null, threatLevel, photo, notes: notes || null,
      addedBy: req.user?.id || "admin", isActive: true,
    });

    // Sync to ML face recognition DB (non-blocking)
    const photoPath = req.file ? path.join(uploadDir, req.file.filename) : null;
    syncWatchlistToML(name, threatLevel, notes || null, photoPath);

    res.status(201).json({ id: entry.id, success: true, message: "Added to watchlist" });
  });

  app.put("/api/watchlist/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const updated = await storage.updateWatchlistEntry(id, req.body);
    if (!updated) return res.status(404).json({ message: "Entry not found" });
    res.json({ success: true, message: "Updated" });
  });

  app.delete("/api/watchlist/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteWatchlistEntry(id);
    res.json({ success: true, message: "Deleted" });
  });

  // ── RESTRICTED ZONES ───────────────────────────────────────────────────────
  app.get("/api/zones", isAuthenticated, async (_req, res) => {
    const zones = await storage.getZones();
    res.json(zones);
  });

  app.post("/api/zones", isAuthenticated, async (req: any, res) => {
    const { name, coordinates, threatLevel, description } = req.body;
    if (!name || !coordinates) return res.status(400).json({ message: "name and coordinates are required" });
    const zone = await storage.addZone({
      name, coordinates, threatLevel: threatLevel || "high",
      description: description || null, isActive: true,
      createdBy: req.user?.id || "admin",
    });
    res.status(201).json({ id: zone.id, success: true, message: "Zone added" });
  });

  app.put("/api/zones/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const updated = await storage.updateZone(id, req.body);
    if (!updated) return res.status(404).json({ message: "Zone not found" });
    res.json({ success: true, message: "Updated" });
  });

  app.delete("/api/zones/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    await storage.deleteZone(id);
    res.json({ success: true, message: "Deleted" });
  });

  // ── INCIDENTS ──────────────────────────────────────────────────────────────
  app.get("/api/incidents", isAuthenticated, async (req, res) => {
    const { status, severity } = req.query as Record<string, string>;
    const incidents = await storage.getIncidents({ status, severity });
    res.json(incidents);
  });

  app.get("/api/incidents/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const incident = await storage.getIncident(id);
    if (!incident) return res.status(404).json({ message: "Incident not found" });
    res.json(incident);
  });

  app.post("/api/incidents", isAuthenticated, async (req: any, res) => {
    const { title, description, severity, assignedTo, relatedThreats } = req.body;
    if (!title || !description || !severity) {
      return res.status(400).json({ message: "title, description, and severity are required" });
    }
    const incident = await storage.createIncident({
      title, description, severity,
      status: "open",
      assignedTo: assignedTo || null,
      createdBy: req.user?.id || req.body.createdBy || "admin",
      relatedThreats: relatedThreats || null,
      actionsTaken: null,
    });
    res.status(201).json({ id: incident.id, success: true, message: "Incident created" });
  });

  app.put("/api/incidents/:id", isAuthenticated, async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ message: "Invalid ID" });
    const updated = await storage.updateIncident(id, req.body);
    if (!updated) return res.status(404).json({ message: "Incident not found" });
    res.json({ success: true, message: "Updated" });
  });

  // ── SYSTEM STATUS ──────────────────────────────────────────────────────────
  app.get("/api/system/status", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user?.id;
      const [allThreats, allVideos, watchlist] = await Promise.all([
        storage.getThreats(),
        storage.getVideos(),
        storage.getWatchlist(),
      ]);

      // Scope to current user's videos
      const userVideoIds = new Set(
        allVideos.filter(v => v.uploaderId === userId).map(v => v.id)
      );
      const userThreats = allThreats.filter(t => userVideoIds.has(t.videoId));
      const userVideos  = allVideos.filter(v => v.uploaderId === userId);

      const isMLHealthy = await checkMLService();
      const criticalThreats = userThreats.filter(t => t.severity === "critical" && !t.isInvestigated).length;
      const activeVideos    = userVideos.filter(v => v.status === "processing").length;

      res.json({
        activeVideos,
        totalThreats: userThreats.length,
        criticalThreats,
        mlServiceStatus: isMLHealthy ? "online" : "offline",
        voiceAssistantActive: false,
        watchlistSize: watchlist.length,
        systemHealth: {
          cpu: Math.round(os.loadavg()[0] * 10),
          memory: Math.round((1 - os.freemem() / os.totalmem()) * 100),
          disk: 0,
        },
        lastUpdate: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ message: "Failed to fetch system status" });
    }
  });

  app.get("/api/system/health", isAuthenticated, async (_req, res) => {
    const isMLHealthy = await checkMLService();
    res.json({
      status: "healthy",
      services: {
        database: "online",
        mlService: isMLHealthy ? "online" : "offline",
        voiceAssistant: "inactive",
      },
      uptime: process.uptime(),
      version: "1.0.0",
    });
  });

  // ── VOICE ASSISTANT PROXY ──────────────────────────────────────────────────
  app.post("/api/voice/start", isAuthenticated, async (req: any, res) => {
    try {
      const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:5001";
      const operator = req.user?.username || req.user?.firstName || "Operator";
      const mlRes = await fetch(`${ML_SERVICE_URL}/voice/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operator }),
      });
      if (!mlRes.ok) throw new Error("ML service error");
      const data = await mlRes.json();
      res.json(data);
    } catch {
      res.status(502).json({ success: false, message: "Voice assistant unavailable" });
    }
  });

  // Voice command result — ML service calls this to trigger UI actions
  app.post("/api/voice/action", async (req, res) => {
    const { action, payload } = req.body;
    // Broadcast to all connected WebSocket clients
    broadcast('voiceAction', { action, payload, timestamp: new Date().toISOString() });
    res.json({ success: true });
  });

  app.post("/api/voice/stop", isAuthenticated, async (_req, res) => {
    try {
      const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:5001";
      const mlRes = await fetch(`${ML_SERVICE_URL}/voice/stop`, { method: "POST" });
      if (!mlRes.ok) throw new Error("ML service error");
      const data = await mlRes.json();
      res.json(data);
    } catch {
      res.status(502).json({ success: false, message: "Voice assistant unavailable" });
    }
  });

  app.get("/api/voice/status", isAuthenticated, async (_req, res) => {
    try {
      const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:5001";
      const mlRes = await fetch(`${ML_SERVICE_URL}/health`);
      if (!mlRes.ok) throw new Error();
      const data: any = await mlRes.json();
      const active = data?.models?.voice_assistant === "active";
      res.json({ active, lastCommand: null, commandCount: 0 });
    } catch {
      res.json({ active: false, lastCommand: null, commandCount: 0 });
    }
  });

  return httpServer;
}

