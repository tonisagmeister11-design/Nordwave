import catalog from "../public/pricing.json";

export type PackageKey = keyof typeof catalog.packages;
export type AddonKey = keyof typeof catalog.addons;

export const PACKAGE_KEYS = Object.keys(catalog.packages) as PackageKey[];
export const ADDON_KEYS = Object.keys(catalog.addons) as AddonKey[];

export type BuildEffort = "low" | "medium" | "high";
export const BUILD_EFFORTS: BuildEffort[] = ["low", "medium", "high"];

export interface QuoteItem {
  /** Translation key suffix used by the frontend, e.g. "pkg.business" or "addon.payments". */
  key: string;
  qty: number;
  unit: number;
  total: number;
}

export interface Quote {
  id: string;
  createdAt: number;
  package: PackageKey;
  totalPages: number;
  extraLanguages: number;
  addons: AddonKey[];
  summary: string;
  /** Chosen by the assistant from the project's size; used when the website is built. */
  buildEffort: BuildEffort;
  items: QuoteItem[];
  oneTimeTotal: number;
  currency: string;
}

export interface QuoteInput {
  package: string;
  total_pages: number;
  extra_languages: number;
  addons: string[];
  summary: string;
  build_effort: string;
}

/** Web apps and websites with an admin dashboard have their own server and database. */
export const needsServer = (scope: { package: string; addons: string[] }): boolean =>
  scope.package === "webapp" || scope.addons.includes("admin");

const clampInt = (value: unknown, min: number, max: number): number => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
};

/**
 * Prices are always calculated here, from pricing.json, never by the model.
 * The model only decides which package and add-ons fit the request.
 */
export function buildQuote(input: QuoteInput): Quote {
  if (!PACKAGE_KEYS.includes(input.package as PackageKey)) {
    throw new Error(`Unknown package: ${input.package}`);
  }
  const pkgKey = input.package as PackageKey;
  const pkg = catalog.packages[pkgKey];

  const totalPages = clampInt(input.total_pages, pkg.includedPages, 50);
  const extraPages = Math.max(0, totalPages - pkg.includedPages);
  const extraLanguages = clampInt(input.extra_languages, 0, 10);
  const addons = [...new Set(input.addons)].filter((a): a is AddonKey =>
    ADDON_KEYS.includes(a as AddonKey),
  );
  // An online shop always includes payments, a web app its admin area.
  const included = { shop: "payments", webapp: "admin" }[pkgKey as string];
  const billableAddons = addons.filter((a) => a !== included);

  const items: QuoteItem[] = [
    { key: `pkg.${pkgKey}`, qty: 1, unit: pkg.price, total: pkg.price },
  ];
  if (extraPages > 0) {
    items.push({ key: "extra_page", qty: extraPages, unit: catalog.extraPage, total: extraPages * catalog.extraPage });
  }
  if (extraLanguages > 0) {
    items.push({
      key: "extra_language",
      qty: extraLanguages,
      unit: catalog.extraLanguage,
      total: extraLanguages * catalog.extraLanguage,
    });
  }
  for (const addon of billableAddons) {
    const unit = catalog.addons[addon];
    items.push({ key: `addon.${addon}`, qty: 1, unit, total: unit });
  }

  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    package: pkgKey,
    totalPages,
    extraLanguages,
    addons,
    summary: String(input.summary ?? "").slice(0, 1200),
    // Projects with a server and database always get the highest effort.
    buildEffort: needsServer({ package: pkgKey, addons })
      ? "high"
      : BUILD_EFFORTS.includes(input.build_effort as BuildEffort)
      ? (input.build_effort as BuildEffort)
      : "medium",
    items,
    oneTimeTotal: items.reduce((sum, item) => sum + item.total, 0),
    currency: catalog.currency,
  };
}

/** Short text version of the catalog for the assistant's instructions. */
export function catalogSummary(): string {
  const lines = [
    `Currency: ${catalog.currency}. All prices are fixed one-time prices unless noted.`,
    `Packages:`,
    `- landing: one-page website, ${catalog.packages.landing.price}`,
    `- business: website with up to ${catalog.packages.business.includedPages} pages, ${catalog.packages.business.price}`,
    `- shop: online shop incl. payments, up to ${catalog.packages.shop.includedPages} content pages, ${catalog.packages.shop.price}`,
    `- webapp: web application with its own server and database (user accounts, uploads, feeds, likes, comments, bookings with logins, dashboards and similar), up to ${catalog.packages.webapp.includedPages} main screens, ${catalog.packages.webapp.price}. Delivered as complete source code that the customer runs on their own server.`,
    `Each additional page: ${catalog.extraPage}. Each additional language: ${catalog.extraLanguage}.`,
    `Add-ons: ${ADDON_KEYS.map((k) => `${k} ${catalog.addons[k]}`).join(", ")}.`,
    `The add-on "admin" is an admin dashboard for the customer (products, prices, stock, orders, revenue). It gives the website its own server and database (Node.js).`,
    `Cyavo does not offer hosting: the customer puts websites on a web host of their choice and runs web apps and websites with an admin dashboard on hosting with Node.js.`,
  ];
  return lines.join("\n");
}
