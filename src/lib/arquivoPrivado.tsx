import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { supabase } from "./supabaseClient";
import { assinarArquivo, MP_BUCKET } from "./uploadArquivo";

/**
 * Arquivos sensíveis (foto de receita, contrato) ficam em bucket privado e o banco guarda só o
 * caminho. Na hora de exibir, geramos uma URL assinada. Valores antigos (URL pública http) e
 * prévias locais (blob:) continuam funcionando como estão.
 */
export const RECEITAS_BUCKET = MP_BUCKET;
export const CONTRATOS_BUCKET = "parceiros-contratos-privado";

export function ehUrlDireta(valor?: string | null): boolean {
    return Boolean(valor && /^(https?:|blob:|data:)/i.test(valor));
}

/** Signed URL vale 1h; guardamos por 50 min para não reassinar a cada render. */
const cache = new Map<string, { url: string; expiraEm: number }>();

export async function urlParaExibir(
    valor: string | null | undefined,
    bucket: string = RECEITAS_BUCKET
): Promise<string | null> {
    if (!valor) return null;
    if (ehUrlDireta(valor)) return valor;

    const chave = `${bucket}/${valor}`;
    const agora = Date.now();
    const guardada = cache.get(chave);
    if (guardada && guardada.expiraEm > agora) return guardada.url;

    const url = await assinarArquivo(valor, 3600, undefined, bucket);
    if (url) cache.set(chave, { url, expiraEm: agora + 50 * 60 * 1000 });
    return url;
}

/** URL pronta para <img>/<a>; undefined enquanto assina ou se falhar. */
export function useArquivoUrl(
    valor: string | null | undefined,
    bucket: string = RECEITAS_BUCKET
): string | undefined {
    const direta = ehUrlDireta(valor) ? valor! : undefined;
    const [assinada, setAssinada] = useState<{ valor: string; url: string } | null>(null);

    useEffect(() => {
        if (!valor || ehUrlDireta(valor)) return;
        let vivo = true;
        urlParaExibir(valor, bucket)
            .then((url) => vivo && url && setAssinada({ valor, url }))
            .catch(() => {});
        return () => {
            vivo = false;
        };
    }, [valor, bucket]);

    if (direta) return direta;
    return assinada && assinada.valor === valor ? assinada.url : undefined;
}

type ImgArquivoProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
    valor: string | null | undefined;
    bucket?: string;
};

/** <img> que aceita caminho de bucket privado ou URL. */
export function ImgArquivo({ valor, bucket = RECEITAS_BUCKET, alt = "", ...props }: ImgArquivoProps) {
    const src = useArquivoUrl(valor, bucket);
    if (!src) return <span aria-hidden className={props.className} style={{ display: "block", background: "#eef2f0" }} />;
    return <img src={src} alt={alt} {...props} />;
}

/** Sobe o contrato do parceiro no bucket privado (só admin) e devolve o caminho para gravar em contrato_url. */
export async function enviarContrato(file: File, parceiroId: string): Promise<string> {
    const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
    const path = `${parceiroId}/contrato-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from(CONTRATOS_BUCKET).upload(path, file, {
        contentType: file.type || "application/pdf",
        upsert: false,
    });
    if (error) throw new Error(`Falha no upload do contrato: ${error.message}`);
    return path;
}

/** Abre um arquivo privado em nova aba. A aba abre antes de assinar (iPhone bloqueia pop-up depois de await). */
export async function abrirArquivo(valor: string, bucket: string): Promise<boolean> {
    if (ehUrlDireta(valor)) {
        window.open(valor, "_blank", "noopener");
        return true;
    }
    const aba = window.open("", "_blank");
    const url = await urlParaExibir(valor, bucket);
    if (!url) {
        aba?.close();
        return false;
    }
    if (aba) aba.location.href = url;
    else window.location.href = url;
    return true;
}
