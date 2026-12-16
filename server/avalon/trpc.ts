import { TRPCError } from "@trpc/server";
import { generateAva05, ava05Info } from "./ava05.js";
import { z } from "zod";
import { router, publicProcedure } from "../_core/trpc.js";
import { buildConversationView, deleteConversation, listConversations } from "./store.js";
import { withSupabaseRequest } from "./supabase.js";

const withSession = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.supabase) throw new TRPCError({ code: "UNAUTHORIZED", message: "A valid Avalon anonymous session is required." });
  return withSupabaseRequest(ctx.supabase, () => next({ ctx: { ...ctx, sessionKey: ctx.supabase!.user.id } }));
});
export const avalonRouter = router({
  ava05: router({
    info: publicProcedure.query(() => ava05Info),
    generate: publicProcedure.input(z.object({ prompt: z.string().min(1).max(500) })).mutation(({ input }) => generateAva05(input.prompt)),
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
