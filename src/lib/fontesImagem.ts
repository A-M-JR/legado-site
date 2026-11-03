// O html-to-image copia a altura calculada de cada elemento para a imagem. Se a Lora (Google Fonts,
// outro domínio) não for embutida, a imagem sai com a fonte reserva, mais larga: o texto quebra em
// mais linhas dentro da mesma altura e fica por cima do que vem embaixo (ex.: "PR" sobre a data do velório).
// Aqui baixamos o CSS da Lora e trocamos cada url() pelo arquivo em data URL, para passar em fontEmbedCSS.

const LORA_CSS = "https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,700;1,400&display=swap";

let cache: Promise<string> | null = null;

function paraDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result));
        leitor.onerror = () => reject(leitor.error);
        leitor.readAsDataURL(blob);
    });
}

async function montar(): Promise<string> {
    const css = await (await fetch(LORA_CSS)).text();
    // Só os blocos latin/latin-ext (acentos do português); os demais subsets não são usados.
    const blocos = css.split(/(?=\/\*)/).filter((b) => /\/\*\s*latin(-ext)?\s*\*\//.test(b));
    const partes = await Promise.all(
        blocos.map(async (bloco) => {
            const url = bloco.match(/url\((https:[^)]+)\)/)?.[1];
            if (!url) return bloco;
            const dataUrl = await paraDataUrl(await (await fetch(url)).blob());
            return bloco.replace(url, dataUrl);
        })
    );
    return partes.join("\n");
}

/** CSS @font-face da Lora com as fontes embutidas; "" se falhar (o html-to-image tenta sozinho). */
export function cssFontesImagem(): Promise<string> {
    if (!cache) {
        cache = montar().catch((erro) => {
            console.warn("[fontesImagem] não foi possível embutir a Lora", erro);
            cache = null;
            return "";
        });
    }
    return cache;
}
