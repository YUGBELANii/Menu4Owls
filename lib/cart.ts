import { CartItem, FulfillmentType } from "./types";
import { DELIVERY_FEE, MIN_CHAI_QTY } from "./config";

export const CART_KEY = "owlz_cart_v2";
export const FULFILLMENT_KEY = "owlz_fulfillment_v2";

export function loadCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((i: any) => i && typeof i.id === "string" && typeof i.name === "string" && Number.isFinite(Number(i.price)) && Number.isInteger(i.qty) && i.qty > 0)
      .map((i: any) => ({ id: i.id, name: i.name, price: Number(i.price), qty: i.qty, image_url: i.image_url || null }));
  } catch { return []; }
}

export function saveCart(cart: CartItem[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

export function loadFulfillment(): FulfillmentType {
  if (typeof window === "undefined") return "delivery";
  return localStorage.getItem(FULFILLMENT_KEY) === "takeout" ? "takeout" : "delivery";
}
export function saveFulfillment(v: FulfillmentType) {
  if (typeof window === "undefined") return;
  localStorage.setItem(FULFILLMENT_KEY, v);
}

export function cartSubtotal(cart: CartItem[]) {
  return cart.reduce((s, i) => s + i.price * i.qty, 0);
}
export function cartCount(cart: CartItem[]) {
  return cart.reduce((s, i) => s + i.qty, 0);
}
export function deliveryFeeFor(fulfillment: FulfillmentType) {
  return fulfillment === "delivery" ? DELIVERY_FEE : 0;
}
export function cartTotal(cart: CartItem[], fulfillment: FulfillmentType) {
  return cartSubtotal(cart) + deliveryFeeFor(fulfillment);
}
export function chaiQty(cart: CartItem[]) {
  return cart.filter(i => /chai/i.test(i.name)).reduce((s, i) => s + i.qty, 0);
}
export function hasInvalidChai(cart: CartItem[]) {
  const q = chaiQty(cart);
  return q > 0 && q < MIN_CHAI_QTY;
}

export function buildWhatsAppMessage(args: {
  token: string;
  cart: CartItem[];
  fulfillment: FulfillmentType;
  total: number;
  deliveryFee: number;
}) {
  const { token, cart, fulfillment, total, deliveryFee } = args;
  const subtotal = cartSubtotal(cart);
  const lines = cart.map((item) => `${item.name} x ${item.qty} = ₹${(Number(item.price) * item.qty).toFixed(2)}`);
  return [
    "🦉 *OWLZ CORNER*",
    "━━━━━━━━━━━━━━",
    "",
    "🧾 *ORDER SUMMARY*",
    `🎟️ Order Token: *${token}*`,
    `🚚 Fulfillment: *${fulfillment === "delivery" ? "Delivery" : "Takeout / Pickup"}*`,
    "",
    "━━━━━━━━━━━━━━",
    "🛒 *YOUR ITEMS*",
    "",
    ...lines,
    "",
    "━━━━━━━━━━━━━━",
    "💰 *PAYMENT SUMMARY*",
    "",
    `Subtotal: ₹${subtotal.toFixed(2)}`,
    `${fulfillment === "delivery" ? "Delivery Fee" : "Pickup Fee"}: ₹${deliveryFee.toFixed(2)}`,
    "━━━━━━━━━━━━━━",
    `*TOTAL: ₹${Number(total).toFixed(2)}*`,
    "",
    "━━━━━━━━━━━━━━",
    "📜 Refund Policy: Accepted ✅",
    "",
    "Hey! 👋 I'd like to place this order.",
    "",
    "I have reviewed and accepted the Refund & Order Policy.",
    "Please confirm my order.",
    "",
    "Thank you! ❤️",
  ].join("\n");
}

export function getOrCreateRequestId(cart: CartItem[]) {
  const orderItems = cart.map(({ id, qty }) => ({ id, qty })).sort((a, b) => a.id.localeCompare(b.id));
  const cartKey = JSON.stringify(orderItems);
  const storageKey = "owlzz_checkout_request_" + cartKey;
  let requestId = sessionStorage.getItem(storageKey);
  if (!requestId) {
    requestId = crypto.randomUUID();
    sessionStorage.setItem(storageKey, requestId);
  }
  return { requestId, orderItems };
}
