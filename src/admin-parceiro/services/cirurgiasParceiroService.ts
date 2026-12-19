import { supabase } from "@/lib/supabaseClient";
import { mapCirurgia, mapEtapa } from "@/modules/medicina-preventiva/services/cirurgiaService";
import type {
    CirurgiaMp,
    CirurgiaStatus,
    EtapaCirurgia,
    EtapaOpcao,
} from "@/modules/medicina-preventiva/types";
import { getParceiroScope, mapaNomesPacientes } from "./parceiroScope";

export type CirurgiaInput = {
    titularId: string;
    authId?: string | null;
    unidadeId?: string | null;
    procedimento: string;
    cirurgiao: string;
    hospital: string;
    dataCirurgia: string | null;
    orientacaoJejum: string;
    observacoes: string;
    status?: CirurgiaStatus;
};

export type CirurgiaComEtapas = CirurgiaMp & { etapas: EtapaCirurgia[] };

/** Opções de uma etapa criada pela equipe (ex.: "Trazer exames de imagem"). */
export const OPCOES_ETAPA_SIMPLES: EtapaOpcao[] = [
    { id: "nao_fiz", label: "Ainda não fiz", concluida: false },
    { id: "feito", label: "Já fiz", concluida: true },
];

export const cirurgiasParceiroService = {
    async list(filtro: { status?: CirurgiaStatus | "ativas" | "todas" } = {}): Promise<CirurgiaComEtapas[]> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) return [];

        let query = supabase
            .from("mp_cirurgias")
            .select("*, mp_cirurgia_etapas(*)")
            .eq("parceiro_id", scope.parceiroId)
            .order("data_cirurgia", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: false });

        if (filtro.status === "ativas" || !filtro.status) {
            query = query.in("status", ["indicada", "agendada", "realizada", "alta"]);
        } else if (filtro.status !== "todas") {
            query = query.eq("status", filtro.status);
        }

        const { data, error } = await query;
        if (error) throw new Error(error.message);

        const nomes = await mapaNomesPacientes(scope.parceiroId);
        return (data ?? []).map((row) => {
            const cirurgia = mapCirurgia(row);
            const etapas = (
                (row as { mp_cirurgia_etapas?: Record<string, unknown>[] }).mp_cirurgia_etapas ?? []
            )
                .map(mapEtapa)
                .sort((a, b) => a.ordem - b.ordem);
            return { ...cirurgia, pacienteNome: nomes.get(cirurgia.titularId) ?? "", etapas };
        });
    },

    async create(input: CirurgiaInput): Promise<void> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) throw new Error("Parceiro não identificado.");

        const { error } = await supabase.from("mp_cirurgias").insert({
            titular_id: input.titularId,
            auth_id: input.authId ?? null,
            parceiro_id: scope.parceiroId,
            unidade_id: input.unidadeId ?? null,
            procedimento: input.procedimento,
            cirurgiao: input.cirurgiao,
            hospital: input.hospital,
            data_cirurgia: input.dataCirurgia,
            orientacao_jejum: input.orientacaoJejum,
            observacoes: input.observacoes,
            status: input.status ?? (input.dataCirurgia ? "agendada" : "indicada"),
            criado_por: scope.authId,
        });
        if (error) throw new Error(error.message);
    },

    async update(id: string, input: Partial<CirurgiaInput>): Promise<void> {
        const payload: Record<string, unknown> = {};
        if (input.unidadeId !== undefined) payload.unidade_id = input.unidadeId ?? null;
        if (input.procedimento !== undefined) payload.procedimento = input.procedimento;
        if (input.cirurgiao !== undefined) payload.cirurgiao = input.cirurgiao;
        if (input.hospital !== undefined) payload.hospital = input.hospital;
        if (input.dataCirurgia !== undefined) payload.data_cirurgia = input.dataCirurgia;
        if (input.orientacaoJejum !== undefined) payload.orientacao_jejum = input.orientacaoJejum;
        if (input.observacoes !== undefined) payload.observacoes = input.observacoes;
        if (input.status !== undefined) {
            payload.status = input.status;
            if (input.status === "alta") payload.data_alta = new Date().toISOString();
        }

        const { error } = await supabase.from("mp_cirurgias").update(payload).eq("id", id);
        if (error) throw new Error(error.message);
    },

    async remove(id: string): Promise<void> {
        const { error } = await supabase.from("mp_cirurgias").delete().eq("id", id);
        if (error) throw new Error(error.message);
    },

    /** A equipe marca a resposta pelo paciente (ex.: ele avisou por telefone). */
    async responderEtapa(etapaId: string, resposta: string): Promise<void> {
        const { error } = await supabase.rpc("mp_responder_etapa_cirurgia", {
            p_etapa_id: etapaId,
            p_resposta: resposta,
        });
        if (error) throw new Error(error.message);
    },

    async addEtapa(cirurgia: CirurgiaMp, titulo: string, descricao: string, ordem: number): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_etapas").insert({
            cirurgia_id: cirurgia.id,
            titular_id: cirurgia.titularId,
            parceiro_id: cirurgia.parceiroId,
            tipo: "outro",
            titulo,
            descricao,
            opcoes: OPCOES_ETAPA_SIMPLES,
            ordem,
        });
        if (error) throw new Error(error.message);
    },

    async removeEtapa(etapaId: string): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_etapas").delete().eq("id", etapaId);
        if (error) throw new Error(error.message);
    },

    async getBoasVindas(): Promise<string> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) return "";
        const { data } = await supabase
            .from("mp_parceiro_config")
            .select("cirurgia_boas_vindas")
            .eq("parceiro_id", scope.parceiroId)
            .maybeSingle();
        return String(data?.cirurgia_boas_vindas ?? "");
    },

    async salvarBoasVindas(texto: string): Promise<void> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) throw new Error("Parceiro não identificado.");
        const { error } = await supabase
            .from("mp_parceiro_config")
            .upsert(
                { parceiro_id: scope.parceiroId, cirurgia_boas_vindas: texto },
                { onConflict: "parceiro_id" }
            );
        if (error) throw new Error(error.message);
    },
};
