import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { errorText } from "../services/api";

// Lo último leído, para pintar al instante al volver a una página.
// Se vacía al cambiar de cuenta.
const cache = new Map<string, unknown>();

export function clearData(): void {
  cache.clear();
}

/** Olvida un dato que acaba de cambiar para leerlo de nuevo. */
export function dropData(key: string): void {
  cache.delete(key);
}

interface Result<T> {
  key: string;
  data: T | null;
  error: string | null;
}

export function useData<T>(key: string, load: () => Promise<T>) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [tick, setTick] = useState(0);
  const run = useEffectEvent(load);

  useEffect(() => {
    let alive = true;
    run().then(
      (data) => {
        if (!alive) return;
        cache.set(key, data);
        setResult({ key, data, error: null });
      },
      (error) =>
        alive && setResult({ key, data: null, error: errorText(error) }),
    );
    return () => {
      alive = false;
    };
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback(
    (data: T) => {
      cache.set(key, data);
      setResult({ key, data, error: null });
    },
    [key],
  );

  const own = result?.key === key ? result : null;
  const data = own?.data ?? (cache.get(key) as T | undefined) ?? null;
  return {
    data,
    error: data ? null : (own?.error ?? null),
    loading: !data && !own?.error,
    reload,
    setData,
  };
}
