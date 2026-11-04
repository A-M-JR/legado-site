import { supabase } from "@/lib/supabaseClient";
import { removerArquivo } from "@/lib/uploadArquivo";
import type { ExameArquivo, ExameMp } from "../types";
import { applyScope, getMpScope } from "./mpScope";

export function mapExame(row: Record<string, unknown>): ExameMp {
    const arquivos = Array.isArray(row.arquivos) ? (row.arquivos as ExameArquivo[]) : [];
    return {
        id: String(row.id),
        titularId: String(row.titular_id ?? ""),
        nomeExame: String(row.nome_exame ?? ""),
        tipo: (row.tipo as ExameMp["tipo"]) ?? "laboratorial",
        medicoSolicitante: String(row.medico_solicitante ?? ""),
        especialidade: String(row.especialidade ?? ""),
        laboratorio: String(row.laboratorio ?? ""),
        dataSolicitacao: row.data_solicitacao ? String(row.data_solicitacao) : "",
        dataHoraAgendada: row.data_hora_agendada ? String(row.data_hora_agendada) : "",
        dataRealizacao: row.data_realizacao ? String(row.data_realizacao) : "",
        status: (row.status as ExameMp["status"]) ?? "solicitado",
        resultadoResumo: String(row.resultado_resumo ?? ""),
        observacoes: String(row.observacoes ?? ""),
        arquivos,
        origem: (row.origem as ExameMp["origem"]) ?? "paciente",
    };
}

/**
 * Anexos atuais de um exame, lidos direto do banco. Lança erro em vez de devolver vazio:
 * antes, uma falha de rede virava "sem anexos" e o update seguinte apagava todos (até o laudo da clínica).
 */
async function anexosAtuais(id: string): Promise<{ arquivos: ExameArquivo[]; origem: ExameMp["origem"] }> {
    const { data, error } = await supabase
        .from("mp_exames")
        .select("arquivos, origem")
        .eq("id", id)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Exame não encontrado.");
    return {
        arquivos: Array.isArray(data.arquivos) ? (data.arquivos as ExameArquivo[]) : [],
        origem: (data.origem as ExameMp["origem"]) ?? "paciente",
    };
}

export const examesService = {
    /** Lança erro se a consulta falhar (a tela mostra "tentar de novo" em vez de "nenhum exame"). */
    async list(): Promise<ExameMp[]> {
        const scope = await getMpScope();
        if (!scope) return [];

        let query = supabase
            .from("mp_exames")
            .select("*")
            .order("created_at", { ascending: false });
        query = applyScope(query, scope);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapExame);
    },

    /**
     * Lista depois de gravar. Se só o recarregamento falhar, devolve null: o que foi gravado está
     * salvo, e a tela não deve dizer "erro ao salvar" (a pessoa salvaria de novo e duplicaria).
     */
    async listaAtualizada(): Promise<ExameMp[] | null> {
        return this.list().catch(() => null);
    },

    async add(exame: {
        nomeExame: string;
        tipo: ExameMp["tipo"];
        medicoSolicitante: string;
        especialidade: string;
        laboratorio: string;
        dataSolicitacao: string;
        dataRealizacao: string;
        status: ExameMp["status"];
        resultadoResumo: string;
        observacoes: string;
        arquivos: ExameArquivo[];
    }): Promise<ExameMp[] | null> {
        const scope = await getMpScope();
        if (!scope?.titularId) {
            throw new Error("Conta sem paciente vinculado.");
        }

        const { error } = await supabase.from("mp_exames").insert({
            titular_id: scope.titularId,
            auth_id: scope.authId,
            parceiro_id: scope.parceiroId,
            nome_exame: exame.nomeExame,
            tipo: exame.tipo,
            medico_solicitante: exame.medicoSolicitante,
            especialidade: exame.especialidade,
            laboratorio: exame.laboratorio,
            data_solicitacao: exame.dataSolicitacao || null,
            data_realizacao: exame.dataRealizacao || null,
            status: exame.status,
            resultado_resumo: exame.resultadoResumo,
            observacoes: exame.observacoes,
            arquivos: exame.arquivos,
            origem: "paciente",
            criado_por: scope.authId,
        });
        if (error) throw new Error(error.message);

        return this.listaAtualizada();
    },

    async update(id: string, exame: Partial<ExameMp>): Promise<ExameMp[] | null> {
        const payload: Record<string, unknown> = {};
        if (exame.nomeExame !== undefined) payload.nome_exame = exame.nomeExame;
        if (exame.tipo !== undefined) payload.tipo = exame.tipo;
        if (exame.medicoSolicitante !== undefined) payload.medico_solicitante = exame.medicoSolicitante;
        if (exame.especialidade !== undefined) payload.especialidade = exame.especialidade;
        if (exame.laboratorio !== undefined) payload.laboratorio = exame.laboratorio;
        if (exame.dataSolicitacao !== undefined) payload.data_solicitacao = exame.dataSolicitacao || null;
        if (exame.dataRealizacao !== undefined) payload.data_realizacao = exame.dataRealizacao || null;
        if (exame.status !== undefined) payload.status = exame.status;
        if (exame.resultadoResumo !== undefined) payload.resultado_resumo = exame.resultadoResumo;
        if (exame.observacoes !== undefined) payload.observacoes = exame.observacoes;
        if (exame.arquivos !== undefined) payload.arquivos = exame.arquivos;

        const { error } = await supabase.from("mp_exames").update(payload).eq("id", id);
        if (error) throw new Error(error.message);

        return this.listaAtualizada();
    },

    async anexar(id: string, arquivo: ExameArquivo): Promise<ExameMp[] | null> {
        return this.anexarVarios(id, [arquivo]);
    },

    /** Anexa vários de uma vez, marcando que o envio partiu do paciente. */
    async anexarVarios(id: string, novos: ExameArquivo[]): Promise<ExameMp[] | null> {
        if (novos.length === 0) return this.listaAtualizada();

        // Lê a lista no momento de gravar (não a da tela, que pode estar velha) e só acrescenta.
        const atual = await anexosAtuais(id);
        const enviadoEm = new Date().toISOString();
        const arquivos = [
            ...atual.arquivos,
            ...novos.map((a) => ({ ...a, origem: "paciente" as const, enviadoEm })),
        ];
        return this.update(id, { arquivos });
    },

    /** O paciente só apaga o que ele mesmo enviou; laudo da clínica fica. */
    async removerAnexo(id: string, path: string): Promise<ExameMp[] | null> {
        const atual = await anexosAtuais(id);
        const alvo = atual.arquivos.find((a) => a.path === path);

        const origemAnexo = alvo?.origem ?? atual.origem;
        if (origemAnexo === "clinica") {
            throw new Error("Laudo enviado pela clínica só pode ser removido por ela.");
        }

        const arquivos = atual.arquivos.filter((a) => a.path !== path);
        const lista = await this.update(id, { arquivos });
        await removerArquivo(path).catch(() => undefined);
        return lista;
    },

    /** Apaga o exame e, depois, os arquivos dele no storage (antes ficavam órfãos). */
    async remove(id: string): Promise<ExameMp[] | null> {
        const paths = await anexosAtuais(id)
            .then((a) => a.arquivos.map((arq) => arq.path))
            .catch(() => [] as string[]);

        const { error } = await supabase.from("mp_exames").delete().eq("id", id);
        if (error) throw new Error(error.message);

        await Promise.all(paths.map((p) => removerArquivo(p).catch(() => undefined)));
        return this.listaAtualizada();
    },

    pendentes(list: ExameMp[]): ExameMp[] {
        return list.filter((e) => e.status === "solicitado" || e.status === "agendado");
    },
};
