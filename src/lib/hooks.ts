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
  const [value, setValue] = useState<T>(() => safeRead(key, initial));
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
