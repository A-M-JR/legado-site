export function buildMpMensagemPublicUrl(titularId: string, pessoaId: string): string {
    const base =
        import.meta.env.VITE_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
        (typeof window !== "undefined" ? window.location.origin : "https://legadoeconforto.com.br");
    return `${base}/medicina-preventiva/mensagem/${titularId}/${pessoaId}`;
}

// Texto definido pelo cliente; pessoaNome fica na assinatura para manter a chamada igual.
export function buildConviteWhatsAppUrl(link: string, _pessoaNome?: string): string {
    const texto =
        "💚 Algumas palavras merecem ser guardadas.\n\n" +
        "Criei um espaço para receber mensagens de quem faz parte da minha vida — seja uma palavra de carinho, apoio, força, uma lembrança ou simplesmente algo que você queira registrar.\n\n" +
        "Deixe sua mensagem para mim:\n" +
        "👇\n" +
        link;
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`;
}
