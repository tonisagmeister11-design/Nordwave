import type Anthropic from "@anthropic-ai/sdk";
import type { SiteModel } from "./models";
import type { Quote } from "./pricing";
import type { HostingKind } from "./hosting";

export interface Env {
  NORDWAVE_KV: KVNamespace;
  /** Secret: set with `npx wrangler secret put ANTHROPIC_API_KEY`. */
  ANTHROPIC_API_KEY?: string;
  /** Optional: only needed for local testing against a mock API. */
  ANTHROPIC_BASE_URL?: string;
  /** Secret: key of the Stripe account that receives the payments. Without it, payments are off. */
  STRIPE_SECRET_KEY?: string;
  /** Optional: only needed for local testing against a mock API. */
  STRIPE_BASE_URL?: string;
  /** Secret: token for the /api/admin endpoints. */
  ADMIN_TOKEN?: string;
  /** Model of the sales chat, which also prepares the quote. */
  CHAT_MODEL?: string;
  CHAT_EFFORT?: string;
  /** Website builds run as Workflows: each order on its own, with automatic retries. */
  BUILD_WORKFLOW: Workflow<BuildJob>;
}

export interface BuildJob {
  orderId: string;
  /** Increases with every build of the same order, so old builds can be skipped. */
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
  /** Builds from before the Workflows counted their restarts here. */
  autoRestarts?: number;
  /** Id of the Workflow instance that runs this build, and its attempt number. */
  instanceId?: string;
  attempt?: number;
  launchedAt?: number;
  /** Set while the build waits for the Claude API (credit, api_key, rate_limit, api_unavailable, retry). */
  waiting?: string;
  /** The build stopped for good (Claude declined the project). Only an admin restart continues. */
  permanent?: boolean;
  /** Set by the admin: the build is not started automatically. */
  hold?: boolean;
}

/** How far a build is, read from the parts that are already stored. */
export interface BuildProgress {
  phase: "starting" | "planning" | "writing" | "finishing";
  filesDone: number;
  filesTotal: number;
  /** Minutes since the build was requested. */
  minutes: number;
  /** The build waits because of a technical problem and goes on by itself. */
  paused: boolean;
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
  /** Known once the customer accepts the offer; a preview is built without them. */
  name?: string;
  email?: string;
  lang: string;
  /** Scope and price. The customer sees the price only after approving the preview. */
  quote: Quote;
  /** When the customer said they like the current preview: from then on they see the offer. */
  previewApprovedAt?: number;
  /** The model the customer chose for the current version of the website. */
  siteModel?: SiteModel;
  previewUrl?: string;
  build?: BuildState;
  /** When the chat was saved before the current build: the build waits until it can read that version. */
  sessionSavedAt?: number;
  /** All change requests of the customer, oldest first. */
  changeLog?: string[];
  /** What the latest preview contains, in the customer's words. */
  previewSummary?: string;
  /** When the customer accepted the offer and the terms and asked for immediate delivery (proof for the right of withdrawal). */
  termsAcceptedAt?: number;
  /** The payment page of this order at Stripe. */
  checkoutId?: string;
  paidAt?: number;
  startNowRequestedAt?: number;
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
  /** Marks our explanation of how the website gets online, and for which kind of website it was. */
  hosting?: HostingKind;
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
  order?: {
    id: string;
    status: OrderStatus;
    previewUrl?: string;
    /** The customer likes the preview: the offer is shown. */
    approved?: boolean;
    /** The offer was accepted: this is a binding order. */
    accepted?: boolean;
  };
  /** The last message the browser sent and our answer, so a resent message is not answered twice. */
  lastRequest?: { id: string; reply: string; newQuote: boolean };
}
