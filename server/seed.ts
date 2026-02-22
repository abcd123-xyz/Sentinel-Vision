import { storage } from "./storage";

async function runSeed() {
  console.log("Seeding database...");
  const videos = await storage.getVideos();
  if (videos.length === 0) {
    const v1 = await storage.createVideo({
      title: "Sample Surveillance 1",
      filename: "demo1.mp4",
      url: "/demo/demo1.mp4",
      status: "complete",
      duration: 120,
      progress: 100,
    });
    
    await storage.createThreat({
      videoId: v1.id,
      type: "weapon",
      severity: "critical",
      confidence: 0.98,
      timestamp: 45.2,
      description: "Assault Rifle detected",
      boundingBox: { x: 50, y: 100, w: 200, h: 50 },
      isInvestigated: false
    });

    const v2 = await storage.createVideo({
      title: "Bodycam Footage B",
      filename: "demo2.mp4",
      url: "/demo/demo2.mp4",
      status: "complete",
      duration: 300,
      progress: 100,
    });
    
    await storage.createThreat({
      videoId: v2.id,
      type: "face",
      severity: "high",
      confidence: 0.92,
      timestamp: 112.5,
      description: "Watchlist match: Subject X",
      boundingBox: { x: 150, y: 50, w: 100, h: 100 },
      isInvestigated: false
    });

    const v3 = await storage.createVideo({
      title: "Drone Feed Sector 7",
      filename: "demo3.mp4",
      url: "/demo/demo3.mp4",
      status: "complete",
      duration: 450,
      progress: 100,
    });
    
    await storage.createThreat({
      videoId: v3.id,
      type: "speech",
      severity: "high",
      confidence: 0.89,
      timestamp: 210.0,
      description: "Suspicious commands detected via Whisper",
      boundingBox: null,
      isInvestigated: false
    });

    console.log("Database seeded successfully with 3 sample videos.");
  } else {
    console.log("Database already contains videos. Skipping seed.");
  }
}

runSeed().catch(console.error);