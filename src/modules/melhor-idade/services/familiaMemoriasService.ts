import { supabase } from "@/lib/supabaseClient";
import { v4 as uuidv4 } from "uuid";
import type { FamiliaMemoria } from "../types";
import { applyScope, getMiScope, NAO_EXCLUIU, SEM_SESSAO, scopePayload } from "./miScope";
import { MI_MEMORIAS_FOLDER, MI_STORAGE_BUCKET } from "../lib/storage";
import { apagarArquivo, enviarMidia } from "../lib/midia";

const BUCKET_PUBLICO = "recordacoes";

function mapRow(row: Record<string, unknown>): FamiliaMemoria {
    return {
        id: String(row.id),
        pessoaId: String(row.pessoa_id),
        mensagem: String(row.mensagem),
        remetente: String(row.remetente),
        anonimo: Boolean(row.anonimo),
        mediaUrl: row.media_url ? String(row.media_url) : undefined,
        mediaTipo: row.media_tipo as FamiliaMemoria["mediaTipo"],
        criadoEm: String(row.criado_em),
    };
}

function uploadMedia(file: File) {
    return enviarMidia(file, MI_MEMORIAS_FOLDER, MI_STORAGE_BUCKET);
}

async function uploadMediaPublica(file: File): Promise<{ url: string; tipo: "foto" | "video" } | null> {
    const ext = file.name.split(".").pop() || "bin";
    const path = `${MI_MEMORIAS_FOLDER}/public/${Date.now()}-${uuidv4()}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET_PUBLICO).upload(path, file);
    if (error) return null;
    const { data } = supabase.storage.from(BUCKET_PUBLICO).getPublicUrl(path);
    if (!data?.publicUrl) return null;
    return {
        url: data.publicUrl,
        tipo: file.type.startsWith("video/") ? "video" : "foto",
    };
}

export const familiaMemoriasService = {
    async list(pessoaId?: string): Promise<FamiliaMemoria[]> {
        const scope = await getMiScope();
        if (!scope) return [];

        let query = supabase
            .from("mi_familia_memorias")
            .select("*")
            .order("criado_em", { ascending: false });
        query = applyScope(query, scope);

        if (pessoaId) query = query.eq("pessoa_id", pessoaId);

        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data ?? []).map(mapRow);
    },

    async add(
        data: Omit<FamiliaMemoria, "id" | "criadoEm">,
        file?: File | null
    ): Promise<FamiliaMemoria[] | null> {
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

        const { error } = await supabase.from("mi_familia_memorias").insert({
            ...scopePayload(scope),
            pessoa_id: data.pessoaId,
            mensagem: data.mensagem,
            remetente: data.remetente,
            anonimo: data.anonimo,
            media_url: mediaUrl ?? null,
            media_tipo: mediaTipo ?? null,
        });
        if (error) {
            await apagarArquivo(enviado, MI_STORAGE_BUCKET); // não deixa arquivo sem recordação
            throw new Error(error.message);
        }

        // null = gravou, mas recarregar falhou (não é erro de salvar).
        return this.list(data.pessoaId).catch(() => null);
    },

    async enviarPublica({
        titularId,
        pessoaId,
        mensagem,
        remetente,
        anonimo,
        file,
    }: {
        titularId: string;
        pessoaId: string;
        mensagem: string;
        remetente: string;
        anonimo: boolean;
        file?: File | null;
    }): Promise<boolean> {
        let mediaUrl: string | null = null;
        let mediaTipo: "foto" | "video" | null = null;

        if (file) {
            const uploaded = await uploadMediaPublica(file);
            if (!uploaded) return false;
            mediaUrl = uploaded.url;
            mediaTipo = uploaded.tipo;
        }

        const { error } = await supabase.rpc("mi_enviar_memoria_publica", {
            p_titular_id: titularId,
            p_pessoa_id: pessoaId,
            p_mensagem: mensagem,
            p_remetente: remetente,
            p_anonimo: anonimo,
            p_media_url: mediaUrl,
            p_media_tipo: mediaTipo,
        });

        if (error) await apagarArquivo(mediaUrl, BUCKET_PUBLICO);
        return !error;
    },

    async remove(id: string, pessoaId?: string): Promise<FamiliaMemoria[] | null> {
        const scope = await getMiScope();
        if (!scope) throw new Error(SEM_SESSAO);

        const { data, error } = await supabase
            .from("mi_familia_memorias")
            .delete()
            .eq("id", id)
            .select("pessoa_id, media_url");
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(NAO_EXCLUIU);

        // Arquivo só sai depois que a recordação foi apagada (foto enviada pelo link fica em outro bucket).
        const url = data[0].media_url ? String(data[0].media_url) : null;
        await apagarArquivo(url, url?.includes(`/${BUCKET_PUBLICO}/`) ? BUCKET_PUBLICO : MI_STORAGE_BUCKET);

        return this.list(data[0].pessoa_id ? String(data[0].pessoa_id) : pessoaId).catch(() => null);
    },
};
