import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { core } from "./core";
import { authMiddleware } from "./middleware/auth";
import me from "./routes/me";
import { anonymousShorten } from "./routes/shorten";
import type { Env } from "./types";

export type { Env } from "./types";

const app = new Hono<{ Bindings: Env }>();

app.onError(core.errorHandler);

// Global middleware
app.use("*", secureHeaders());
app.use(
  "*",
  cors({
    origin: ["https://qurl.nazarf.dev", "http://localhost:3000"],
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  }),
);

app.get("/", (c) => c.redirect(c.env.WEB_URL, 302));

// Health check
app.get("/health", (c) => c.json({ status: "ok" }));

// Auth middleware for protected routes
app.use("/api/shorten", authMiddleware);
app.use("/api/links/*", authMiddleware);
app.use("/api/links", authMiddleware);
app.use("/api/analytics/*", authMiddleware);
app.use("/api/me", authMiddleware);

// Public routes (no auth)
app.route("/", anonymousShorten);

// Authenticated routes
app.route("/", core.routes.links);
app.route("/", core.routes.analytics);
app.route("/", me);

// Redirect catch-all (must be last)
app.route("/", core.routes.redirect);

export default app;
