/**
 * Abre uma aba com um endereço que ainda vai ser calculado (ex.: link assinado, link do WhatsApp
 * montado com dados do servidor).
 *
 * O Safari do iPhone só deixa abrir aba no próprio toque: `await algo; window.open(url)` é
 * bloqueado sem aviso (o toque "não faz nada"). Aqui a aba abre na hora, vazia, e recebe o
 * endereço quando ele fica pronto. Devolve true se abriu de fato.
 */
export async function abrirQuandoPronto(obterUrl: () => Promise<string | null>): Promise<boolean> {
    const aba = window.open("", "_blank");
    try {
        const url = await obterUrl();
        if (!url) {
            aba?.close();
            return false;
        }
        if (aba) {
            aba.opener = null;
            aba.location.href = url;
        } else {
            // Bloqueador de pop-up: abre na mesma janela.
            window.location.href = url;
        }
        return true;
    } catch (erro) {
        aba?.close();
        throw erro;
    }
}

/**
 * Copia texto. navigator.clipboard não existe no iOS antigo nem em navegadores de dentro de apps
 * (Instagram, Facebook): aí usa o jeito antigo (textarea + execCommand). Devolve true se copiou.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        // cai no plano B
    }
    try {
        const area = document.createElement("textarea");
        area.value = texto;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, texto.length); // iOS
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        return ok;
    } catch {
        return false;
    }
}

/** Link digitado sem protocolo ("www.site.com.br") abria como rota interna do app (404). */
export function linkExterno(link: string): string {
    const limpo = link.trim();
    return /^https?:\/\//i.test(limpo) ? limpo : `https://${limpo}`;
}
