import { supabase } from "@/lib/supabaseClient";
import { getParceiroScope } from "./parceiroScope";
import { criarOuRetomarContaAuth } from "@/lib/cadastroAuth";

export type MembroEquipe = {
    id: string;
    authId: string;
    nome: string;
    email: string;
    role: string;
    status: string;
    criadoEm: string;
};

export const equipeService = {
    async list(): Promise<MembroEquipe[]> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) return [];

        const { data, error } = await supabase
            .from("usuarios_app")
            .select("id, auth_id, role, status, criado_em, nome, email")
            .eq("parceiro_id", scope.parceiroId)
            .in("role", ["parceiro_admin", "parceiro_operador"])
            .order("criado_em", { ascending: false });

        if (error || !data) return [];

        return data.map((row: Record<string, unknown>) => ({
            id: String(row.id),
            authId: String(row.auth_id ?? ""),
            nome: String(row.nome ?? ""),
            email: String(row.email ?? ""),
            role: String(row.role ?? ""),
            status: String(row.status ?? "ativo"),
            criadoEm: String(row.criado_em ?? ""),
        }));
    },

    /**
     * Cria a conta da operadora. O signUp troca a sessão ativa do navegador,
     * por isso a sessão do admin é restaurada no final (mesmo padrão do
     * NovoTitularDialog).
     */
    async criarOperador(input: {
        nome: string;
        email: string;
        senha: string;
    }): Promise<void> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) throw new Error("Parceiro não identificado.");

        const {
            data: { session: sessaoAdmin },
        } = await supabase.auth.getSession();

        if (!sessaoAdmin) throw new Error("Sessão do administrador não encontrada. Entre de novo.");

        let authId: string;
        try {
            // Retoma a conta se uma tentativa anterior parou no meio (ver lib/cadastroAuth.ts)
            authId = await criarOuRetomarContaAuth(input.email.trim(), input.senha, input.nome);
        } finally {
            await supabase.auth.setSession({
                access_token: sessaoAdmin.access_token,
                refresh_token: sessaoAdmin.refresh_token,
            });
        }

        // O vínculo é gravado com a sessão do admin da clínica: o banco (migration 038) só aceita
        // parceiro_operador criado pelo parceiro_admin — a conta nova não pode se auto-vincular.
        const { error: vinculoError } = await supabase.from("usuarios_app").insert({
            auth_id: authId,
            parceiro_id: scope.parceiroId,
            titular_id: null,
            role: "parceiro_operador",
            status: "ativo",
            nome: input.nome,
            email: input.email,
        });

        if (vinculoError) throw new Error(vinculoError.message);
    },

    async setStatus(id: string, status: "ativo" | "inativo"): Promise<void> {
        const { error } = await supabase.from("usuarios_app").update({ status }).eq("id", id);
        if (error) throw new Error(error.message);
    },
};
