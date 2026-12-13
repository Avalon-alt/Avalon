import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { buildConversationView, deleteConversation, listConversations } from "./store";

const withSession = publicProcedure.use(({ ctx, next }) => {
  const header = ctx.req.headers["x-avalon-session"];
  const sessionKey = Array.isArray(header) ? header[0] : header;
  if (typeof sessionKey !== "string" || sessionKey.length < 8 || sessionKey.length > 64) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A session key is required." });
  }
  return next({ ctx: { ...ctx, sessionKey } });
});

export const avalonRouter = router({
  conversations: router({
    list: withSession.query(({ ctx }) => listConversations(ctx.sessionKey)),

    get: withSession
      .input(z.object({ id: z.string().min(6).max(24) }))
      .query(async ({ ctx, input }) => {
        const view = await buildConversationView(input.id, ctx.sessionKey);
        if (!view) throw new TRPCError({ code: "NOT_FOUND", message: "Conversation not found." });
        return view;
      }),

    delete: withSession
      .input(z.object({ id: z.string().min(6).max(24) }))
      .mutation(async ({ ctx, input }) => {
        const deleted = await deleteConversation(input.id, ctx.sessionKey);
        if (!deleted) throw new TRPCError({ code: "NOT_FOUND", message: "Conversation not found." });
        return { ok: true } as const;
      }),
  }),
});
