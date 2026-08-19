import { useState, useEffect, useRef } from "react";

/**
 * Keeps a stable copy of data that only updates when the source
 * successfully returns new data.  If the source goes undefined
 * (loading, error, etc.) the last known good value is preserved.
 *
 * Returns both the display data and a `hasData` flag that becomes
 * true the first time data is received and stays true.  This is
 * useful for deciding whether to show a skeleton (only when loading
 * AND hasData is false).
 *
 * Defensive: does a shallow item comparison so callers who create a
 * new array reference on every render (e.g. inline .map()) won't
 * trigger an infinite re-render loop.
 */
export function useDisplayData<T>(source: T[] | undefined | null): {
  data: T[];
  hasData: boolean;
} {
  const [display, setDisplay] = useState<T[]>([]);
  const [hasData, setHasData] = useState(false);
  const prevSourceRef = useRef<T[] | undefined | null>(null);

  useEffect(() => {
    if (source === undefined || source === null) return;

    const prev = prevSourceRef.current;
    if (prev === source) return; // same reference — nothing changed

    // If previous was null/undefined or lengths differ, definitely changed
    if (!prev || prev.length !== source.length) {
      prevSourceRef.current = source;
      setDisplay(source);
      setHasData(true);
      return;
    }

    // Shallow comparison: check if every item is the exact same reference
    const allSame = prev.every((item, i) => item === source[i]);
    if (!allSame) {
      prevSourceRef.current = source;
      setDisplay(source);
      setHasData(true);
    }
  }, [source]);

  return { data: display, hasData };
}
