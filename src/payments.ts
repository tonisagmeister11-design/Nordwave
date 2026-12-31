import { saveOrder } from "./store";
import type { Env, Order } from "./types";

/**
 * Payment of an order with Stripe Checkout. The customer pays on Stripe's page
 * and comes back to the chat. We ask Stripe whether the order is paid, so no
 * webhook is needed. Set the secret STRIPE_SECRET_KEY to switch payments on.
 */

interface CheckoutSession {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  client_reference_id: string | null;
}

export const paymentsEnabled = (env: Env): boolean => Boolean(env.STRIPE_SECRET_KEY);

async function stripe(env: Env, path: string, params?: Record<string, string>, idempotencyKey?: string): Promise<CheckoutSession> {
  const response = await fetch(`${env.STRIPE_BASE_URL || "https://api.stripe.com"}/v1/${path}`, {
    method: params ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "stripe-version": "2024-06-20",
      ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    },
    ...(params ? { body: new URLSearchParams(params).toString() } : {}),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json()) as CheckoutSession & { error?: { message?: string } };
  if (!response.ok) throw new Error(`Stripe ${response.status}: ${data.error?.message ?? "unknown error"}`);
  return data;
}

const isPaid = (checkout: CheckoutSession, order: Order) =>
  checkout.payment_status === "paid" && checkout.client_reference_id === order.id;

async function markPaid(env: Env, order: Order): Promise<void> {
  order.status = "delivered";
  order.paidAt = Date.now();
  await saveOrder(env, order);
}

/** Asks Stripe whether an open order has been paid. After payment the customer can download the website. */
export async function refreshPayment(env: Env, order: Order): Promise<void> {
  if (order.status !== "awaiting_payment" || !order.checkoutId || !paymentsEnabled(env)) return;
  const checkout = await stripe(env, `checkout/sessions/${encodeURIComponent(order.checkoutId)}`);
  if (isPaid(checkout, order)) await markPaid(env, order);
}

/** The address of the payment page, or null if the order turned out to be paid already. */
export async function startCheckout(env: Env, order: Order, origin: string): Promise<string | null> {
  if (order.checkoutId) {
    const checkout = await stripe(env, `checkout/sessions/${encodeURIComponent(order.checkoutId)}`);
    if (isPaid(checkout, order)) {
      await markPaid(env, order);
      return null;
    }
    if (checkout.status === "open" && checkout.url) return checkout.url;
  }
  const checkout = await stripe(
    env,
    "checkout/sessions",
    {
      mode: "payment",
      "payment_method_types[0]": "card",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": order.quote.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(Math.round(order.quote.oneTimeTotal * 100)),
      "line_items[0][price_data][product_data][name]": order.lang === "de" ? "Ihre Website von Cyavo" : "Your website by Cyavo",
      client_reference_id: order.id,
      "metadata[order_id]": order.id,
      "payment_intent_data[metadata][order_id]": order.id,
      ...(order.email ? { customer_email: order.email, "payment_intent_data[receipt_email]": order.email } : {}),
      locale: order.lang,
      success_url: `${origin}/?payment=done#chat`,
      cancel_url: `${origin}/#chat`,
    },
    // Two clicks in a row must not open two payments.
    `${order.id}-${order.checkoutId ?? "first"}`,
  );
  order.checkoutId = checkout.id;
  await saveOrder(env, order);
  return checkout.url;
}
