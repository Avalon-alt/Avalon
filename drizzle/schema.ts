import {
  boolean,
  index,
  int,
  mediumtext,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Kept from the starter; Avalon's Phase 1 product itself is anonymous-session based.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * A conversation is scoped to an anonymous browser session key (Phase 1 has no accounts).
 */
export const conversations = mysqlTable(
  "conversations",
  {
    id: varchar("id", { length: 24 }).primaryKey(),
    sessionKey: varchar("sessionKey", { length: 64 }).notNull(),
    title: varchar("title", { length: 160 }).notNull().default("Untitled"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("conversations_session_idx").on(table.sessionKey, table.updatedAt)],
);

export type Conversation = typeof conversations.$inferSelect;

/**
 * One turn in a conversation. Assistant turns carry the run metadata used by the UI
 * (depth, duration, model, verifier outcome).
 */
export const messages = mysqlTable(
  "messages",
  {
    id: varchar("id", { length: 24 }).primaryKey(),
    conversationId: varchar("conversationId", { length: 24 }).notNull(),
    role: mysqlEnum("role", ["user", "assistant"]).notNull(),
    content: mediumtext("content"),
    status: mysqlEnum("status", ["running", "done", "error"]).default("done").notNull(),
    depth: mysqlEnum("depth", ["instant", "extended"]),
    verifierEnabled: boolean("verifierEnabled").default(true).notNull(),
    verificationStatus: mysqlEnum("verificationStatus", [
      "passed",
      "revised",
      "flagged",
      "skipped",
    ]),
    verificationIssues: text("verificationIssues"),
    durationMs: int("durationMs"),
    model: varchar("model", { length: 64 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("messages_conversation_idx").on(table.conversationId, table.createdAt)],
);

export type Message = typeof messages.$inferSelect;

/**
 * The quiet activity ledger shown while Avalon works.
 */
export const toolEvents = mysqlTable(
  "toolEvents",
  {
    id: int("id").autoincrement().primaryKey(),
    messageId: varchar("messageId", { length: 24 }).notNull(),
    seq: int("seq").notNull().default(0),
    name: varchar("name", { length: 32 }).notNull(),
    argsSummary: text("argsSummary"),
    resultSummary: text("resultSummary"),
    status: mysqlEnum("status", ["running", "done", "error"]).default("running").notNull(),
    durationMs: int("durationMs"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("tool_events_message_idx").on(table.messageId, table.seq)],
);

export type ToolEvent = typeof toolEvents.$inferSelect;

/**
 * Numbered citations per assistant message; [n] in the answer maps to idx n here.
 */
export const sources = mysqlTable(
  "sources",
  {
    id: int("id").autoincrement().primaryKey(),
    messageId: varchar("messageId", { length: 24 }).notNull(),
    idx: int("idx").notNull(),
    title: text("title"),
    url: varchar("url", { length: 1024 }).notNull(),
    domain: varchar("domain", { length: 190 }),
    snippet: text("snippet"),
    cited: boolean("cited").default(false).notNull(),
    reachable: boolean("reachable"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("sources_message_idx").on(table.messageId, table.idx)],
);

export type Source = typeof sources.$inferSelect;

/**
 * Text deliverables written by the write_file tool.
 */
export const files = mysqlTable(
  "files",
  {
    id: varchar("id", { length: 24 }).primaryKey(),
    messageId: varchar("messageId", { length: 24 }).notNull(),
    filename: varchar("filename", { length: 190 }).notNull(),
    mime: varchar("mime", { length: 100 }).notNull(),
    size: int("size").notNull().default(0),
    content: mediumtext("content").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("files_message_idx").on(table.messageId)],
);

export type FileRecord = typeof files.$inferSelect;
