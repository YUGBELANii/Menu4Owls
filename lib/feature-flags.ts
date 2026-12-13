/**
 * Central feature flags. Defaults are safe/off when env vars are absent.
 */
export const PRODUCT_IMAGES_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_PRODUCT_IMAGES === "true";

export function assertProductImagesEnabled() {
  if (!PRODUCT_IMAGES_ENABLED) {
    throw new Error("Product image uploads are temporarily disabled.");
  }
}
