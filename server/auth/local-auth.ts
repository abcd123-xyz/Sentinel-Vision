import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import session from "express-session";
import type { Express, RequestHandler, Request, Response, NextFunction } from "express";
import { pool } from "../db";
import bcrypt from "bcryptjs";

// ── Rate limiter — max 5 failed attempts per IP per 15 minutes ────────────────
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): { allowed: boolean; retryAfter?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return { allowed: true };
  }
  if (entry.count >= 5) {
    return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count++;
  return { allowed: true };
}

function resetRateLimit(ip: string) {
  loginAttempts.delete(ip);
}

// ── Password strength check ───────────────────────────────────────────────────
function validatePassword(password: string): string | null {
  if (password.length < 8) return "Password must be at least 8 characters";
  if (!/[A-Z]/.test(password)) return "Password must contain at least one uppercase letter";
  if (!/[0-9]/.test(password)) return "Password must contain at least one number";
  return null; // valid
}

export function getSession() {
  return session({
    secret: process.env.SESSION_SECRET || "dev-secret-change-in-production",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: false,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  });
}

export async function setupAuth(app: Express) {
  app.use(getSession());
  app.use(passport.initialize());
  app.use(passport.session());

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        // Support login by username OR email
        const result = await pool.query(
          "SELECT * FROM users WHERE username = $1 OR email = $1 LIMIT 1",
          [username.toLowerCase()]
        );
        const user = result.rows[0];
        if (!user) return done(null, false, { message: "Invalid credentials" });

        const isMatch = user.password?.startsWith('$2')
          ? await bcrypt.compare(password, user.password)
          : user.password === password;
        if (!isMatch) return done(null, false, { message: "Invalid credentials" });

        return done(null, user);
      } catch (error) {
        return done(error);
      }
    })
  );

  passport.serializeUser((user: any, done) => done(null, user.id));

  passport.deserializeUser(async (id: string, done) => {
    try {
      const result = await pool.query("SELECT * FROM users WHERE id = $1 LIMIT 1", [id]);
      done(null, result.rows[0]);
    } catch (error) {
      done(error);
    }
  });
}

export function registerAuthRoutes(app: Express) {

  // ── Register ────────────────────────────────────────────────────────────────
  app.post("/api/register", async (req, res) => {
    const { username, password, email } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: "Username and password are required" });
    }
    if (username.length < 3) {
      return res.status(400).json({ message: "Username must be at least 3 characters" });
    }

    const pwError = validatePassword(password);
    if (pwError) return res.status(400).json({ message: pwError });

    // Validate email format if provided
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email format" });
    }

    try {
      const existing = await pool.query(
        "SELECT id FROM users WHERE username = $1 OR (email = $2 AND email IS NOT NULL)",
        [username.toLowerCase(), email?.toLowerCase() || null]
      );
      if (existing.rows.length > 0) {
        return res.status(409).json({ message: "Username or email already taken" });
      }

      const hashed = await bcrypt.hash(password, 12); // cost 12 for security
      const id = `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const { rows } = await pool.query(
        `INSERT INTO users (id, username, password, email, created_at, updated_at)
         VALUES ($1, $2, $3, $4, NOW(), NOW()) RETURNING *`,
        [id, username.toLowerCase(), hashed, email?.toLowerCase() || null]
      );
      req.logIn(rows[0], (err) => {
        if (err) return res.status(500).json({ message: "Account created but login failed" });
        return res.status(201).json({ message: "Account created", user: rows[0] });
      });
    } catch (err) {
      console.error("[AUTH] Register error:", err);
      res.status(500).json({ message: "Registration failed" });
    }
  });

  // ── Login (with rate limiting) ───────────────────────────────────────────────
  app.post("/api/login", (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const { allowed, retryAfter } = checkRateLimit(ip);

    if (!allowed) {
      return res.status(429).json({
        message: `Too many failed attempts. Try again in ${Math.ceil(retryAfter! / 60)} minutes.`
      });
    }

    passport.authenticate("local", (err: any, user: any, info: any) => {
      if (err) return res.status(500).json({ message: "Internal server error" });
      if (!user) {
        return res.status(401).json({ message: info?.message || "Invalid credentials" });
      }
      req.logIn(user, (err) => {
        if (err) return res.status(500).json({ message: "Login failed" });
        resetRateLimit(ip); // clear attempts on success
        return res.json({ message: "Login successful", user });
      });
    })(req, res, next);
  });

  // ── Logout ───────────────────────────────────────────────────────────────────
  app.post("/api/logout", (req, res) => {
    req.logout(() => res.json({ message: "Logout successful" }));
  });

  // ── Current user ─────────────────────────────────────────────────────────────
  app.get("/api/user", (req, res) => {
    if (req.isAuthenticated()) {
      res.json({ user: req.user });
    } else {
      res.status(401).json({ message: "Not authenticated" });
    }
  });
}

export const isAuthenticated: RequestHandler = (req, res, next) => {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ message: "Unauthorized" });
};
