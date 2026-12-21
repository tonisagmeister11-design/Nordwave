import type Anthropic from "@anthropic-ai/sdk";
import type { Quote } from "./pricing";

export interface Env {
  NORDWAVE_KV: KVNamespace;
  /** Secret: set with `npx wrangler secret put ANTHROPIC_API_KEY`. */
  ANTHROPIC_API_KEY?: string;
  /** Optional: only needed for local testing against a mock API. */
  ANTHROPIC_BASE_URL?: string;
  /** Secret: token for the /api/admin endpoints. */
  ADMIN_TOKEN?: string;
  MODEL?: string;
  CHAT_EFFORT?: string;
}

export type OrderStatus = "in_progress" | "preview_ready" | "awaiting_payment" | "delivered" | "cancelled";

export const ORDER_STATUSES: OrderStatus[] = [
  "in_progress",
  "preview_ready",
  "awaiting_payment",
  "delivered",
  "cancelled",
];

export interface Order {
  id: string;
  sessionId: string;
  createdAt: number;
  updatedAt: number;
  status: OrderStatus;
  name: string;
  email: string;
  lang: string;
  quote: Quote;
  previewUrl?: string;
}

export interface StoredFile {
  id: string;
  name: string;
  kind: "image" | "pdf" | "docx" | "text" | "svg";
  mime: string;
  size: number;
  at: number;
  /** File id with the Claude API, for images and PDFs. */
  apiFileId?: string;
}

export interface TranscriptEntry {
  role: "user" | "assistant";
  text: string;
  at: number;
  /** Ids of files attached to this message. */
  files?: string[];
}

export interface Session {
  id: string;
  createdAt: number;
  updatedAt: number;
  lang: string;
  userTurns: number;
  /** Full API history, including thinking and tool blocks. Never sent to the browser. */
  history: Anthropic.Beta.BetaMessageParam[];
  /** Plain text messages shown in the chat window. */
  transcript: TranscriptEntry[];
  /** Files the customer sent; the originals are stored in KV. */
  files?: StoredFile[];
  quote?: Quote;
  order?: { id: string; status: OrderStatus; previewUrl?: string };
}
