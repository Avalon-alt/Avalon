import { useCallback, useEffect, useRef, useState } from "react";
import type {
  Depth,
  DepthPreference,
  FileView,
  MessageView,
  RunEvent,
  RunStatus,
  SourceView,
  ToolEventView,
  VerificationStatus,
} from "@shared/avalon";
import { ChatRequestError, streamChat } from "@/lib/api";

const DEPTH_KEY = "avalon.depth.v1";
const VERIFIER_KEY = "avalon.verifier.v1";

function readDepthPreference(): DepthPreference {
  try {
    const stored = window.localStorage.getItem(DEPTH_KEY);
    if (stored === "instant" || stored === "extended" || stored === "auto") return stored;
  } catch {
    // storage unavailable
  }
  return "auto";
}

function readVerifier(): boolean {
  try {
    return window.localStorage.getItem(VERIFIER_KEY) !== "off";
  } catch {
    return true;
  }
}

export type LiveAssistant = {
  id: string;
  conversationId: string | null;
  content: string;
  status: "running" | "error";
  depth: Depth | null;
  routeSource: "manual" | "router" | "heuristic" | null;
  statusLabel: string;
  runState: RunStatus;
  verificationStatus: VerificationStatus | null;
  verificationIssues: string[];
  sources: SourceView[];
  files: FileView[];
  events: ToolEventView[];
  durationMs: number | null;
  model: string | null;
  createdAt: string;
};

type UseChatOptions = {
  conversationId: string | null;
  initialMessages: MessageView[];
  onConversationStarted?: (conversationId: string) => void;
  onRunFinished: (conversationId: string | null) => void;
  onTitle?: (title: string) => void;
};

function optimisticUserMessage(id: string, content: string): MessageView {
  return {
    id,
    role: "user",
    content,
    status: "done",
    depth: null,
    verificationStatus: null,
    verificationIssues: [],
    durationMs: null,
    model: null,
    createdAt: new Date().toISOString(),
    sources: [],
    files: [],
    events: [],
  };
}

export function useChat({
  conversationId,
  initialMessages,
  onConversationStarted,
  onRunFinished,
  onTitle,
}: UseChatOptions) {
  const [messages, setMessages] = useState<MessageView[]>(initialMessages);
  const [pendingUser, setPendingUser] = useState<MessageView | null>(null);
  const [live, setLive] = useState<LiveAssistant | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [depthPreference, setDepthPreferenceState] = useState<DepthPreference>(readDepthPreference);
  const [verifier, setVerifierState] = useState<boolean>(readVerifier);

  const runningRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const liveConversationRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!runningRef.current) setMessages(initialMessages);
  }, [initialMessages]);

  const setDepthPreference = useCallback((next: DepthPreference) => {
    setDepthPreferenceState(next);
    try {
      window.localStorage.setItem(DEPTH_KEY, next);
    } catch {
      // storage unavailable
    }
  }, []);

  const setVerifier = useCallback((next: boolean) => {
    setVerifierState(next);
    try {
      window.localStorage.setItem(VERIFIER_KEY, next ? "on" : "off");
    } catch {
      // storage unavailable
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || runningRef.current) return;

      const localUserId = `local-${Date.now()}`;
      const userMessage = optimisticUserMessage(localUserId, trimmed);
      const startedAt = Date.now();
      const controller = new AbortController();
      controllerRef.current = controller;
      liveConversationRef.current = conversationId;
      runningRef.current = true;
      setIsRunning(true);
      setError(null);
      setFailedText(null);
      setPendingUser(userMessage);
      setLive({
        id: `live-${startedAt}`,
        conversationId,
        content: "",
        status: "running",
        depth: depthPreference === "auto" ? null : depthPreference,
        routeSource: depthPreference === "auto" ? null : "manual",
        statusLabel: "Thinking",
        runState: "thinking",
        verificationStatus: null,
        verificationIssues: [],
        sources: [],
        files: [],
        events: [],
        durationMs: null,
        model: null,
        createdAt: new Date(startedAt).toISOString(),
      });

      const updateLive = (updater: (previous: LiveAssistant) => LiveAssistant) => {
        setLive(previous => (previous ? updater(previous) : previous));
      };

      const handleEvent = (event: RunEvent) => {
        switch (event.type) {
          case "message_start": {
            liveConversationRef.current = event.conversationId;
            updateLive(previous => ({
              ...previous,
              id: event.messageId,
              conversationId: event.conversationId,
              depth: event.depth,
            }));
            onConversationStarted?.(event.conversationId);
            break;
          }
          case "route": {
            updateLive(previous => ({ ...previous, depth: event.depth, routeSource: event.source }));
            break;
          }
          case "status": {
            updateLive(previous => ({
              ...previous,
              statusLabel: event.label,
              runState: event.state,
            }));
            break;
          }
          case "tool": {
            updateLive(previous => {
              const existing = previous.events.find(item => item.id === event.id);
              const next: ToolEventView = {
                id: event.id,
                seq: existing?.seq ?? previous.events.length + 1,
                name: event.name,
                argsSummary: event.detail,
                resultSummary: existing?.resultSummary ?? null,
                status: event.status === "start" ? "running" : event.status,
                durationMs: event.durationMs ?? existing?.durationMs ?? null,
              };
              const events = existing
                ? previous.events.map(item => (item.id === event.id ? next : item))
                : [...previous.events, next];
              return { ...previous, events };
            });
            break;
          }
          case "delta": {
            updateLive(previous => ({ ...previous, content: previous.content + event.text }));
            break;
          }
          case "draft_reset": {
            updateLive(previous => ({ ...previous, content: "" }));
            break;
          }
          case "replace": {
            updateLive(previous => ({ ...previous, content: event.text }));
            break;
          }
          case "sources": {
            updateLive(previous => ({ ...previous, sources: event.sources }));
            break;
          }
          case "files": {
            updateLive(previous => ({ ...previous, files: event.files }));
            break;
          }
          case "verification": {
            updateLive(previous => ({
              ...previous,
              verificationStatus: event.status,
              verificationIssues: event.issues,
            }));
            break;
          }
          case "title": {
            onTitle?.(event.title);
            break;
          }
          case "message_done": {
            setMessages(previous => [...previous, userMessage, event.message]);
            setPendingUser(null);
            setLive(null);
            runningRef.current = false;
            setIsRunning(false);
            onRunFinished(liveConversationRef.current);
            break;
          }
          case "error": {
            setError(event.message);
            updateLive(previous => ({
              ...previous,
              status: "error",
              statusLabel: "Stopped",
              runState: "working",
            }));
            break;
          }
        }
      };

      try {
        await streamChat({
          conversationId,
          text: trimmed,
          depth: depthPreference,
          verifier,
          signal: controller.signal,
          onEvent: handleEvent,
        });
      } catch (caught) {
        const aborted = controller.signal.aborted;
        if (!mountedRef.current) return;
        setPendingUser(null);
        setLive(null);
        runningRef.current = false;
        setIsRunning(false);
        if (aborted) {
          setError("Run stopped.");
          onRunFinished(liveConversationRef.current);
        } else {
          const message =
            caught instanceof ChatRequestError
              ? caught.message
              : "The connection dropped before Avalon finished. Try again.";
          setError(message);
          setFailedText(trimmed);
        }
      } finally {
        controllerRef.current = null;
        runningRef.current = false;
        setIsRunning(false);
      }
    },
    [conversationId, depthPreference, onConversationStarted, onRunFinished, onTitle, verifier],
  );

  const stop = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  const consumeFailedText = useCallback(() => setFailedText(null), []);

  return {
    messages,
    pendingUser,
    live,
    isRunning,
    error,
    failedText,
    clearError,
    consumeFailedText,
    send,
    stop,
    depthPreference,
    setDepthPreference,
    verifier,
    setVerifier,
  };
}
