import { lazy, type ComponentType } from "react";

// As telas são baixadas sob demanda (um arquivo /assets/*.js por tela). Depois de um deploy, quem
// estava com o app aberto (principalmente o app instalado no iPhone) ainda pede os arquivos da
// versão antiga, que não existem mais: o import falha e a tela ficava branca e travada.
// Aqui, a primeira falha recarrega a página (que já vem com a versão nova).
// O index.html tem uma proteção irmã (script inline) para quando nem o JS principal carrega;
// as duas usam a mesma chave para não entrarem em loop.

const CHAVE = "legado-recarregou-em";
const JANELA_MS = 30_000;
export const PARAM_RECARGA = "_r";

export function ehFalhaDeVersao(erro: unknown): boolean {
    const msg = erro instanceof Error ? erro.message : String(erro);
    return /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch|MIME type|Unable to preload|Load failed/i.test(
        msg
    );
}

/**
 * Recarrega com um parâmetro novo na URL: o iPhone (principalmente o app da Tela de Início) às vezes
 * devolve o index.html antigo do cache num reload() comum, e o JS antigo não existe mais → tela branca.
 */
export function recarregarSemCache(): void {
    try {
        const url = new URL(window.location.href);
        url.searchParams.set(PARAM_RECARGA, String(Date.now()));
        window.location.replace(url.toString());
    } catch {
        window.location.reload();
    }
}

/** Recarrega uma vez; se já recarregou há pouco (o erro é outro), devolve false para mostrar a tela de erro. */
export function recarregarParaVersaoNova(): boolean {
    try {
        const ultima = Number(sessionStorage.getItem(CHAVE) || 0);
        if (Date.now() - ultima < JANELA_MS) return false;
        sessionStorage.setItem(CHAVE, String(Date.now()));
    } catch {
        // sessionStorage indisponível: recarrega mesmo assim
    }
    recarregarSemCache();
    return true;
}

/** Tira o parâmetro de recarga da barra de endereço depois que a página nova abriu. */
export function limparParametroRecarga(): void {
    try {
        const url = new URL(window.location.href);
        if (!url.searchParams.has(PARAM_RECARGA)) return;
        url.searchParams.delete(PARAM_RECARGA);
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch {
        // sem history: deixa o parâmetro, não atrapalha
    }
}

// Páginas abertas sem login (site, nota, links de mensagem/memória, cadastro). Quem caiu num erro
// nelas pode não ter conta: o "Início" da tela de erro volta para o site em vez de pedir login.
const PUBLICAS = [
    /^\/$/,
    /^\/recordacoes-publicas\//,
    /^\/nota\//,
    /^\/n\//,
    /^\/melhor-idade\/memoria\//,
    /^\/medicina-preventiva\/mensagem\//,
    /^\/consulta-recordacao/,
    /^\/privacidade/,
    /^\/legado-app\/(login|redefinir-senha|titulares\/novo)/,
    /^\/bloqueado/,
];

/** Para onde o botão "Início" da tela de erro leva, conforme a área em que a pessoa está. */
export function inicioDaArea(pathname: string): string {
    if (PUBLICAS.some((re) => re.test(pathname))) return "/";
    if (pathname.startsWith("/admin-parceiro")) return "/admin-parceiro";
    if (pathname.startsWith("/admin")) return "/admin";
    if (pathname.startsWith("/melhor-idade")) return "/melhor-idade";
    if (pathname.startsWith("/medicina-preventiva")) return "/medicina-preventiva";
    return "/legado-app/selecao-modulos";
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
