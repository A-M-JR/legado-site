import { supabase } from "@/lib/supabaseClient";
import { usuarioAtual } from "@/lib/sessao";

export type MiScope = {
    titularId: string | null;
    authId: string;
};

/**
 * Tabela inexistente (migration não rodou). Só nesse caso vale cair no localStorage: antes qualquer
 * erro (rede, permissão) contava como "sem banco" e o perfil voltava vazio, abrindo o cadastro inicial.
 */
export function tabelaAusente(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    const msg = error.message?.toLowerCase() ?? "";
    return (
        error.code === "PGRST205" ||
        error.code === "42P01" ||
        msg.includes("could not find the table") ||
        /relation .* does not exist/.test(msg)
    );
}

export const SEM_SESSAO = "Sessão expirada. Saia e entre de novo na sua conta.";
// Update/delete barrado pela permissão do banco não dá erro: só não muda nenhuma linha.
export const NAO_SALVOU = "Não foi possível salvar. Tente de novo.";
export const NAO_EXCLUIU = "Não foi possível excluir. Tente de novo.";

export async function getMiScope(): Promise<MiScope | null> {
    // Sem resposta do servidor, vale a sessão salva no aparelho (antes virava "sem login"
    // e o perfil local vazio abria o cadastro inicial).
    const user = await usuarioAtual(supabase.auth);
    if (!user) return null;

    // Erro aqui não pode virar "sem titular": tudo passaria a ler/gravar pelo auth_id errado.
    const { data: ua, error: erroUa } = await supabase
        .from("usuarios_app")
        .select("titular_id")
        .eq("auth_id", user.id)
        .maybeSingle();
    if (erroUa) throw new Error(erroUa.message);

    let titularId = ua?.titular_id ?? null;

    if (!titularId) {
        const { data: titular, error: erroTitular } = await supabase
            .from("titulares")
            .select("id")
            .eq("auth_id", user.id)
            .maybeSingle();
        if (erroTitular) throw new Error(erroTitular.message);
        titularId = titular?.id ?? null;
    }

    return { titularId, authId: user.id };
}

export type TitularConta = {
    nome: string;
    fotoUrl?: string;
};

export type ContaDados = {
    titularId: string | null;
    podeEditar: boolean;
    email: string;
    nome: string;
    telefone: string;
    cpf: string;
    dataNascimento: string;
    fotoUrl?: string;
};

function formatDataBR(iso: string | null | undefined): string {
    if (!iso) return "";
    const [y, m, d] = iso.split("T")[0].split("-");
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
}

/** "dd/mm/aaaa" -> "aaaa-mm-dd"; vazio vira null (coluna DATE não aceita ""). Data inválida lança erro. */
export function dataNascimentoISO(br: string): string | null {
    const texto = br.trim();
    if (!texto) return null;
    const m = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) throw new Error("Data de nascimento inválida. Use dia/mês/ano, por exemplo 05/03/1950.");
    const [, d, mes, y] = m;
    const dt = new Date(Number(y), Number(mes) - 1, Number(d));
    if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(mes) - 1 || dt.getDate() !== Number(d)) {
        throw new Error("Data de nascimento inválida. Confira o dia e o mês.");
    }
    return `${y}-${mes.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

async function fetchTitularRow(scope: MiScope) {
    if (scope.titularId) {
        const { data } = await supabase
            .from("titulares")
            .select("id, nome, telefone, cpf, data_nascimento, email, imagem_url, auth_id")
            .eq("id", scope.titularId)
            .maybeSingle();
        return data;
    }

    const { data } = await supabase
        .from("titulares")
        .select("id, nome, telefone, cpf, data_nascimento, email, imagem_url, auth_id")
        .eq("auth_id", scope.authId)
        .maybeSingle();
    return data;
}

export async function getTitularConta(): Promise<TitularConta | null> {
    const scope = await getMiScope();
    if (!scope) return null;

    const data = await fetchTitularRow(scope);
    if (!data?.nome) return null;
    return {
        nome: String(data.nome),
        fotoUrl: data.imagem_url ? String(data.imagem_url) : undefined,
    };
}

export async function getContaDados(): Promise<ContaDados | null> {
    const scope = await getMiScope();
    if (!scope) return null;

    const {
        data: { user },
    } = await supabase.auth.getUser();
    const data = await fetchTitularRow(scope);

    if (!data) {
        return {
            titularId: null,
            podeEditar: false,
            email: user?.email ?? "",
            nome: "",
            telefone: "",
            cpf: "",
            dataNascimento: "",
        };
    }

    return {
        titularId: String(data.id),
        podeEditar: data.auth_id === scope.authId,
        email: String(data.email || user?.email || ""),
        nome: String(data.nome ?? ""),
        telefone: String(data.telefone ?? ""),
        cpf: String(data.cpf ?? ""),
        dataNascimento: formatDataBR(data.data_nascimento),
        fotoUrl: data.imagem_url ? String(data.imagem_url) : undefined,
    };
}

export async function updateContaDados(dados: {
    telefone: string;
    cpf: string;
    dataNascimento: string;
}): Promise<void> {
    // Valida antes de qualquer gravação.
    const dataNascimento = dataNascimentoISO(dados.dataNascimento);

    const scope = await getMiScope();
    if (!scope) throw new Error(SEM_SESSAO);

    const row = await fetchTitularRow(scope);
    if (!row?.id) throw new Error("Conta não encontrada.");
    if (row.auth_id !== scope.authId) {
        throw new Error("Você não tem permissão para alterar estes dados.");
    }

    const { data, error } = await supabase
        .from("titulares")
        .update({
            telefone: dados.telefone,
            cpf: dados.cpf || null,
            data_nascimento: dataNascimento,
        })
        .eq("id", row.id)
        .select("id");

    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error(NAO_SALVOU);
}

export function scopePayload(scope: MiScope) {
    return {
        titular_id: scope.titularId,
        auth_id: scope.authId,
    };
}

type ScopedQuery = {
    eq: (column: string, value: string) => ScopedQuery;
};

// T sem restrição de propósito: "T extends ScopedQuery" fazia o TS comparar a fundo o builder do
// Supabase em cada chamada (TS2589). .eq() devolve o mesmo builder, então o tipo é preservado.
export function applyScope<T>(query: T, scope: MiScope): T {
    const q = query as unknown as ScopedQuery;
    if (scope.titularId) return q.eq("titular_id", scope.titularId) as unknown as T;
    return q.eq("auth_id", scope.authId) as unknown as T;
}
