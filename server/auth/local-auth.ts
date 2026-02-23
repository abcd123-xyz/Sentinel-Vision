import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import session from "express-session";
import type { Express, RequestHandler } from "express";
import { pool } from "../db";

// Simple session configuration for development
export function getSession() {
  return session({
    secret: process.env.SESSION_SECRET || "dev-secret-change-in-production",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: false, // Set to true in production with HTTPS
      maxAge: 7 * 24 * 60 * 60 * 1000, // 1 week
    },
  });
}

export async function setupAuth(app: Express) {
  app.use(getSession());
  app.use(passport.initialize());
  app.use(passport.session());

  // Local strategy for username/password authentication
  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        console.log("[AUTH] Looking up user:", username);
        const result = await pool.query(
          "SELECT * FROM users WHERE username = $1 LIMIT 1",
          [username]
        );
        console.log("[AUTH] Query result:", result.rows);
        const user = result.rows[0];

        if (!user) {
          console.log("[AUTH] User not found:", username);
          return done(null, false, { message: "Incorrect username" });
        }

        console.log("[AUTH] User found:", { id: user.id, username: user.username, hasPassword: !!user.password });
        console.log("[AUTH] Comparing passwords - DB:", user.password, "Input:", password);

        // Simple password check (in production, use bcrypt)
        if (user.password !== password) {
          console.log("[AUTH] Password mismatch");
          return done(null, false, { message: "Incorrect password" });
        }

        console.log("[AUTH] Password match - authentication successful");
        return done(null, user);
      } catch (error) {
        console.error("[AUTH] Database error:", error);
        return done(error);
      }
    })
  );

  passport.serializeUser((user: any, done) => {
    done(null, user.id);
  });

  passport.deserializeUser(async (id: string, done) => {
    try {
      const result = await pool.query(
        "SELECT * FROM users WHERE id = $1 LIMIT 1",
        [id]
      );
      const user = result.rows[0];
      done(null, user);
    } catch (error) {
      console.error("[AUTH] Deserialize error:", error);
      done(error);
    }
  });
}

export function registerAuthRoutes(app: Express) {
  // Login endpoint
  app.post("/api/login", (req, res, next) => {
    console.log("[AUTH] Login attempt:", { username: req.body.username });
    passport.authenticate("local", (err: any, user: any, info: any) => {
      if (err) {
        console.log("[AUTH] Login error:", err);
        return res.status(500).json({ message: "Internal server error" });
      }
      if (!user) {
        console.log("[AUTH] Login failed:", info);
        return res.status(401).json({ message: info?.message || "Invalid credentials" });
      }
      req.logIn(user, (err) => {
        if (err) {
          console.log("[AUTH] Session error:", err);
          return res.status(500).json({ message: "Login failed" });
        }
        console.log("[AUTH] Login successful for user:", user.id);
        return res.json({ message: "Login successful", user });
      });
    })(req, res, next);
  });

  // Logout endpoint
  app.post("/api/logout", (req, res) => {
    req.logout(() => {
      res.json({ message: "Logout successful" });
    });
  });

  // Check auth status
  app.get("/api/user", (req, res) => {
    if (req.isAuthenticated()) {
      res.json({ user: req.user });
    } else {
      res.status(401).json({ message: "Not authenticated" });
    }
  });
}

export const isAuthenticated: RequestHandler = (req, res, next) => {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ message: "Unauthorized" });
};
