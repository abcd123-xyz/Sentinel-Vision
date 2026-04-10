/**
 * Spawns the Python ML service as a managed child process.
 * - Auto-detects venv or system python
 * - Pipes stdout/stderr through the Node logger
 * - Restarts on crash (up to MAX_RESTARTS)
 * - Resolves once the /health endpoint responds
 */

import { spawn, type ChildProcess } from "child_process";
import path from "path";
import fs from "fs";

const ML_DIR        = path.join(process.cwd(), "ml-service");
const ML_PORT       = parseInt(process.env.ML_SERVICE_PORT || "5001", 10);
const MAX_RESTARTS  = 5;
const HEALTH_URL    = `http://localhost:${ML_PORT}/health`;

let _proc: ChildProcess | null = null;
let _restarts = 0;
let _stopping = false;

function resolvePython(): string {
  // Prefer venv inside ml-service
  const candidates = [
    path.join(ML_DIR, "venv", "Scripts", "python.exe"),   // Windows venv
    path.join(ML_DIR, "venv", "bin", "python"),            // Unix venv
    path.join(ML_DIR, ".venv", "Scripts", "python.exe"),
    path.join(ML_DIR, ".venv", "bin", "python"),
    "python",   // system fallback
    "python3",
  ];
  for (const p of candidates) {
    if (p === "python" || p === "python3") return p;   // let OS resolve
    if (fs.existsSync(p)) return p;
  }
  return "python";
}

function tag(line: string) {
  const ts = new Date().toLocaleTimeString("en-US", { hour12: true, hour: "numeric", minute: "2-digit", second: "2-digit" });
  return `${ts} [ml-service] ${line}`;
}

function startProcess(): ChildProcess {
  const python = resolvePython();
  const script = path.join(ML_DIR, "app.py");

  console.log(tag(`Starting → ${python} ${script}`));

  const proc = spawn(python, [script], {
    cwd: ML_DIR,
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  proc.stdout?.on("data", (d: Buffer) =>
    d.toString().split("\n").filter(Boolean).forEach(l => console.log(tag(l)))
  );
  proc.stderr?.on("data", (d: Buffer) =>
    d.toString().split("\n").filter(Boolean).forEach(l => console.error(tag(l)))
  );

  proc.on("exit", (code, signal) => {
    if (_stopping) return;
    console.error(tag(`Exited (code=${code} signal=${signal})`));
    if (_restarts < MAX_RESTARTS) {
      _restarts++;
      const delay = Math.min(2000 * _restarts, 15000);
      console.log(tag(`Restarting in ${delay / 1000}s (attempt ${_restarts}/${MAX_RESTARTS})…`));
      setTimeout(() => { _proc = startProcess(); }, delay);
    } else {
      console.error(tag("Max restarts reached. ML service will not be restarted."));
    }
  });

  return proc;
}

async function waitForHealth(timeoutMs = 60_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return true;
    } catch { /* not ready yet */ }
    await new Promise(r => setTimeout(r, 1500));
  }
  return false;
}

export async function startMLService(): Promise<void> {
  const script = path.join(ML_DIR, "app.py");
  if (!fs.existsSync(script)) {
    console.warn(tag("app.py not found — ML service will not start."));
    return;
  }

  _proc = startProcess();

  console.log(tag("Waiting for ML service to become healthy…"));
  const ready = await waitForHealth(90_000);   // 90s timeout for model loading
  if (ready) {
    _restarts = 0;
    console.log(tag("✓ ML service is healthy and ready."));
  } else {
    console.warn(tag("⚠ ML service did not become healthy within 90s. Continuing anyway."));
  }
}

export function stopMLService(): void {
  _stopping = true;
  if (_proc) {
    _proc.kill("SIGTERM");
    _proc = null;
  }
}
