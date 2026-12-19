import { supabase } from "@/lib/supabaseClient";
import type {
    CirurgiaMp,
    CirurgiaStatus,
    EtapaCirurgia,
    EtapaCirurgiaTipo,
    EtapaOpcao,
} from "../types";
import { applyScope, getMpScope } from "./mpScope";

export function mapCirurgia(row: Record<string, unknown>): CirurgiaMp {
    return {
        id: String(row.id),
        titularId: String(row.titular_id ?? ""),
        authId: row.auth_id ? String(row.auth_id) : null,
        parceiroId: String(row.parceiro_id ?? ""),
        unidadeId: row.unidade_id ? String(row.unidade_id) : null,
        procedimento: String(row.procedimento ?? ""),
        cirurgiao: String(row.cirurgiao ?? ""),
        hospital: String(row.hospital ?? ""),
        dataCirurgia: row.data_cirurgia ? String(row.data_cirurgia) : null,
        orientacaoJejum: String(row.orientacao_jejum ?? ""),
        observacoes: String(row.observacoes ?? ""),
        status: (row.status as CirurgiaStatus) ?? "indicada",
        dataAlta: row.data_alta ? String(row.data_alta) : null,
        criadoEm: String(row.created_at ?? ""),
    };
}

function mapOpcoes(valor: unknown): EtapaOpcao[] {
    if (!Array.isArray(valor)) return [];
    return valor
        .filter((o): o is Record<string, unknown> => !!o && typeof o === "object")
        .map((o) => ({
            id: String(o.id ?? ""),
            label: String(o.label ?? ""),
            concluida: o.concluida === true,
        }))
        .filter((o) => o.id && o.label);
}

export function mapEtapa(row: Record<string, unknown>): EtapaCirurgia {
    return {
        id: String(row.id),
        cirurgiaId: String(row.cirurgia_id ?? ""),
        titularId: String(row.titular_id ?? ""),
        tipo: (row.tipo as EtapaCirurgiaTipo) ?? "outro",
        titulo: String(row.titulo ?? ""),
        descricao: String(row.descricao ?? ""),
        opcoes: mapOpcoes(row.opcoes),
        resposta: row.resposta ? String(row.resposta) : null,
        respostaLabel: row.resposta_label ? String(row.resposta_label) : null,
        respondidoEm: row.respondido_em ? String(row.respondido_em) : null,
        concluida: Boolean(row.concluida),
        ordem: Number(row.ordem ?? 0),
    };
}

/** Status em que a cirurgia ainda é acompanhada no app do paciente. */
export const CIRURGIA_EM_ANDAMENTO: CirurgiaStatus[] = ["indicada", "agendada", "realizada", "alta"];

export const CIRURGIA_STATUS_LABEL: Record<CirurgiaStatus, string> = {
    indicada: "Em preparação",
    agendada: "Data marcada",
    realizada: "Realizada",
    alta: "Alta hospitalar",
    concluida: "Concluída",
    cancelada: "Cancelada",
};

/** Lado do paciente: só lê a cirurgia; responde as etapas pela RPC. */
export const cirurgiaService = {
    /** Cirurgia em andamento mais recente do paciente (ou null). */
    async atual(): Promise<CirurgiaMp | null> {
        const scope = await getMpScope();
        if (!scope) return null;

        let query = supabase
            .from("mp_cirurgias")
            .select("*")
            .in("status", CIRURGIA_EM_ANDAMENTO)
            .order("created_at", { ascending: false })
            .limit(1);
        query = applyScope(query, scope);

        const { data, error } = await query;
        // Banco sem a migration 039 (tabela inexistente) = paciente sem cirurgia.
        if (error) return null;
        return data?.[0] ? mapCirurgia(data[0]) : null;
    },

    async etapas(cirurgiaId: string): Promise<EtapaCirurgia[]> {
        const { data, error } = await supabase
            .from("mp_cirurgia_etapas")
            .select("*")
            .eq("cirurgia_id", cirurgiaId)
            .order("ordem");
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapEtapa);
    },

    async responder(etapaId: string, resposta: string): Promise<void> {
        const { error } = await supabase.rpc("mp_responder_etapa_cirurgia", {
            p_etapa_id: etapaId,
            p_resposta: resposta,
        });
        if (error) throw new Error(error.message);
    },

    /** Mensagem de boas-vindas configurada pela clínica, já com as variáveis trocadas. */
    async boasVindas(cirurgia: CirurgiaMp, nomePaciente: string): Promise<string> {
        const [{ data: cfg }, { data: parceiro }] = await Promise.all([
            supabase
                .from("mp_parceiro_config")
                .select("cirurgia_boas_vindas")
                .eq("parceiro_id", cirurgia.parceiroId)
                .maybeSingle(),
            supabase.from("parceiros").select("nome").eq("id", cirurgia.parceiroId).maybeSingle(),
        ]);
        return preencherBoasVindas(String(cfg?.cirurgia_boas_vindas ?? ""), {
            paciente: nomePaciente.split(" ")[0] ?? "",
            clinica: String(parceiro?.nome ?? ""),
            procedimento: cirurgia.procedimento,
        });
    },
};

/** Mesma troca de variáveis que o banco faz ao enviar a notificação de boas-vindas. */
export function preencherBoasVindas(
    texto: string,
    v: { paciente: string; clinica: string; procedimento: string }
): string {
    return texto
        .split("{paciente}")
        .join(v.paciente)
        .split("{clinica}")
        .join(v.clinica || "clínica")
        .split("{procedimento}")
        .join(v.procedimento ? ` (${v.procedimento})` : "")
        .trim();
}

/** Etapas ainda em aberto (sem resposta que conclua). */
export function etapasPendentes(etapas: EtapaCirurgia[]): EtapaCirurgia[] {
    return etapas.filter((e) => !e.concluida);
}
