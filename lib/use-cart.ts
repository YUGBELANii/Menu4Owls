"use client";

import { useCallback, useEffect, useState } from "react";
import type { CartItem, FulfillmentType } from "./types";
import { loadCart, loadFulfillment, saveCart, saveFulfillment } from "./cart";

export function useCart() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [fulfillment, setFulfillment] = useState<FulfillmentType>("delivery");
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from localStorage once on mount. Do NOT save before hydration.
  useEffect(() => {
    setCart(loadCart());
    setFulfillment(loadFulfillment());
    setHydrated(true);
  }, []);

  // Persist only after hydration to avoid overwriting saved cart with empty initial state.
  useEffect(() => {
    if (!hydrated) return;
    saveCart(cart);
  }, [cart, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveFulfillment(fulfillment);
  }, [fulfillment, hydrated]);

  // Keep in sync across tabs/windows.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === "owlz_cart_v2") setCart(loadCart());
      if (e.key === "owlz_fulfillment_v2") setFulfillment(loadFulfillment());
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const addItem = useCallback((item: Omit<CartItem, "qty">, qty = 1) => {
    setCart((prev) => {
      const found = prev.find((i) => i.id === item.id);
      if (found) return prev.map((i) => i.id === item.id ? { ...i, qty: i.qty + qty } : i);
      return [...prev, { ...item, qty }];
    });
  }, []);

  const changeQty = useCallback((id: string, delta: number) => {
    setCart((prev) => prev.map((i) => i.id === id ? { ...i, qty: i.qty + delta } : i).filter((i) => i.qty > 0));
  }, []);

  const removeItem = useCallback((id: string) => {
    setCart((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  return { cart, setCart, fulfillment, setFulfillment, hydrated, addItem, changeQty, removeItem, clearCart };
}
