import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { authenticateSupabaseToken } from "./supabase.js";

describe("Supabase persistence security", () => {
  it("rejects a request unless Supabase validates the bearer token", async () => {
    await expect(authenticateSupabaseToken("")).resolves.toBeNull();
    // Invalid configuration and invalid tokens fail closed; neither yields a scoped client.
    await expect(authenticateSupabaseToken("not-a-jwt")).resolves.toBeNull();
  });

  it("defines authenticated-only owner policies on every table, including derived child ownership", async () => {
    const sql = await readFile(new URL("../../supabase/migrations/20261213000100_avalon_conversations.sql", import.meta.url), "utf8");
    for (const table of ["avalon_conversations", "avalon_messages", "avalon_tool_events", "avalon_sources", "avalon_files"]) {
      expect(sql).toContain(`alter table public.%I enable row level security`);
      expect(sql).toContain(`grant select, insert, update, delete on public.%I to authenticated`);
      expect(sql).toContain(`drop policy if exists ${table}_owner`);
    }
    expect(sql).toContain("owner_id = (select auth.uid())");
    expect(sql).toContain("join public.avalon_conversations c on c.id = m.conversation_id");
    expect(sql).toContain("references public.avalon_conversations(id) on delete cascade");
    expect(sql).not.toContain("service_role");
  });
});
