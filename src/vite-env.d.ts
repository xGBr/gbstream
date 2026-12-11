/// <reference types="vite/client" />

declare module '@browsermt/bergamot-translator/translator.js' {
  export class TranslatorBacking {
    constructor(options?: Record<string, unknown>);
    options: Record<string, unknown>;
    onerror: (error: Error) => void;
    loadModelRegistery(): Promise<unknown[]>;
    loadWorker(): Promise<unknown>;
    loadTranslationModel(
      pair: { from: string; to: string },
      options?: unknown
    ): Promise<unknown>;
  }
  export class LatencyOptimisedTranslator {
    constructor(options: Record<string, unknown>, backing?: TranslatorBacking);
    translate(request: {
      from: string;
      to: string;
      text: string;
      html?: boolean;
    }): Promise<{ target: { text: string } }>;
    delete(): void;
  }
}
