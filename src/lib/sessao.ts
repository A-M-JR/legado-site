import type { SupabaseClient, User } from "@supabase/supabase-js";

// Checagem de login das telas internas (PrivateRoute). Separado para dar para testar sem React.

// Sem limite, uma chamada travada (iPhone voltando do segundo plano, rede ruim) deixava
// "Carregando seu ambiente..." para sempre.
export const LIMITE_MS = 12_000;

export class FalhaDeRede extends Error {}

export function comLimite<T>(promessa: PromiseLike<T>, ms = LIMITE_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new FalhaDeRede("tempo esgotado")), ms);
        Promise.resolve(promessa).then(
            (v) => {
                clearTimeout(timer);
                resolve(v);
            },
            (e) => {
                clearTimeout(timer);
                reject(e);
            }
        );
    });
}

type ErroLike = { name?: string; status?: number; message?: string } | null | undefined;

/** Erro de conexão (e não "sem sessão" / "sem permissão"): não é motivo para mandar ao login. */
export function ehErroDeRede(erro: ErroLike): boolean {
    if (!erro) return false;
    if (erro instanceof FalhaDeRede) return true;
    if (erro.name === "AuthRetryableFetchError") return true;
    if (typeof erro.status === "number") return erro.status === 0 || erro.status >= 500;
    return /fetch|network|load failed|timeout/i.test(erro.message ?? "");
}

/**
 * Usuário logado. A sessão salva no aparelho vale quando o servidor não responde; só o servidor
 * dizendo que a sessão não vale (ou não existir sessão) manda para o login.
 */
export async function usuarioAtual(auth: Pick<SupabaseClient["auth"], "getSession" | "getUser">, ms = LIMITE_MS): Promise<User | null> {
    const {
        data: { session },
    } = await comLimite(auth.getSession(), ms);
    if (!session) return null;

    try {
        const { data, error } = await comLimite(auth.getUser(), ms);
        if (data?.user) return data.user;
        if (ehErroDeRede(error)) return session.user;
        return null;
    } catch (erro) {
        if (ehErroDeRede(erro as ErroLike)) return session.user;
        throw erro;
    }
}
