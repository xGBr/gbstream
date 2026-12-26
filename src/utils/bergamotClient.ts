/**
 * Tradutor offline inglês → português (Bergamot/WebAssembly, modelo do Mozilla Firefox Translations).
 * Os arquivos ficam em /translation (gerados por scripts/prepare-translation.mjs) e rodam
 * 100% no próprio computador, sem internet.
 */

export interface OfflineTranslator {
  translate(text: string): Promise<string>;
  dispose(): void;
}

const BASE = '/translation';

async function fetchBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Falha ao carregar ${url} (HTTP ${res.status})`);
  return res.arrayBuffer();
}

export async function createEnPtTranslator(base: string = BASE): Promise<OfflineTranslator> {
  const { TranslatorBacking, LatencyOptimisedTranslator } = await import(
    '@browsermt/bergamot-translator/translator.js'
  );

  class LocalBacking extends TranslatorBacking {
    constructor() {
      // registryUrl não é usado: o registro e o modelo são locais.
      super({ registryUrl: `${base}/en-pt/none`, cacheSize: 2000 });
    }

    async loadModelRegistery() {
      return [{ from: 'en', to: 'pt', files: {} }];
    }

    async loadTranslationModel() {
      const [model, shortlist, vocab] = await Promise.all([
        fetchBuffer(`${base}/en-pt/model.bin`),
        fetchBuffer(`${base}/en-pt/lex.bin`),
        fetchBuffer(`${base}/en-pt/vocab.spm`),
      ]);
      return {
        model,
        shortlist,
        vocabs: [vocab],
        qualityModel: undefined,
        config: { 'gemm-precision': 'int8shiftAlphaAll' },
      };
    }

    // Mesma ideia do original, mas apontando para o worker estático (o bundler não consegue
    // empacotar o worker junto do arquivo .wasm).
    async loadWorker() {
      const worker = new Worker(`${base}/bergamot/translator-worker.js`);
      let serial = 0;
      const pending = new Map<
        number,
        { accept: (value: unknown) => void; reject: (error: Error) => void }
      >();
      const call = (name: string, ...args: unknown[]) =>
        new Promise((accept, reject) => {
          const id = ++serial;
          pending.set(id, { accept, reject });
          worker.postMessage({ id, name, args });
        });
      worker.addEventListener('message', (event: MessageEvent) => {
        const { id, result, error } = event.data as {
          id: number;
          result?: unknown;
          error?: { message?: string };
        };
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        if (error !== undefined) entry.reject(new Error(error.message ?? 'Erro no tradutor'));
        else entry.accept(result);
      });
      // Se o worker cair, quem espera resposta recebe o erro em vez de ficar parado para sempre
      const failAll = (error: Error) => {
        for (const entry of pending.values()) entry.reject(error);
        pending.clear();
        this.onerror(error);
      };
      worker.addEventListener('error', (event) =>
        failAll(new Error(event.message ? String(event.message) : 'O tradutor parou de responder'))
      );
      worker.addEventListener('messageerror', () =>
        failAll(new Error('O tradutor enviou uma mensagem inválida'))
      );
      await call('initialize', this.options);
      return {
        worker,
        exports: new Proxy(
          {},
          {
            get(_target, name) {
              if (name !== 'then') return (...args: unknown[]) => call(String(name), ...args);
              return undefined;
            },
          }
        ),
      };
    }
  }

  const backing = new LocalBacking();
  const translator = new LatencyOptimisedTranslator(
    { pivotLanguage: null, cacheSize: 2000 },
    backing
  );

  return {
    async translate(text: string): Promise<string> {
      const response = await translator.translate({ from: 'en', to: 'pt', text, html: false });
      return response.target.text;
    },
    dispose() {
      translator.delete();
    },
  };
}
