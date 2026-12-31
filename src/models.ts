import type { BuildEffort } from "./pricing";

/**
 * The models customers can choose for their website. The names are Cyavo's
 * product names; what runs behind them stays on the server.
 */
export const SITE_MODELS = {
  "swell-4.2": { name: "Swell 4.2", model: "claude-sonnet-5-5", effort: "medium" },
  "swell-5.1": { name: "Swell 5.1", model: "claude-sonnet-5-6", effort: "low" },
  "swell-5.2": { name: "Swell 5.2", model: "claude-sonnet-5-6", effort: "medium" },
  "swell-5.3": { name: "Swell 5.3", model: "claude-sonnet-5-6", effort: "high" },
} as const satisfies Record<string, { name: string; model: string; effort: BuildEffort }>;

export type SiteModel = keyof typeof SITE_MODELS;

export const DEFAULT_SITE_MODEL: SiteModel = "swell-5.2";

export const isSiteModel = (value: unknown): value is SiteModel => typeof value === "string" && Object.hasOwn(SITE_MODELS, value);

/** What builds the website. Large projects always run at high effort, whichever model was chosen. */
export function buildSettings(choice: string | undefined, projectEffort: BuildEffort | undefined) {
  const { model, effort } = SITE_MODELS[isSiteModel(choice) ? choice : DEFAULT_SITE_MODEL];
  return { model, effort: projectEffort === "high" ? ("high" as const) : effort };
}
