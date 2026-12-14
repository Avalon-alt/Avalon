import "dotenv/config";
import express from "express";
import { createApp } from "./server/_core/app.js";
import { serveStatic } from "./server/_core/static.js";

const app = createApp(express());
serveStatic(app);

export default app;
