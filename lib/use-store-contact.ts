"use client";

import { useCallback, useEffect, useState } from "react";

export type StoreContactState = {
  whatsappNumber: string | null;
  loading: boolean;
  error: string | null;
};

export async function fetchStoreWhatsAppNumber(): Promise<string> {
  const response = await fetch("/api/store-contact", { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.whatsapp_number !== "string") {
    throw new Error(data?.error || "Business contact number is unavailable.");
  }
  const number = data.whatsapp_number;
  if (!/^[0-9]{10,15}$/.test(number)) {
    throw new Error("The business contact number is not configured correctly.");
  }
  return number;
}

export function formatStoreWhatsAppNumber(number: string): string {
  if (number.length === 12 && number.startsWith("91")) {
    return `+91 ${number.slice(2, 7)} ${number.slice(7)}`;
  }
  return `+${number}`;
}

export function useStoreContact() {
  const [state, setState] = useState<StoreContactState>({
    whatsappNumber: null,
    loading: true,
    error: null,
  });

  const refresh = useCallback(async () => {
    setState(current => ({ ...current, loading: true, error: null }));
    try {
      const whatsappNumber = await fetchStoreWhatsAppNumber();
      setState({ whatsappNumber, loading: false, error: null });
      return whatsappNumber;
    } catch (error: any) {
      setState({ whatsappNumber: null, loading: false, error: error?.message || "Business contact number is unavailable." });
      throw error;
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchStoreWhatsAppNumber()
      .then(whatsappNumber => { if (active) setState({ whatsappNumber, loading: false, error: null }); })
      .catch(error => { if (active) setState({ whatsappNumber: null, loading: false, error: error?.message || "Business contact number is unavailable." }); });
    return () => { active = false; };
  }, []);

  return { ...state, refresh };
}
