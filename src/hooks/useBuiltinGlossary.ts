import { useEffect, useState } from 'react';
import { loadBuiltinGlossary, type BuiltinGlossaryInfo } from '../utils/builtinGlossary';

/** Glossário padrão instalado com o app (null enquanto carrega ou na versão web). */
export function useBuiltinGlossary(): BuiltinGlossaryInfo | null {
  const [info, setInfo] = useState<BuiltinGlossaryInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadBuiltinGlossary().then((loaded) => {
      if (!cancelled) setInfo(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return info;
}
