import { TRPCError } from "@trpc/server";
import { ava05Info } from "./ava05.js";
import { runAva05WithTools } from "./ava05-agent.js";
import { z } from "zod";
import { router, publicProcedure } from "../_core/trpc.js";
import { buildConversationView, deleteConversation, listConversations } from "./store.js";
import { withSupabaseRequest } from "./supabase.js";

const withSession = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.supabase) throw new TRPCError({ code: "UNAUTHORIZED", message: "A valid Avalon anonymous session is required." });
  return withSupabaseRequest(ctx.supabase, () => next({ ctx: { ...ctx, sessionKey: ctx.supabase!.user.id } }));
});
const ava05RunHistory = new Map<string, number[]>();

function overAva05RateLimit(sessionKey: string): boolean {
  const now = Date.now();
  const recent = (ava05RunHistory.get(sessionKey) ?? []).filter(time => now - time < 3_600_000);
  if (recent.length >= 60) {
    ava05RunHistory.set(sessionKey, recent);
    return true;
  }
  recent.push(now);
  ava05RunHistory.set(sessionKey, recent);
  return false;
}

export const avalonRouter = router({
  ava05: router({
    info: publicProcedure.query(() => ava05Info),
    generate: withSession.input(z.object({ prompt: z.string().trim().min(1).max(500) })).mutation(({ input, ctx }) => {
      if (overAva05RateLimit(ctx.sessionKey)) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Ava 0.05 is receiving many test runs. Please try again later." });
      }
      return runAva05WithTools(input.prompt);
    }),
  }),
  conversations: router({
    list: withSession.query(({ ctx }) => listConversations(ctx.sessionKey)),
    get: withSession.input(z.object({ id: z.string().min(6).max(24) })).query(async ({ctx,input}) => {
      const view=await buildConversationView(input.id,ctx.sessionKey); if(!view) throw new TRPCError({code:"NOT_FOUND",message:"Conversation not found."}); return view;
    }),
    delete: withSession.input(z.object({ id: z.string().min(6).max(24) })).mutation(async ({ctx,input})=>{
      const deleted=await deleteConversation(input.id,ctx.sessionKey); if(!deleted)throw new TRPCError({code:"NOT_FOUND",message:"Conversation not found."}); return {ok:true} as const;
    }),
  }),
});
