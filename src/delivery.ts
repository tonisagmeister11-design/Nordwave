import { loadSite } from "./build";
import { hostingText } from "./hosting";
import { needsServer } from "./pricing";
import type { Env, Order } from "./types";

const LABELS: Record<string, [string, string]> = {
  "pkg.landing": ["Landing page", "Landingpage"],
  "pkg.business": ["Business website", "Unternehmenswebsite"],
  "pkg.shop": ["Online shop", "Onlineshop"],
  "pkg.webapp": ["Web app", "Web-App"],
  extra_page: ["Additional page", "Zusätzliche Seite"],
  extra_language: ["Additional language", "Zusätzliche Sprache"],
  "addon.payments": ["Online payments", "Onlinezahlungen"],
  "addon.admin": ["Admin dashboard", "Admin-Dashboard"],
  "addon.booking": ["Appointment booking", "Terminbuchung"],
  "addon.blog": ["Blog / news", "Blog / News"],
  "addon.contact_form": ["Contact form", "Kontaktformular"],
  "addon.seo": ["Advanced SEO", "Erweiterte SEO"],
  "addon.logo": ["Logo design", "Logodesign"],
  "addon.copywriting": ["Professional copywriting", "Professionelle Texte"],
};

/** The confirmation of the order that the customer can keep. */
function confirmation(order: Order): string {
  const { quote } = order;
  const de = order.lang === "de";
  const date = (time?: number) =>
    time ? new Date(time).toLocaleString(de ? "de-AT" : "en-GB", { timeZone: "Europe/Vienna", dateStyle: "long", timeStyle: "short" }) : "-";
  const total = `${quote.oneTimeTotal.toFixed(2)} ${quote.currency}`;
  const items = quote.items.map((item) => `  - ${item.qty} x ${LABELS[item.key]?.[de ? 1 : 0] ?? item.key}: ${item.total.toFixed(2)} ${quote.currency}`);
  const seller = "Cyavo, Toni Sagmeister, Kundmanngasse 4, 1030 Wien";
  return (
    de
      ? [
          "BESTELLBESTÄTIGUNG",
          "",
          `Bestellnummer: ${order.id}`,
          `Auftragnehmer: ${seller}`,
          `Kunde: ${order.name ?? "-"}`,
          `Bestellt am: ${date(order.termsAcceptedAt)}`,
          `Bezahlt am: ${date(order.paidAt)}`,
          "",
          `Leistung: Erstellung einer Website, ${quote.totalPages} Seite(n)`,
          ...items,
          `Gesamtpreis: ${total} (keine Umsatzsteuer, Kleinunternehmer gemäß § 6 Abs. 1 Z 27 UStG)`,
          "",
          "Sie haben bei der Bestellung die AGB akzeptiert, die Lieferung vor Ablauf der Rücktrittsfrist verlangt",
          "und bestätigt, dass Ihr Rücktrittsrecht mit der Lieferung der fertigen Website endet.",
        ]
      : [
          "ORDER CONFIRMATION",
          "",
          `Order number: ${order.id}`,
          `Contractor: ${seller}, Austria`,
          `Customer: ${order.name ?? "-"}`,
          `Ordered on: ${date(order.termsAcceptedAt)}`,
          `Paid on: ${date(order.paidAt)}`,
          "",
          `Service: creation of a website, ${quote.totalPages} page(s)`,
          ...items,
          `Total: ${total} (no VAT, small business under § 6(1)(27) of the Austrian VAT Act)`,
          "",
          "When ordering, you accepted the terms, asked for delivery before the withdrawal period ends",
          "and confirmed that your right of withdrawal ends once the finished website has been delivered.",
        ]
  ).join("\r\n");
}

/** Everything the customer gets after payment. The browser packs it into one ZIP file. */
export async function deliveryOf(env: Env, order: Order) {
  const site = await loadSite(env, order.id);
  if (!site) return null;
  const root = site.webRoot ?? "";
  // The explanation from the chat without its greeting and markup.
  const text = hostingText(order.lang, needsServer(order.quote) ? "server" : "files");
  return {
    files: site.files,
    assets: Object.entries(site.assets).map(([path, asset]) => ({ path: root + path, id: asset.fileId })),
    guide: text.slice(text.indexOf("\n\n") + 2).replaceAll("**", "").replaceAll("\n", "\r\n"),
    confirmation: confirmation(order),
  };
}
