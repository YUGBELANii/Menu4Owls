export const DELIVERY_FEE_RUPEES = 20;

export function getDeliveryFee(fulfillmentType: "delivery" | "takeout"): number {
  return fulfillmentType === "delivery" ? DELIVERY_FEE_RUPEES : 0;
}

export function parsePersistedMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function computeOrderTotal(args: {
  subtotal: unknown;
  discount: unknown;
  fulfillmentType: "delivery" | "takeout";
}): { total: number; deliveryFee: number; subtotal: number; discount: number } | { error: string } {
  const subtotal = parsePersistedMoney(args.subtotal);
  const discountParsed = args.discount == null || args.discount === "" ? 0 : parsePersistedMoney(args.discount);
  if (subtotal === null || subtotal < 0 || discountParsed === null || discountParsed < 0) {
    return { error: "Invalid persisted pricing values." };
  }
  const deliveryFee = getDeliveryFee(args.fulfillmentType);
  return {
    subtotal,
    discount: discountParsed,
    deliveryFee,
    total: Math.max(0, subtotal - discountParsed + deliveryFee),
  };
}
