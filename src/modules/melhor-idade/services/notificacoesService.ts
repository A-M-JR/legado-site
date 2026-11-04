import { supabase } from "@/lib/supabaseClient";
import type { Notificacao, NotificacaoTipo } from "../types";
import { fmtHora, hojeSP } from "@/modules/medicina-preventiva/lib/datas";
import { applyScope, getMiScope, NAO_SALVOU, scopePayload } from "./miScope";

/** "Hoje — 14:30", "Ontem — 09:10" ou "03/11 — 18:00", no horário de Brasília. */
export function rotuloNotificacao(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const dia = hojeSP(d);
    const hora = fmtHora(iso);
    if (dia === hojeSP()) return `Hoje — ${hora}`;
    if (dia === hojeSP(new Date(Date.now() - 86_400_000))) return `Ontem — ${hora}`;
    const [, m, dd] = dia.split("-");
    return `${dd}/${m} — ${hora}`;
}

function horaLabelAgora(): string {
    const agora = new Date();
    const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    return `Hoje — ${hora}`;
}

function mapRow(row: Record<string, unknown>): Notificacao {
    return {
        id: String(row.id),
        titulo: String(row.titulo),
        descricao: String(row.descricao ?? ""),
        horaLabel: String(row.hora_label ?? ""),
        criadoEm: row.created_at ? String(row.created_at) : undefined,
        tipo: row.tipo as Notificacao["tipo"],
        lida: Boolean(row.lida),
        link: row.link ? String(row.link) : undefined,
    };
}

export const notificacoesService = {
    async list(): Promise<Notificacao[]> {
        const scope = await getMiScope();
        if (!scope) return [];

        let query = supabase
            .from("mi_notificacoes")
            .select("*")
            .order("created_at", { ascending: false });
        query = applyScope(query, scope);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapRow);
    },

    async create(input: {
        titulo: string;
        descricao?: string;
        tipo: NotificacaoTipo;
        link?: string;
        horaLabel?: string;
    }): Promise<void> {
        const scope = await getMiScope();
        if (!scope) return;

        const { error } = await supabase.from("mi_notificacoes").insert({
            ...scopePayload(scope),
            titulo: input.titulo,
            descricao: input.descricao ?? "",
            hora_label: input.horaLabel ?? horaLabelAgora(),
            tipo: input.tipo,
            link: input.link ?? null,
            lida: false,
        });

        if (error) console.warn("mi_notificacoes create:", error.message);
    },

    async countNaoLidas(): Promise<number> {
        const all = await this.list();
        return all.filter((n) => !n.lida).length;
    },

    async marcarLida(id: string): Promise<Notificacao[]> {
        const { data, error } = await supabase
            .from("mi_notificacoes")
            .update({ lida: true })
            .eq("id", id)
            .select("id");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(NAO_SALVOU);
        return this.list();
    },

    async marcarTodasLidas(): Promise<Notificacao[]> {
        const scope = await getMiScope();
        if (!scope) return [];

        let query = supabase.from("mi_notificacoes").select("id");
        query = applyScope(query, scope);
        const { data, error: erroLista } = await query;
        if (erroLista) throw new Error(erroLista.message);

        if (data?.length) {
            const ids = data.map((r) => r.id);
            const { error } = await supabase.from("mi_notificacoes").update({ lida: true }).in("id", ids);
            if (error) throw new Error(error.message);
        }

        return this.list();
    },
};
