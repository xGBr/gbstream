import { importGlossaryText, markBuiltinGlossary, type GlossaryEntry } from './gameTranslation';
import { getInvoke } from './tauri';

/** Glossário padrão que acompanha a instalação do app. */
export interface BuiltinGlossaryInfo {
  entries: GlossaryEntry[];
  /** Caminho completo do arquivo, para o usuário editar. */
  path: string;
  /** Pasta que contém o arquivo. */
  folder: string;
}

interface BuiltinGlossaryPayload {
  text: string;
  path: string;
  folder: string;
}

/** Converte o conteúdo do arquivo em regras do glossário padrão. */
export function parseBuiltinGlossary(text: string): GlossaryEntry[] {
  return markBuiltinGlossary(importGlossaryText(text).entries);
}

let pending: Promise<BuiltinGlossaryInfo | null> | null = null;

/** Carrega o glossário padrão uma única vez. Na versão web (sem app instalado) devolve null. */
export function loadBuiltinGlossary(): Promise<BuiltinGlossaryInfo | null> {
  if (pending) return pending;
  const invoke = getInvoke();
  if (!invoke) return Promise.resolve(null);
  pending = invoke<BuiltinGlossaryPayload>('get_builtin_glossary')
    .then((payload) => ({
      entries: parseBuiltinGlossary(payload.text),
      path: payload.path,
      folder: payload.folder,
    }))
    .catch(() => {
      pending = null; // tenta de novo na próxima vez
      return null;
    });
  return pending;
}
