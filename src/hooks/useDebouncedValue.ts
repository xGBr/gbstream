import { useEffect, useState } from 'react';

/** Devolve `value` só depois de ele ficar parado por `delayMs`: evita agir a cada tecla de um campo de texto. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}
