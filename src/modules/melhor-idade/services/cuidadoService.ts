import { supabase } from "@/lib/supabaseClient";
import { hojeSP } from "@/modules/medicina-preventiva/lib/datas";
import type { CuidadoPeriodo, CuidadoTarefa, CuidadoTipo } from "../types";
import { applyScope, getMiScope, NAO_SALVOU, SEM_SESSAO, scopePayload } from "./miScope";
import { notificacoesService } from "./notificacoesService";

function mapRow(row: Record<string, unknown>): CuidadoTarefa {
    return {
        id: String(row.id),
        hora: String(row.hora),
        titulo: String(row.titulo),
        desc: row.descricao ? String(row.descricao) : undefined,
        tipo: row.tipo as CuidadoTipo,
        feito: feitoHoje(row),
        periodo: row.periodo as CuidadoPeriodo,
        responsavel: row.responsavel ? String(row.responsavel) : undefined,
    };
}

/**
 * "Feito" vale só para o dia (migration 032, coluna feito_em): o remédio de ontem não pode
 * aparecer como tomado hoje. Sem a coluna no banco, mantém o comportamento antigo.
 */
function feitoHoje(row: Record<string, unknown>): boolean {
    if (!row.feito) return false;
    if (!("feito_em" in row)) return true;
    return String(row.feito_em ?? "").slice(0, 10) === hojeSP();
}

let colunaFeitoEm: boolean | null = null; // null = ainda não sabemos se a migration 032 rodou

export const cuidadoService = {
    async list(): Promise<CuidadoTarefa[]> {
        const scope = await getMiScope();
        if (!scope) return [];

        let query = supabase.from("mi_cuidados").select("*").order("hora", { ascending: true });
        query = applyScope(query, scope);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        if (data?.length) colunaFeitoEm = "feito_em" in data[0];
        return (data ?? []).map(mapRow);
    },

    /** Lista depois de gravar; null = gravou, mas recarregar falhou (não é erro de salvar). */
    async listaAtualizada(): Promise<CuidadoTarefa[] | null> {
        return this.list().catch(() => null);
    },

    /**
     * Marca/desmarca com o valor que está na tela (antes relia a lista e invertia: dois toques
     * rápidos podiam terminar no estado errado). Marcar grava o dia, para valer só hoje.
     */
    async definirFeito(tarefa: CuidadoTarefa, feito: boolean): Promise<CuidadoTarefa[] | null> {
        const payload: Record<string, unknown> = { feito };
        if (colunaFeitoEm !== false) payload.feito_em = feito ? hojeSP() : null;

        let { data, error } = await supabase.from("mi_cuidados").update(payload).eq("id", tarefa.id).select("id");
        if (error && "feito_em" in payload && /feito_em/i.test(error.message)) {
            // Migration 032 ainda não rodou: grava só o feito.
            colunaFeitoEm = false;
            ({ data, error } = await supabase.from("mi_cuidados").update({ feito }).eq("id", tarefa.id).select("id"));
        }
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(NAO_SALVOU);

        if (feito) {
            const quem = tarefa.responsavel ? `${tarefa.responsavel} concluiu` : "Concluído";
            await notificacoesService.create({
                titulo: "Cuidado concluído",
                descricao: `${quem}: ${tarefa.titulo}${tarefa.hora ? ` (${tarefa.hora})` : ""}`,
                tipo: "cuidado",
                link: "/melhor-idade/minha-rotina",
            });
        }

        return this.listaAtualizada();
    },

    async add(data: {
        hora: string;
        titulo: string;
        desc?: string;
        tipo: CuidadoTipo;
        periodo: CuidadoPeriodo;
        responsavel?: string;
    }): Promise<CuidadoTarefa[] | null> {
        const scope = await getMiScope();
        if (!scope) throw new Error(SEM_SESSAO);

        const { error } = await supabase.from("mi_cuidados").insert({
            ...scopePayload(scope),
            hora: data.hora,
            titulo: data.titulo,
            descricao: data.desc ?? null,
            tipo: data.tipo,
            periodo: data.periodo,
            responsavel: data.responsavel ?? null,
            feito: false,
        });
        if (error) throw new Error(error.message);

        return this.listaAtualizada();
    },

    groupByPeriodo(list: CuidadoTarefa[]): Record<CuidadoPeriodo, CuidadoTarefa[]> {
        const map: Record<CuidadoPeriodo, CuidadoTarefa[]> = {
            manha: [],
            tarde: [],
            noite: [],
        };
        list.forEach((it) => map[it.periodo].push(it));
        (Object.keys(map) as CuidadoPeriodo[]).forEach((k) =>
            map[k].sort((a, b) => (a.hora < b.hora ? -1 : 1))
        );
        return map;
    },
};
