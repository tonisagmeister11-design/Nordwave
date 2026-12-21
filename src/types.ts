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
  /** Queue for website builds (runs in the background, up to 15 minutes). */
  BUILD_QUEUE: Queue<BuildJob>;
}

export interface BuildJob {
  orderId: string;
  /** Increases with every build of the same order, so old jobs can be skipped. */
  revision: number;
}

export interface BuildState {
  state: "queued" | "building" | "done" | "failed";
  revision: number;
  queuedAt: number;
  startedAt?: number;
  finishedAt?: number;
  /** Change request of the customer for this revision (empty for the first build). */
  changes?: string;
  error?: string;
  /** How often a stuck or failed build was started again automatically. */
  autoRestarts?: number;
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
  build?: BuildState;
  /** All change requests of the customer, oldest first. */
  changeLog?: string[];
  /** What the latest preview contains, in the customer's words. */
  previewSummary?: string;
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
