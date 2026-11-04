import { supabase } from "@/lib/supabaseClient";
import type { RotinaItem, RotinaPeriodo } from "../types";
import { applyScope, getMpScope, scopePayload } from "./mpScope";
import { hojeSP, periodoDaHora } from "../lib/datas";

function mapRow(row: Record<string, unknown>): RotinaItem {
    return {
        id: String(row.id),
        hora: String(row.hora ?? ""),
        titulo: String(row.titulo ?? ""),
        descricao: String(row.descricao ?? ""),
        tipo: row.tipo as RotinaItem["tipo"],
        // O horário manda: corrige também itens antigos gravados com o período errado.
        periodo: periodoDaHora(String(row.hora ?? "")) ?? (row.periodo as RotinaPeriodo),
        valorAlvo: String(row.valor_alvo ?? ""),
        unidadeMedida: String(row.unidade_medida ?? ""),
        responsavel: row.responsavel ? String(row.responsavel) : undefined,
        feito: feitoHoje(row),
    };
}

/**
 * "Feito" vale só para o dia (migration 030, coluna feito_em). Sem a coluna no banco
 * (migration ainda não rodou), mantém o comportamento antigo.
 */
function feitoHoje(row: Record<string, unknown>): boolean {
    if (!row.feito) return false;
    if (!("feito_em" in row)) return true;
    return String(row.feito_em ?? "").slice(0, 10) === hojeSP();
}

let colunaFeitoEm: boolean | null = null; // null = ainda não sabemos se a migration 030 rodou

export const rotinaService = {
    async list(): Promise<RotinaItem[]> {
        const scope = await getMpScope();
        if (!scope) return [];

        let query = supabase.from("mp_rotina").select("*").order("hora", { ascending: true });
        query = applyScope(query, scope);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        if (data?.length) colunaFeitoEm = "feito_em" in data[0];
        return (data ?? []).map(mapRow);
    },

    /** Lista depois de gravar; null = gravou, mas recarregar falhou (não é erro de salvar). */
    async listaAtualizada(): Promise<RotinaItem[] | null> {
        return this.list().catch(() => null);
    },

    async add(item: Omit<RotinaItem, "id" | "feito">): Promise<RotinaItem[] | null> {
        const scope = await getMpScope();
        if (!scope) throw new Error("Sessão expirada. Saia e entre de novo na sua conta.");

        const { error } = await supabase.from("mp_rotina").insert({
            ...scopePayload(scope),
            hora: item.hora,
            titulo: item.titulo,
            descricao: item.descricao,
            tipo: item.tipo,
            periodo: periodoDaHora(item.hora) ?? item.periodo,
            valor_alvo: item.valorAlvo,
            unidade_medida: item.unidadeMedida,
            responsavel: item.responsavel ?? null,
            feito: false,
        });
        if (error) throw new Error(error.message);

        return this.listaAtualizada();
    },

    async update(id: string, item: Partial<Omit<RotinaItem, "id">>): Promise<RotinaItem[] | null> {
        const payload: Record<string, unknown> = {};
        if (item.hora !== undefined) payload.hora = item.hora;
        if (item.titulo !== undefined) payload.titulo = item.titulo;
        if (item.descricao !== undefined) payload.descricao = item.descricao;
        if (item.tipo !== undefined) payload.tipo = item.tipo;
        if (item.periodo !== undefined) payload.periodo = item.periodo;
        if (item.valorAlvo !== undefined) payload.valor_alvo = item.valorAlvo;
        if (item.unidadeMedida !== undefined) payload.unidade_medida = item.unidadeMedida;
        if (item.responsavel !== undefined) payload.responsavel = item.responsavel ?? null;
        if (item.feito !== undefined) payload.feito = item.feito;

        const { error } = await supabase.from("mp_rotina").update(payload).eq("id", id);
        if (error) throw new Error(error.message);

        return this.listaAtualizada();
    },

    /**
     * Marca/desmarca com o valor que está na tela (antes relia a lista e invertia: dois toques rápidos
     * no 3G podiam terminar no estado errado). Marcar grava o dia, para valer só hoje.
     */
    async definirFeito(id: string, feito: boolean): Promise<RotinaItem[] | null> {
        const payload: Record<string, unknown> = { feito };
        if (colunaFeitoEm !== false) payload.feito_em = feito ? hojeSP() : null;

        let { error } = await supabase.from("mp_rotina").update(payload).eq("id", id);
        if (error && "feito_em" in payload && /feito_em/i.test(error.message)) {
            // Migration 030 ainda não rodou: grava só o feito.
            colunaFeitoEm = false;
            ({ error } = await supabase.from("mp_rotina").update({ feito }).eq("id", id));
        }
        if (error) throw new Error(error.message);
        return this.listaAtualizada();
    },

    async remove(id: string): Promise<RotinaItem[] | null> {
        const { error } = await supabase.from("mp_rotina").delete().eq("id", id);
        if (error) throw new Error(error.message);
        return this.listaAtualizada();
    },

    groupByPeriodo(list: RotinaItem[]): Record<RotinaPeriodo, RotinaItem[]> {
        return {
            manha: list.filter((i) => i.periodo === "manha"),
            tarde: list.filter((i) => i.periodo === "tarde"),
            noite: list.filter((i) => i.periodo === "noite"),
        };
    },
};
