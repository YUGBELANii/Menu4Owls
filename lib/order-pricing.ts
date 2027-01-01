export const DELIVERY_FEE_RUPEES = 20;

export type DeliveryRateSettings = {
  default_fee?: unknown;
  temporary_fee?: unknown;
  temporary_enabled?: boolean;
  starts_at?: string | null;
  expires_at?: string | null;
};

export function getDeliveryFee(fulfillmentType: "delivery" | "takeout", settings?: DeliveryRateSettings, now = Date.now()): number {
  if (fulfillmentType === "takeout") return 0;
  const base = parsePersistedMoney(settings?.default_fee) ?? DELIVERY_FEE_RUPEES;
  const temporary = parsePersistedMoney(settings?.temporary_fee);
  const start = settings?.starts_at ? Date.parse(settings.starts_at) : NaN;
  const expiry = settings?.expires_at ? Date.parse(settings.expires_at) : NaN;
  if (settings?.temporary_enabled && temporary !== null && temporary >= 0 && Number.isFinite(start) && Number.isFinite(expiry) && start <= now && now < expiry) return temporary;
  return base;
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
  deliveryFeeOverride?: number;
}): { total: number; deliveryFee: number; subtotal: number; discount: number } | { error: string } {
  const subtotal = parsePersistedMoney(args.subtotal);
  const discountParsed = args.discount == null || args.discount === "" ? 0 : parsePersistedMoney(args.discount);
  if (subtotal === null || subtotal < 0 || discountParsed === null || discountParsed < 0) {
    return { error: "Invalid persisted pricing values." };
  }
  const deliveryFee = args.fulfillmentType === "takeout" ? 0 : (Number.isFinite(args.deliveryFeeOverride) && (args.deliveryFeeOverride as number) >= 0 ? args.deliveryFeeOverride as number : DELIVERY_FEE_RUPEES);
  return {
    subtotal,
    discount: discountParsed,
    deliveryFee,
    total: Math.max(0, subtotal - discountParsed + deliveryFee),
  };
}
