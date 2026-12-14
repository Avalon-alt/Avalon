import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema.js";
import { sdk } from "./sdk.js";
import { authenticateSupabaseToken } from "../avalon/supabase.js";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  supabase?: Awaited<ReturnType<typeof authenticateSupabaseToken>>;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  const authHeader = opts.req.headers.authorization;
  const token = typeof authHeader === "string" && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const supabase = await authenticateSupabaseToken(token);
  let user: User | null = null;
  try { user = await sdk.authenticateRequest(opts.req); } catch { user = null; }
  return { req: opts.req, res: opts.res, user, supabase: supabase ?? undefined };
}
