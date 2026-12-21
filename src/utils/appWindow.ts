type TauriInvoke = (cmd: string, args?: unknown) => Promise<unknown>;

/**
 * Mostra a janela do app depois que a interface foi desenhada. A janela é criada escondida
 * (visible: false) para o usuário nunca ver o fundo branco do WebView2 antes do primeiro quadro.
 * No navegador (sem Tauri) não faz nada. Se falhar, o Rust mostra a janela sozinho em poucos segundos.
 */
export function showAppWindow(): void {
  const invoke = (window as unknown as { __TAURI_INTERNALS__?: { invoke?: TauriInvoke } })
    .__TAURI_INTERNALS__?.invoke;
  if (!invoke) return;
  // Dois quadros: o primeiro desenha o React, o segundo garante que já pintou na tela
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      void invoke('show_main_window').catch(() => {
        /* o plano B do Rust cuida disso */
      });
    })
  );
}
