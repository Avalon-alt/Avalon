import express, { type Express } from "express";
import fs from "node:fs";
import path from "node:path";

// Used by the Vercel entry point (/index.ts). server/_core/vite.ts has its own copy for the Node server.
export function serveStatic(app: Express, staticRoot?: string) {
  const distPath = staticRoot ?? path.resolve(process.cwd(), "public");
  if (!fs.existsSync(distPath)) {
    console.error(`Could not find the build directory: ${distPath}, make sure to build the client first`);
  }

  app.use(express.static(distPath));

  // Never let the SPA fallback turn a missing JavaScript/CSS asset into HTTP 200 HTML.
  app.use("/assets", (_req, res) => {
    res.status(404).type("text/plain").send("Asset not found");
  });

  app.get("/404", (_req, res) => {
    res.status(404).sendFile(path.resolve(distPath, "index.html"));
  });
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
