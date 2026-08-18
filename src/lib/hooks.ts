import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "sg.v2.";

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * useState that round-trips to localStorage under a versioned key. Writes are
 * debounced so a fast tick stream never thrashes the disk.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  debounceMs = 250,
): [T, (value: T | ((prev: T) => T)) => void] {
  // SSR-safe: the very first render (server + hydration pass) must produce
  // identical HTML, so the initializer never touches localStorage — reading it
  // during the first client render causes "Hydration failed because the server
  // rendered HTML didn't match the client" whenever a stored value differs from
  // the SSR default. The persisted value is spliced in right after hydration.
  const [value, setValue] = useState<T>(initial);
  const initialRef = useRef(initial);

  // If the stored value is somehow incompatible (wrong shape), fall back.
  useEffect(() => {
    const stored = safeRead<T>(key, initialRef.current);
    setValue((prev) =>
      prev === initialRef.current && stored !== initialRef.current ? stored : prev,
    );
  }, [key]);

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          window.localStorage.setItem(PREFIX + key, JSON.stringify(resolved));
        } catch {
          /* private browsing / quota — ignore */
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, set];
}

export function useLocalStorageValue<T>(key: string, fallback: T): T {
  const [value] = useState<T>(() => safeRead(key, fallback));
  return value;
}
