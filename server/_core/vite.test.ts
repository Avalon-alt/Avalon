import express from "express";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serveStatic as serveVercel } from "./static.js";
import { serveStatic as serveNode } from "./vite.js";

describe.each([
  ["Node server (vite.ts)", serveNode],
  ["Vercel entry (static.ts)", serveVercel],
])("production static asset fallback: %s", (_name, serveStatic) => {
  let staticRoot: string;
  let server: Server;
  let origin: string;

  beforeEach(async () => {
    staticRoot = await mkdtemp(path.join(os.tmpdir(), "avalon-static-"));
    await mkdir(path.join(staticRoot, "assets"));
    await writeFile(path.join(staticRoot, "index.html"), "<!doctype html><div id=\"root\"></div>");
    await writeFile(path.join(staticRoot, "assets", "app.js"), "console.log('app');");

    const app = express();
    serveStatic(app, staticRoot);
    server = app.listen(0);
    await new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port");
    origin = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()));
      });
    }
    if (staticRoot) await rm(staticRoot, { recursive: true, force: true });
  });

  it("returns an explicit 404 for a missing hashed asset instead of the SPA HTML", async () => {
    const response = await fetch(`${origin}/assets/missing-hash.js`);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toMatch(/^text\/plain/);
    expect(await response.text()).toBe("Asset not found");
  });

  it("continues to serve existing assets and route requests through the SPA shell", async () => {
    const asset = await fetch(`${origin}/assets/app.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toMatch(/javascript/);
    expect(await asset.text()).toBe("console.log('app');");

    const route = await fetch(`${origin}/conversation/example`);
    expect(route.status).toBe(200);
    expect(route.headers.get("content-type")).toMatch(/^text\/html/);
    expect(await route.text()).toContain('<div id="root"></div>');
  });
});
