"use client";

import { useEffect, useState } from "react";
import { getActiveRegionCurrency } from "@/lib/actions/region";

export function useRegionCurrency(): string | null {
  const [currency, setCurrency] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getActiveRegionCurrency().then((c) => {
      if (!cancelled) setCurrency(c);
    });
    return () => { cancelled = true; };
  }, []);

  return currency;
}
