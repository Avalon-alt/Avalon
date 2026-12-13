import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "../db";
import {
  conversations,
  files,
  messages,
  sources,
  toolEvents,
} from "../../drizzle/schema";
import type {
  ConversationSummary,
  ConversationView,
  FileView,
  MessageView,
  SourceView,
  ToolEventView,
  VerificationStatus,
} from "@shared/avalon";
import type { Depth } from "./prompt";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("The database is not available.");
  return db;
}

export function newId(): string {
  return nanoid(21);
}

export async function createConversation(sessionKey: string, title = "Untitled"): Promise<string> {
  const db = await requireDb();
  const id = newId();
  await db.insert(conversations).values({ id, sessionKey, title });
  return id;
}

export async function updateConversationTitle(id: string, title: string): Promise<void> {
  const db = await requireDb();
  await db.update(conversations).set({ title: title.slice(0, 160) }).where(eq(conversations.id, id));
}

export async function touchConversation(id: string): Promise<void> {
  const db = await requireDb();
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, id));
}

export async function getConversation(id: string) {
  const db = await requireDb();
  const rows = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getConversationForSession(id: string, sessionKey: string) {
  const conversation = await getConversation(id);
  if (!conversation || conversation.sessionKey !== sessionKey) return null;
  return conversation;
}

export async function listConversations(sessionKey: string): Promise<ConversationSummary[]> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(conversations)
    .where(eq(conversations.sessionKey, sessionKey))
    .orderBy(desc(conversations.updatedAt))
    .limit(60);
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function deleteConversation(id: string, sessionKey: string): Promise<boolean> {
  const db = await requireDb();
  const conversation = await getConversationForSession(id, sessionKey);
  if (!conversation) return false;

  const messageRows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.conversationId, id));
  const ids = messageRows.map(row => row.id);
  if (ids.length > 0) {
    await db.delete(toolEvents).where(inArray(toolEvents.messageId, ids));
    await db.delete(sources).where(inArray(sources.messageId, ids));
    await db.delete(files).where(inArray(files.messageId, ids));
    await db.delete(messages).where(eq(messages.conversationId, id));
  }
  await db.delete(conversations).where(eq(conversations.id, id));
  return true;
}

export async function createMessage(input: {
  id?: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  status?: "running" | "done" | "error";
  depth?: Depth | null;
  verifierEnabled?: boolean;
}): Promise<string> {
  const db = await requireDb();
  const id = input.id ?? newId();
  await db.insert(messages).values({
    id,
    conversationId: input.conversationId,
    role: input.role,
    content: input.content,
    status: input.status ?? "done",
    depth: input.depth ?? null,
    verifierEnabled: input.verifierEnabled ?? true,
  });
  return id;
}

export async function updateMessage(
  id: string,
  patch: {
    content?: string;
    status?: "running" | "done" | "error";
    verificationStatus?: VerificationStatus | null;
    verificationIssues?: string | null;
    durationMs?: number;
    model?: string;
  },
): Promise<void> {
  const db = await requireDb();
  await db.update(messages).set(patch).where(eq(messages.id, id));
}

export async function getHistory(
  conversationId: string,
  limit: number,
  excludeId?: string,
): Promise<Array<{ role: "user" | "assistant"; content: string }>> {
  const db = await requireDb();
  const rows = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), eq(messages.status, "done")))
    .orderBy(asc(messages.createdAt))
    .limit(200);

  return rows
    .filter(row => row.id !== excludeId)
    .filter(row => (row.content ?? "").trim().length > 0)
    .slice(-limit)
    .map(row => ({ role: row.role, content: row.content ?? "" }));
}

export async function countMessages(conversationId: string): Promise<number> {
  const db = await requireDb();
  const rows = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.conversationId, conversationId));
  return rows.length;
}

export async function addToolEvent(input: {
  messageId: string;
  seq: number;
  name: string;
  argsSummary: string;
  status: "running" | "done" | "error";
}): Promise<number> {
  const db = await requireDb();
  const [result] = await db.insert(toolEvents).values({
    messageId: input.messageId,
    seq: input.seq,
    name: input.name,
    argsSummary: input.argsSummary.slice(0, 500),
    status: input.status,
  });
  return Number(result.insertId);
}

export async function finishToolEvent(
  id: number,
  patch: {
    status: "done" | "error";
    resultSummary: string;
    durationMs: number;
  },
): Promise<void> {
  const db = await requireDb();
  await db
    .update(toolEvents)
    .set({
      status: patch.status,
      resultSummary: patch.resultSummary.slice(0, 500),
      durationMs: patch.durationMs,
    })
    .where(eq(toolEvents.id, id));
}

export async function addSource(input: {
  messageId: string;
  idx: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  cited: boolean;
  reachable: boolean | null;
}): Promise<void> {
  const db = await requireDb();
  await db.insert(sources).values({
    messageId: input.messageId,
    idx: input.idx,
    title: input.title.slice(0, 500),
    url: input.url.slice(0, 1024),
    domain: input.domain.slice(0, 190),
    snippet: input.snippet.slice(0, 500),
    cited: input.cited,
    reachable: input.reachable,
  });
}

export async function setSourceReachable(messageId: string, idx: number, reachable: boolean): Promise<void> {
  const db = await requireDb();
  await db
    .update(sources)
    .set({ reachable })
    .where(and(eq(sources.messageId, messageId), eq(sources.idx, idx)));
}

export async function addFile(input: {
  id: string;
  messageId: string;
  filename: string;
  mime: string;
  size: number;
  content: string;
}): Promise<void> {
  const db = await requireDb();
  await db.insert(files).values(input);
}

export async function getFileForSession(fileId: string, sessionKey: string) {
  const db = await requireDb();
  const fileRows = await db.select().from(files).where(eq(files.id, fileId)).limit(1);
  const file = fileRows[0];
  if (!file) return null;
  const messageRows = await db.select().from(messages).where(eq(messages.id, file.messageId)).limit(1);
  const message = messageRows[0];
  if (!message) return null;
  const conversation = await getConversationForSession(message.conversationId, sessionKey);
  if (!conversation) return null;
  return file;
}

function toSourceView(row: typeof sources.$inferSelect): SourceView {
  return {
    idx: row.idx,
    title: row.title ?? row.url,
    url: row.url,
    domain: row.domain ?? "",
    snippet: row.snippet ?? "",
    cited: Boolean(row.cited),
    reachable: row.reachable ?? null,
  };
}

function toFileView(row: typeof files.$inferSelect): FileView {
  return { id: row.id, filename: row.filename, mime: row.mime, size: row.size };
}

function toEventView(row: typeof toolEvents.$inferSelect): ToolEventView {
  return {
    id: row.id,
    seq: row.seq,
    name: row.name,
    argsSummary: row.argsSummary,
    resultSummary: row.resultSummary,
    status: row.status,
    durationMs: row.durationMs,
  };
}

function toMessageView(
  row: typeof messages.$inferSelect,
  sourceRows: Array<typeof sources.$inferSelect>,
  fileRows: Array<typeof files.$inferSelect>,
  eventRows: Array<typeof toolEvents.$inferSelect>,
): MessageView {
  let issues: string[] = [];
  if (row.verificationIssues) {
    try {
      const parsed = JSON.parse(row.verificationIssues);
      if (Array.isArray(parsed)) issues = parsed.filter((item): item is string => typeof item === "string");
    } catch {
      issues = [];
    }
  }
  return {
    id: row.id,
    role: row.role,
    content: row.content ?? "",
    status: row.status,
    depth: row.depth ?? null,
    verificationStatus: row.verificationStatus ?? null,
    verificationIssues: issues,
    durationMs: row.durationMs ?? null,
    model: row.model ?? null,
    createdAt: row.createdAt.toISOString(),
    sources: sourceRows.map(toSourceView).sort((a, b) => a.idx - b.idx),
    files: fileRows.map(toFileView),
    events: eventRows.map(toEventView).sort((a, b) => a.seq - b.seq),
  };
}

export async function buildMessageView(messageId: string): Promise<MessageView | null> {
  const db = await requireDb();
  const messageRows = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
  const message = messageRows[0];
  if (!message) return null;
  const [sourceRows, fileRows, eventRows] = await Promise.all([
    db.select().from(sources).where(eq(sources.messageId, messageId)),
    db.select().from(files).where(eq(files.messageId, messageId)),
    db.select().from(toolEvents).where(eq(toolEvents.messageId, messageId)),
  ]);
  return toMessageView(message, sourceRows, fileRows, eventRows);
}

export async function buildConversationView(
  id: string,
  sessionKey: string,
): Promise<ConversationView | null> {
  const conversation = await getConversationForSession(id, sessionKey);
  if (!conversation) return null;
  const db = await requireDb();

  const messageRows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt))
    .limit(300);

  const ids = messageRows.map(row => row.id);
  const [sourceRows, fileRows, eventRows] = ids.length
    ? await Promise.all([
        db.select().from(sources).where(inArray(sources.messageId, ids)),
        db.select().from(files).where(inArray(files.messageId, ids)),
        db.select().from(toolEvents).where(inArray(toolEvents.messageId, ids)),
      ])
    : [[], [], []];

  const group = <T extends { messageId: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const row of rows) {
      const list = map.get(row.messageId) ?? [];
      list.push(row);
      map.set(row.messageId, list);
    }
    return map;
  };
  const sourceMap = group(sourceRows);
  const fileMap = group(fileRows);
  const eventMap = group(eventRows);

  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
    messages: messageRows.map(row =>
      toMessageView(row, sourceMap.get(row.id) ?? [], fileMap.get(row.id) ?? [], eventMap.get(row.id) ?? []),
    ),
  };
}
