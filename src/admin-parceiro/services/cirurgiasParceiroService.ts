import { supabase } from "@/lib/supabaseClient";
import {
    mapCirurgia,
    mapConteudo,
    mapEtapa,
    mapMensagem,
    mapPerguntas,
    perguntasParaBanco,
} from "@/modules/medicina-preventiva/services/cirurgiaService";
import type {
    CirurgiaMensagem,
    CirurgiaMp,
    ConteudoCirurgia,
    ContatoCanal,
    CirurgiaStatus,
    EtapaCirurgia,
    EtapaOpcao,
    ReguaAcao,
    ReguaBase,
    ReguaModelo,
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

export type CirurgiaComEtapas = CirurgiaMp & { etapas: EtapaCirurgia[]; mensagens: CirurgiaMensagem[] };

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
            .select("*, mp_cirurgia_etapas(*), mp_cirurgia_mensagens(*)")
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
            const mensagens = (
                (row as { mp_cirurgia_mensagens?: Record<string, unknown>[] }).mp_cirurgia_mensagens ?? []
            )
                .map(mapMensagem)
                .sort((a, b) => a.enviadaEm.localeCompare(b.enviadaEm));
            return { ...cirurgia, pacienteNome: nomes.get(cirurgia.titularId) ?? "", etapas, mensagens };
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
};

// ---------------------------------------------------------------------------------------------
// Régua de mensagens, conteúdos e configurações da jornada cirúrgica

export type ReguaModeloInput = Omit<ReguaModelo, "id">;

export function mapModelo(row: Record<string, unknown>): ReguaModelo {
    return {
        id: String(row.id),
        base: (row.base as ReguaBase) === "alta" ? "alta" : "cirurgia",
        dias: Number(row.dias ?? 0),
        hora: Number(row.hora ?? 9),
        titulo: String(row.titulo ?? ""),
        texto: String(row.texto ?? ""),
        anexoUrl: String(row.anexo_url ?? ""),
        acao: (row.acao as ReguaAcao) ?? "confirmar",
        linkUrl: String(row.link_url ?? ""),
        perguntas: mapPerguntas(row.perguntas),
        ativo: row.ativo !== false,
    };
}

/** Ordem cronológica: pré-operatório, dia da cirurgia, depois pós (alta conta depois da cirurgia). */
export function ordenarRegua(modelos: ReguaModelo[]): ReguaModelo[] {
    const peso = (m: ReguaModelo) => (m.base === "alta" ? 0.5 : 0) + m.dias + m.hora / 100;
    return [...modelos].sort((a, b) => peso(a) - peso(b));
}

/** "D-1 às 18h", "D+1 da alta às 10h". */
export function rotuloQuando(m: { base: ReguaBase; dias: number; hora?: number }): string {
    const d = m.dias === 0 ? "D0" : m.dias > 0 ? `D+${m.dias}` : `D${m.dias}`;
    const base = m.base === "alta" ? " da alta" : "";
    const hora = m.hora !== undefined ? ` às ${m.hora}h` : "";
    return `${d}${base}${hora}`;
}

function modeloParaBanco(m: ReguaModeloInput) {
    return {
        base: m.base,
        dias: m.dias,
        hora: m.hora,
        titulo: m.titulo,
        texto: m.texto,
        anexo_url: m.anexoUrl,
        acao: m.acao,
        link_url: m.linkUrl,
        perguntas: m.acao === "pesquisa" ? perguntasParaBanco(m.perguntas) : [],
        ativo: m.ativo,
    };
}

export const reguaService = {
    /** Lista a régua; na primeira vez o banco cria os modelos padrão. */
    async list(): Promise<ReguaModelo[]> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) return [];
        await supabase.rpc("mp_cirurgia_regua_padrao", { p_adicionar_padrao: false });
        const { data, error } = await supabase
            .from("mp_cirurgia_regua")
            .select("*")
            .eq("parceiro_id", scope.parceiroId);
        if (error) throw new Error(error.message);
        return ordenarRegua((data ?? []).map(mapModelo));
    },

    async adicionarPadrao(): Promise<number> {
        const { data, error } = await supabase.rpc("mp_cirurgia_regua_padrao", { p_adicionar_padrao: true });
        if (error) throw new Error(error.message);
        return Number(data ?? 0);
    },

    async create(m: ReguaModeloInput): Promise<void> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) throw new Error("Parceiro não identificado.");
        const { error } = await supabase
            .from("mp_cirurgia_regua")
            .insert({ ...modeloParaBanco(m), parceiro_id: scope.parceiroId });
        if (error) throw new Error(error.message);
    },

    async update(id: string, m: ReguaModeloInput): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_regua").update(modeloParaBanco(m)).eq("id", id);
        if (error) throw new Error(error.message);
    },

    async setAtivo(id: string, ativo: boolean): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_regua").update({ ativo }).eq("id", id);
        if (error) throw new Error(error.message);
    },

    async remove(id: string): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_regua").delete().eq("id", id);
        if (error) throw new Error(error.message);
    },
};

export type ConteudoInput = Omit<ConteudoCirurgia, "id">;

export const conteudosCirurgiaService = {
    async list(): Promise<ConteudoCirurgia[]> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) return [];
        const { data, error } = await supabase
            .from("mp_cirurgia_conteudos")
            .select("*")
            .eq("parceiro_id", scope.parceiroId)
            .order("ordem")
            .order("created_at");
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapConteudo);
    },

    async create(c: ConteudoInput): Promise<void> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) throw new Error("Parceiro não identificado.");
        const { error } = await supabase.from("mp_cirurgia_conteudos").insert({
            parceiro_id: scope.parceiroId,
            tipo: c.tipo,
            titulo: c.titulo,
            descricao: c.descricao,
            url: c.url,
            procedimento: c.procedimento,
            ativo: c.ativo,
            ordem: c.ordem,
        });
        if (error) throw new Error(error.message);
    },

    async update(id: string, c: Partial<ConteudoInput>): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_conteudos").update(c).eq("id", id);
        if (error) throw new Error(error.message);
    },

    async remove(id: string): Promise<void> {
        const { error } = await supabase.from("mp_cirurgia_conteudos").delete().eq("id", id);
        if (error) throw new Error(error.message);
    },
};

export type ConfigJornada = {
    boasVindas: string;
    contatoCanal: ContatoCanal;
    siteUrl: string;
    alarmeMensagem: string;
};

export const configJornadaService = {
    async get(): Promise<ConfigJornada> {
        const scope = await getParceiroScope();
        const vazio: ConfigJornada = { boasVindas: "", contatoCanal: "whatsapp", siteUrl: "", alarmeMensagem: "" };
        if (!scope?.parceiroId) return vazio;
        const { data } = await supabase
            .from("mp_parceiro_config")
            .select("*")
            .eq("parceiro_id", scope.parceiroId)
            .maybeSingle();
        if (!data) return vazio;
        const canal = data.contato_canal as ContatoCanal | undefined;
        return {
            boasVindas: String(data.cirurgia_boas_vindas ?? ""),
            contatoCanal: canal === "telefone" || canal === "ambos" ? canal : "whatsapp",
            siteUrl: String(data.site_url ?? ""),
            alarmeMensagem: String(data.alarme_mensagem ?? ""),
        };
    },

    async save(cfg: ConfigJornada): Promise<void> {
        const scope = await getParceiroScope();
        if (!scope?.parceiroId) throw new Error("Parceiro não identificado.");
        const { error } = await supabase.from("mp_parceiro_config").upsert(
            {
                parceiro_id: scope.parceiroId,
                cirurgia_boas_vindas: cfg.boasVindas,
                contato_canal: cfg.contatoCanal,
                site_url: cfg.siteUrl,
                alarme_mensagem: cfg.alarmeMensagem,
            },
            { onConflict: "parceiro_id" }
        );
        if (error) throw new Error(error.message);
    },
};

/** Resumo das mensagens de uma cirurgia, para o card fechado no painel. */
export function resumoMensagens(mensagens: CirurgiaMensagem[]) {
    return {
        semResposta: mensagens.filter((m) => m.acao !== "nenhuma" && !m.respondidaEm).length,
        alertas: mensagens.filter((m) => m.alerta).length,
        impressos: mensagens.filter((m) => m.pediuImpresso).length,
    };
}
