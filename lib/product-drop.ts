import type { Product } from "@/lib/types";

export const TODAYS_DROP_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Returns products created within the last 48 hours, newest first.
 * The creation timestamp is deliberately used so editing a product does not
 * restart its Today's Drop window.
 */
export function getTodaysDropProducts<T extends Pick<Product, "created_at">>(
  products: T[],
  now = Date.now(),
): T[] {
  return products
    .filter((product) => {
      if (!product.created_at) return false;
      const createdAt = Date.parse(product.created_at);
      const age = now - createdAt;
      return Number.isFinite(createdAt) && age >= 0 && age < TODAYS_DROP_WINDOW_MS;
    })
    .sort((a, b) => Date.parse(b.created_at!) - Date.parse(a.created_at!));
}
