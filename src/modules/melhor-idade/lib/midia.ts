import { v4 as uuidv4 } from "uuid";
import { supabase } from "@/lib/supabaseClient";
import { uploadImagem } from "@/lib/uploadImage";
import { comLimite, FalhaDeRede } from "@/lib/sessao";
import { validateMediaFile } from "@/lib/validation";

// Vídeo de até 15 MB no 3G demora: limite longo, mas sem deixar "Enviando..." para sempre.
const LIMITE_VIDEO_MS = 120_000;

/**
 * Envia foto (reduzida para ~1280px, dá para ver em tela cheia) ou vídeo curto.
 * Lança erro com o motivo (antes devolvia null e a tela só dizia "Erro ao enviar mídia").
 */
export async function enviarMidia(
    file: File,
    folder: string,
    bucket: string
): Promise<{ url: string; tipo: "foto" | "video" }> {
    if (file.type.startsWith("video/")) {
        const erro = validateMediaFile(file);
        if (erro) throw new Error(erro);

        const ext = file.name.split(".").pop() || "mp4";
        const path = `${folder}/${uuidv4()}.${ext}`;
        let resultado;
        try {
            resultado = await comLimite(
                supabase.storage.from(bucket).upload(path, file, {
                    cacheControl: "3600",
                    contentType: file.type,
                }),
                LIMITE_VIDEO_MS
            );
        } catch (e) {
            if (e instanceof FalhaDeRede) {
                throw new Error("O envio do vídeo demorou demais. Confira a internet ou escolha um vídeo menor.");
            }
            throw e instanceof Error ? e : new Error("Não foi possível enviar o vídeo.");
        }
        if (resultado.error) throw new Error(resultado.error.message);
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        if (!data?.publicUrl) throw new Error("Não foi possível enviar o vídeo.");
        return { url: data.publicUrl, tipo: "video" };
    }

    let motivo = "";
    const url = await uploadImagem({
        file,
        folder,
        bucket,
        maxWidthOrHeight: 1280,
        maxSizeMB: 1,
        onErro: (m) => (motivo = m),
    });
    if (!url) throw new Error(motivo || "Não foi possível enviar a foto.");
    return { url, tipo: "foto" };
}

/** Caminho no bucket a partir da URL pública (".../object/public/<bucket>/<caminho>"). */
export function caminhoNoBucket(url: string | null | undefined, bucket: string): string | null {
    if (!url) return null;
    const marca = `/object/public/${bucket}/`;
    const i = url.indexOf(marca);
    if (i < 0) return null;
    const caminho = url.slice(i + marca.length).split("?")[0];
    try {
        return caminho ? decodeURIComponent(caminho) : null;
    } catch {
        return caminho || null;
    }
}

/** Apaga o arquivo de uma URL pública. Falha é ignorada (só sobra um arquivo sem uso). */
export async function apagarArquivo(url: string | null | undefined, bucket: string): Promise<void> {
    const caminho = caminhoNoBucket(url, bucket);
    if (!caminho) return;
    try {
        const { error } = await supabase.storage.from(bucket).remove([caminho]);
        if (error) console.warn("Remover arquivo:", error.message);
    } catch (e) {
        console.warn("Remover arquivo:", e);
    }
}
