import { lazy, type ComponentType } from "react";

// As telas são baixadas sob demanda (um arquivo /assets/*.js por tela). Depois de um deploy, quem
// estava com o app aberto (principalmente o app instalado no iPhone) ainda pede os arquivos da
// versão antiga, que não existem mais: o import falha e a tela ficava branca e travada.
// Aqui, a primeira falha recarrega a página (que já vem com a versão nova).

const CHAVE = "legado-recarregou-em";
const JANELA_MS = 30_000;

export function ehFalhaDeVersao(erro: unknown): boolean {
    const msg = erro instanceof Error ? erro.message : String(erro);
    return /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch|MIME type|Unable to preload|Load failed/i.test(
        msg
    );
}

/** Recarrega uma vez; se já recarregou há pouco (o erro é outro), devolve false para mostrar a tela de erro. */
export function recarregarParaVersaoNova(): boolean {
    let ultima = 0;
    try {
        ultima = Number(sessionStorage.getItem(CHAVE) || 0);
        if (Date.now() - ultima < JANELA_MS) return false;
        sessionStorage.setItem(CHAVE, String(Date.now()));
    } catch {
        // sessionStorage indisponível: recarrega mesmo assim
    }
    window.location.reload();
    return true;
}

/** lazy() que, se o arquivo da tela não existir mais, recarrega em vez de quebrar. */
export function lazyComRecarga<T extends ComponentType<any>>(importar: () => Promise<{ default: T }>) {
    return lazy(() =>
        importar().catch((erro) => {
            if (ehFalhaDeVersao(erro) && recarregarParaVersaoNova()) {
                // A página vai recarregar: segura o Suspense até lá em vez de piscar erro.
                return new Promise<{ default: T }>(() => undefined);
            }
            throw erro;
        })
    );
}
