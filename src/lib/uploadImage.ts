import { supabase } from './supabaseClient'
import { v4 as uuidv4 } from 'uuid'
import imageCompression from 'browser-image-compression'
import { validateImageType } from './validation'

type UploadImagemParams = {
    file: File
    folder: string
    filename?: string
    metadata?: Record<string, any>
    bucket?: string
    /** Lado maior em px. 512 serve para avatar; documento (receita) precisa de ~1600 para ler. */
    maxWidthOrHeight?: number
    maxSizeMB?: number
    /** Chamado com o motivo quando o upload não acontece (a função continua devolvendo null). */
    onErro?: (mensagem: string) => void
    /** Bucket privado: devolve o caminho no bucket (para gerar URL assinada na hora de exibir). */
    devolverCaminho?: boolean
}

// Limite do arquivo JÁ comprimido. Antes o limite de 2 MB valia para a foto original e
// recusava praticamente toda foto de câmera de celular (3–5 MB).
const MAX_ENVIADO_BYTES = 2 * 1024 * 1024
const LIMITE_MS = 90_000

function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('O envio demorou demais. Confira a internet.')), ms)
        promessa.then(
            (v) => {
                clearTimeout(timer)
                resolve(v)
            },
            (e) => {
                clearTimeout(timer)
                reject(e)
            }
        )
    })
}

export async function uploadImagem({
    file,
    folder,
    filename,
    metadata = {},
    bucket = 'imagens',
    maxWidthOrHeight = 512,
    maxSizeMB = 1,
    onErro,
    devolverCaminho = false,
}: UploadImagemParams): Promise<string | null> {
    const falhar = (mensagem: string) => {
        console.error('Upload de imagem:', mensagem)
        onErro?.(mensagem)
        return null
    }

    const erroTipo = validateImageType(file)
    if (erroTipo) return falhar(erroTipo)

    try {
        // Comprime e redimensiona antes de checar o tamanho.
        const compressedFile = await comLimite(
            imageCompression(file, {
                maxWidthOrHeight,
                maxSizeMB,
                useWebWorker: true,
                initialQuality: 0.7,
                // HEIC/HEIF viram JPEG (abre em qualquer navegador). PNG fica PNG: logo com fundo transparente.
                ...(/heic|heif/i.test(file.type) ? { fileType: 'image/jpeg' } : {}),
            }),
            LIMITE_MS
        )
        if (compressedFile.size > MAX_ENVIADO_BYTES) return falhar('Imagem muito grande mesmo depois de reduzir. Máximo 2MB.')

        const fileNameFinal = filename ?? `foto-${uuidv4()}.jpg`
        const filePath = `${folder}/${fileNameFinal}`

        const { error } = await comLimite(
            supabase.storage.from(bucket).upload(filePath, compressedFile, {
                cacheControl: '3600',
                upsert: true,
                contentType: compressedFile.type,
                metadata,
            }),
            LIMITE_MS
        )

        if (error) return falhar(error.message)
        if (devolverCaminho) return filePath

        const { data } = supabase.storage.from(bucket).getPublicUrl(filePath)
        return data.publicUrl
    } catch (err) {
        return falhar(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.')
    }
}
