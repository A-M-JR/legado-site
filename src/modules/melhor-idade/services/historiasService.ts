import { supabase } from "@/lib/supabaseClient";
import type { HistoriaEntrada } from "../types";
import { applyScope, getMiScope, NAO_EXCLUIU, NAO_SALVOU, SEM_SESSAO, scopePayload } from "./miScope";
import { MI_HISTORIAS_FOLDER, MI_STORAGE_BUCKET } from "../lib/storage";
import { apagarArquivo, enviarMidia } from "../lib/midia";

function mapRow(row: Record<string, unknown>): HistoriaEntrada {
    return {
        id: String(row.id),
        titulo: String(row.titulo),
        conteudo: String(row.conteudo ?? ""),
        privado: Boolean(row.privado),
        mediaUrl: row.media_url ? String(row.media_url) : undefined,
        mediaTipo: row.media_tipo as HistoriaEntrada["mediaTipo"],
        criadoEm: String(row.criado_em),
    };
}

function uploadMedia(file: File) {
    return enviarMidia(file, MI_HISTORIAS_FOLDER, MI_STORAGE_BUCKET);
}

export const historiasService = {
    async list(): Promise<HistoriaEntrada[]> {
        const scope = await getMiScope();
        if (!scope) return [];

        let query = supabase.from("mi_historias").select("*").order("criado_em", { ascending: false });
        query = applyScope(query, scope);
        // História privada só para quem escreveu (o banco também barra, migration 032).
        query = query.or(`privado.eq.false,auth_id.eq.${scope.authId}`);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapRow);
    },

    /** Lista depois de gravar; null = gravou, mas recarregar falhou (não é erro de salvar). */
    async listaAtualizada(): Promise<HistoriaEntrada[] | null> {
        return this.list().catch(() => null);
    },

    async add(
        data: Omit<HistoriaEntrada, "id" | "criadoEm">,
        file?: File | null
    ): Promise<HistoriaEntrada[] | null> {
        const scope = await getMiScope();
        if (!scope) throw new Error(SEM_SESSAO);

        let mediaUrl = data.mediaUrl;
        let mediaTipo = data.mediaTipo;
        let enviado: string | null = null;

        if (file) {
            const uploaded = await uploadMedia(file);
            mediaUrl = enviado = uploaded.url;
            mediaTipo = uploaded.tipo;
        }

        const { error } = await supabase.from("mi_historias").insert({
            ...scopePayload(scope),
            titulo: data.titulo,
            conteudo: data.conteudo,
            privado: data.privado,
            media_url: mediaUrl ?? null,
            media_tipo: mediaTipo ?? null,
        });
        if (error) {
            await apagarArquivo(enviado, MI_STORAGE_BUCKET); // não deixa arquivo sem história
            throw new Error(error.message);
        }

        return this.listaAtualizada();
    },

    async update(
        id: string,
        data: Partial<Omit<HistoriaEntrada, "id" | "criadoEm">>,
        file?: File | null
    ): Promise<HistoriaEntrada[] | null> {
        const payload: Record<string, unknown> = {};
        if (data.titulo !== undefined) payload.titulo = data.titulo;
        if (data.conteudo !== undefined) payload.conteudo = data.conteudo;
        if (data.privado !== undefined) payload.privado = data.privado;

        const mudaMidia = !!file || data.mediaUrl !== undefined;
        let midiaAntiga: string | null = null;
        if (mudaMidia) {
            const { data: atual } = await supabase.from("mi_historias").select("media_url").eq("id", id).maybeSingle();
            midiaAntiga = atual?.media_url ? String(atual.media_url) : null;
        }

        let enviado: string | null = null;
        if (file) {
            const uploaded = await uploadMedia(file);
            payload.media_url = enviado = uploaded.url;
            payload.media_tipo = uploaded.tipo;
        } else if (data.mediaUrl !== undefined) {
            payload.media_url = data.mediaUrl || null;
            payload.media_tipo = data.mediaUrl ? data.mediaTipo ?? null : null;
        }

        const { data: linhas, error } = await supabase.from("mi_historias").update(payload).eq("id", id).select("id");
        if (error || !linhas?.length) {
            await apagarArquivo(enviado, MI_STORAGE_BUCKET);
            throw new Error(error?.message || NAO_SALVOU);
        }

        // Só depois de gravar: a mídia antiga trocada ou removida sai do armazenamento.
        if (mudaMidia && midiaAntiga && midiaAntiga !== payload.media_url) {
            await apagarArquivo(midiaAntiga, MI_STORAGE_BUCKET);
        }

        return this.listaAtualizada();
    },

    async remove(id: string): Promise<HistoriaEntrada[] | null> {
        const { data, error } = await supabase
            .from("mi_historias")
            .delete()
            .eq("id", id)
            .select("id, media_url");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(NAO_EXCLUIU);

        // Arquivo só sai depois que a história foi apagada.
        await apagarArquivo(data[0].media_url ? String(data[0].media_url) : null, MI_STORAGE_BUCKET);
        return this.listaAtualizada();
    },
};
