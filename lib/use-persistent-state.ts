"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface PersistentStateOptions<T> {
  serialize: (value: T) => string;
  deserialize: (raw: string | null) => T;
  onExternalChange?: () => void;
}

/** Sync React state with localStorage and cross-tab storage events after client mount. */
export function usePersistentState<T>(
  key: string,
  defaultValue: T | (() => T),
  options: PersistentStateOptions<T>,
): [T, React.Dispatch<React.SetStateAction<T>>, boolean] {
  const [value, setValue] = useState<T>(defaultValue);
  const [ready, setReady] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const restore = useCallback(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        setValue(optionsRef.current.deserialize(raw));
      } else {
        setValue(optionsRef.current.deserialize(null));
      }
    } catch {}
    setReady(true);
  }, [key]);

  useEffect(() => {
    restore();
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        restore();
        optionsRef.current.onExternalChange?.();
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key, restore]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(key, optionsRef.current.serialize(value));
    } catch {}
  }, [key, value, ready]);

  return [value, setValue, ready];
}

export function usePersistentBoolean(key: string, initial = false) {
  return usePersistentState<boolean>(key, initial, {
    serialize: (val) => String(val),
    deserialize: (raw) => raw === "true",
  });
}

export function usePersistentIdSet(
  key: string,
  parse: (raw: unknown) => string[],
  onExternalChange?: () => void,
) {
  return usePersistentState<Set<string>>(key, () => new Set(), {
    serialize: (set) => JSON.stringify([...set]),
    deserialize: (raw) => {
      if (!raw) return new Set();
      return new Set(parse(JSON.parse(raw)));
    },
    onExternalChange,
  });
}
