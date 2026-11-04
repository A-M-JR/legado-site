import { supabase } from "@/lib/supabaseClient";
import type { ReceitaMp } from "../types";
import { applyScope, getMpScope, scopePayload } from "./mpScope";

function mapRow(row: Record<string, unknown>): ReceitaMp {
    return {
        id: String(row.id),
        medicamento: String(row.medicamento ?? ""),
        dosagem: String(row.dosagem ?? ""),
        frequencia: String(row.frequencia ?? ""),
        inicio: row.inicio ? String(row.inicio) : "",
        validade: row.validade ? String(row.validade) : "",
        medico: String(row.medico ?? ""),
        especialidade: String(row.especialidade ?? ""),
        dataConsulta: String(row.data_consulta ?? ""),
        fotoUrl: row.foto_url ? String(row.foto_url) : undefined,
        ativa: row.ativa !== false,
        observacoes: String(row.observacoes ?? ""),
        criadoEm: row.created_at ? String(row.created_at) : undefined,
    };
}

const SEM_SESSAO = "Sessão expirada. Saia e entre de novo na sua conta.";
// Update/delete barrado pela permissão do banco não dá erro: só não muda nenhuma linha.
const SEM_PERMISSAO = "Você não tem permissão para alterar esta receita.";

export const receitasService = {
    /** Lança erro se a consulta falhar (a tela mostra "tentar de novo" em vez de "nenhuma receita"). */
    async list(): Promise<ReceitaMp[]> {
        const scope = await getMpScope();
        if (!scope) return [];

        let query = supabase
            .from("mp_receitas")
            .select("*")
            .order("created_at", { ascending: false });
        query = applyScope(query, scope);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapRow);
    },

    /** Lista depois de gravar; null = gravou, mas recarregar falhou (não é erro de salvar). */
    async listaAtualizada(): Promise<ReceitaMp[] | null> {
        return this.list().catch(() => null);
    },

    async add(receita: Omit<ReceitaMp, "id">): Promise<ReceitaMp[] | null> {
        const scope = await getMpScope();
        if (!scope) throw new Error(SEM_SESSAO);

        const { error } = await supabase.from("mp_receitas").insert({
            ...scopePayload(scope),
            medicamento: receita.medicamento,
            dosagem: receita.dosagem,
            frequencia: receita.frequencia,
            inicio: receita.inicio || null,
            validade: receita.validade || null,
            medico: receita.medico,
            especialidade: receita.especialidade,
            data_consulta: receita.dataConsulta,
            foto_url: receita.fotoUrl ?? null,
            ativa: receita.ativa,
            observacoes: receita.observacoes,
        });
        if (error) throw new Error(error.message);

        return this.listaAtualizada();
    },

    async update(id: string, receita: Partial<Omit<ReceitaMp, "id">>): Promise<ReceitaMp[] | null> {
        const payload: Record<string, unknown> = {};
        if (receita.medicamento !== undefined) payload.medicamento = receita.medicamento;
        if (receita.dosagem !== undefined) payload.dosagem = receita.dosagem;
        if (receita.frequencia !== undefined) payload.frequencia = receita.frequencia;
        if (receita.inicio !== undefined) payload.inicio = receita.inicio || null;
        if (receita.validade !== undefined) payload.validade = receita.validade || null;
        if (receita.medico !== undefined) payload.medico = receita.medico;
        if (receita.especialidade !== undefined) payload.especialidade = receita.especialidade;
        if (receita.dataConsulta !== undefined) payload.data_consulta = receita.dataConsulta;
        if (receita.fotoUrl !== undefined) payload.foto_url = receita.fotoUrl ?? null;
        if (receita.ativa !== undefined) payload.ativa = receita.ativa;
        if (receita.observacoes !== undefined) payload.observacoes = receita.observacoes;

        const { data, error } = await supabase.from("mp_receitas").update(payload).eq("id", id).select("id");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(SEM_PERMISSAO);

        return this.listaAtualizada();
    },

    async setAtiva(id: string, ativa: boolean): Promise<ReceitaMp[] | null> {
        return this.update(id, { ativa });
    },

    async remove(id: string): Promise<ReceitaMp[] | null> {
        const { data, error } = await supabase.from("mp_receitas").delete().eq("id", id).select("id");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(SEM_PERMISSAO);
        return this.listaAtualizada();
    },
};
