import { supabase } from "@/lib/supabaseClient";
import type { RegistroSaude } from "../types";
import { hojeSP } from "@/modules/medicina-preventiva/lib/datas";
import { applyScope, getMiScope, SEM_SESSAO, scopePayload } from "./miScope";

/** Dia (Brasília) de um registro. Antes usava o dia UTC: registro das 21h caía no dia seguinte. */
export function diaDoRegistro(timeLabel: string): string {
    const d = new Date(timeLabel);
    if (Number.isNaN(d.getTime())) return timeLabel.slice(0, 10);
    return hojeSP(d);
}

function mapRow(row: Record<string, unknown>): RegistroSaude {
    return {
        id: String(row.id),
        tipo: String(row.tipo),
        value: String(row.value),
        unit: String(row.unit ?? ""),
        timeLabel: String(row.time_label),
        note: String(row.note ?? ""),
    };
}

export const saudeService = {
    async list(): Promise<RegistroSaude[]> {
        const scope = await getMiScope();
        if (!scope) return [];

        let query = supabase
            .from("mi_registros_saude")
            .select("*")
            .order("time_label", { ascending: false });
        query = applyScope(query, scope);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapRow);
    },

    async add(
        data: Omit<RegistroSaude, "id" | "timeLabel"> & { timeLabel?: string }
    ): Promise<RegistroSaude[] | null> {
        const scope = await getMiScope();
        if (!scope) throw new Error(SEM_SESSAO);

        const { error } = await supabase.from("mi_registros_saude").insert({
            ...scopePayload(scope),
            tipo: data.tipo,
            value: data.value,
            unit: data.unit,
            time_label: data.timeLabel || new Date().toISOString(),
            note: data.note,
        });
        if (error) throw new Error(error.message);

        // null = gravou, mas recarregar falhou (não é erro de salvar).
        return this.list().catch(() => null);
    },

    ultimoPorTipo(list: RegistroSaude[], tipo: string): RegistroSaude | undefined {
        return list.find((r) => r.tipo === tipo);
    },

    groupByDate(list: RegistroSaude[]): Record<string, RegistroSaude[]> {
        const grouped = list.reduce<Record<string, RegistroSaude[]>>((acc, item) => {
            const date = diaDoRegistro(item.timeLabel);
            acc[date] = acc[date] || [];
            acc[date].push(item);
            return acc;
        }, {});
        const keys = Object.keys(grouped).sort((a, b) => (a < b ? 1 : -1));
        return Object.fromEntries(keys.map((k) => [k, grouped[k]]));
    },
};
