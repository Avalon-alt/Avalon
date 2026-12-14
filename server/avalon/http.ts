import type { Express } from "express";
import { z } from "zod";
import { runAvalon } from "./agent.js";
import {
  createConversation,
  createMessage,
  getConversationForSession,
  getFileForSession,
  touchConversation,
} from "./store.js";
import { fallbackTitle } from "./title.js";
import { authenticateSupabaseToken, withSupabaseRequest } from "./supabase.js";

const requestSchema = z.object({
  conversationId: z.string().min(6).max(24).nullish(),
  text: z.string().trim().min(1).max(8000),
  depth: z.enum(["auto", "instant", "extended"]).default("auto"),
  verifier: z.boolean().default(true),
  timeZone: z.string().max(64).optional(),
});

const activeRuns = new Map<string, AbortController>();
const runHistory = new Map<string, number[]>();
const MAX_RUNS_PER_HOUR = 60;

function overRateLimit(sessionKey: string): boolean {
  const now = Date.now();
  const recent = (runHistory.get(sessionKey) ?? []).filter(time => now - time < 3_600_000);
  if (recent.length >= MAX_RUNS_PER_HOUR) {
    runHistory.set(sessionKey, recent);
    return true;
  }
  recent.push(now);
  runHistory.set(sessionKey, recent);
  return false;
}

export function registerAvalonRoutes(app: Express): void {
  app.post("/api/chat/stream", async (req, res) => {
    const auth = await authenticateSupabaseToken(typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ") ? req.headers.authorization.slice(7) : "");
    if (!auth) { res.status(401).json({ error: "A valid anonymous session is required." }); return; }
    await withSupabaseRequest(auth, async () => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Send a message of 1–8,000 characters with a valid session key.",
      });
      return;
    }
    const { text, depth, verifier, timeZone } = parsed.data;
    const sessionKey = auth.user.id;

    try {
      let conversationId = parsed.data.conversationId ?? null;
      if (conversationId) {
        const existing = await getConversationForSession(conversationId, sessionKey);
        if (!existing) {
          res.status(404).json({ error: "That conversation was not found." });
          return;
        }
      } else {
        conversationId = await createConversation(sessionKey, fallbackTitle(text));
      }

      const convId = conversationId;
      if (activeRuns.has(convId)) {
        res.status(409).json({ error: "Avalon is already working on this conversation." });
        return;
      }
      if (overRateLimit(sessionKey)) {
        res.status(429).json({ error: "That is a lot of runs in one hour. Take a short pause and try again." });
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders?.();

      let closed = false;
      const send = (event: unknown) => {
        if (closed) return;
        try {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        } catch {
          closed = true;
        }
      };

      const controller = new AbortController();
      activeRuns.set(convId, controller);

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          res.write(": ping\n\n");
        } catch {
          closed = true;
        }
      }, 15_000);

      res.on("close", () => {
        closed = true;
        clearInterval(heartbeat);
        controller.abort();
      });

      try {
        const userMessageId = await createMessage({
          conversationId: convId,
          role: "user",
          content: text,
          status: "done",
        });
        await touchConversation(convId);
        await runAvalon({
          conversationId: convId,
          userMessageId,
          userText: text,
          depthPreference: depth,
          verifierEnabled: verifier,
          timeZone,
          emit: send,
          signal: controller.signal,
        });
      } catch (error) {
        console.error("[Avalon] Chat stream failed:", error);
        send({ type: "error", message: "Avalon couldn't start this run. Try again." });
      } finally {
        clearInterval(heartbeat);
        activeRuns.delete(convId);
        if (!closed) {
          try {
            res.end();
          } catch {
            // already closed
          }
        }
      }
    } catch (error) {
      console.error("[Avalon] Chat request failed:", error);
      if (!res.headersSent) res.status(500).json({ error: "Avalon couldn't start this run." });
    }
    });
  });

  app.get("/api/files/:id", async (req, res) => {
    const auth = await authenticateSupabaseToken(typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Bearer ") ? req.headers.authorization.slice(7) : "");
    if (!auth) { res.status(404).json({ error: "File not found." }); return; }
    await withSupabaseRequest(auth, async () => {
    const sessionKey = auth.user.id;
    const fileId = req.params.id ?? "";
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(fileId)) {
      res.status(404).json({ error: "File not found." });
      return;
    }
    try {
      const file = await getFileForSession(fileId, sessionKey);
      if (!file) {
        res.status(404).json({ error: "File not found." });
        return;
      }
      const asciiName = file.filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
      res.setHeader("Content-Type", `${file.mime}; charset=utf-8`);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.send(Buffer.from(file.content, "utf8"));
    } catch (error) {
      console.error("[Avalon] File download failed:", error);
      res.status(500).json({ error: "The file could not be read." });
    }
    });
  });
}
