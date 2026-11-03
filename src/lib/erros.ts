// Mensagens do Supabase/Postgres/navegador chegam em inglês; aqui viram português para o usuário.
// Usado pelo toast() (src/hooks/use-toast.ts), então todo aviso que exibe error.message já sai traduzido.

const POR_TRECHO: [RegExp, string][] = [
    // Autenticação
    [/user already registered|already been registered|email address .* already/i, "Este e-mail já está cadastrado. Use outro e-mail ou recupere o acesso pelo \"Esqueci minha senha\"."],
    [/invalid login credentials/i, "E-mail ou senha incorretos."],
    [/email not confirmed/i, "E-mail ainda não confirmado. Verifique sua caixa de entrada."],
    [/password should be at least (\d+)/i, "A senha precisa ter pelo menos $1 caracteres."],
    [/password is known to be weak|weak password|password should contain/i, "Senha muito fraca. Use letras, números e pelo menos 8 caracteres."],
    [/new password should be different/i, "A nova senha precisa ser diferente da atual."],
    [/unable to validate email address|invalid format|email address .* is invalid/i, "E-mail inválido. Confira o endereço digitado."],
    [/signups? not allowed|signup is disabled/i, "Cadastro desativado no momento. Fale com o suporte."],
    [/for security purposes, you can only request this after (\d+) seconds?/i, "Por segurança, aguarde $1 segundos antes de tentar novamente."],
    [/email rate limit exceeded|too many requests|rate limit/i, "Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente."],
    [/user not found/i, "Usuário não encontrado."],
    [/(jwt|token) (has )?expired|invalid jwt|refresh token not found|auth session missing/i, "Sua sessão expirou. Entre novamente."],
    [/email link is invalid or has expired|otp_expired/i, "O link expirou ou já foi usado. Solicite um novo."],
    // Banco (Postgres/PostgREST)
    [/duplicate key value|already exists|violates unique constraint/i, "Este registro já existe (dado duplicado)."],
    [/violates foreign key constraint/i, "Não foi possível concluir: há informações ligadas a este registro."],
    [/violates not-null constraint|null value in column/i, "Preencha todos os campos obrigatórios."],
    [/violates check constraint|invalid input syntax|invalid input value/i, "Algum campo está com valor inválido. Confira os dados."],
    [/row-level security|permission denied|not authorized|unauthorized/i, "Você não tem permissão para fazer isso."],
    [/value too long/i, "Algum campo passou do tamanho máximo permitido."],
    // Storage
    [/payload too large|exceeded the maximum allowed size|object exceeded/i, "Arquivo grande demais."],
    [/mime type .* is not supported|invalid mime/i, "Tipo de arquivo não permitido."],
    [/bucket not found/i, "Local de armazenamento não encontrado. Fale com o suporte."],
    // Rede
    [/failed to fetch|networkerror|network request failed|load failed|fetch failed/i, "Sem conexão com o servidor. Verifique sua internet e tente novamente."],
    [/timeout|timed out/i, "O servidor demorou para responder. Tente novamente."],
];

export const MSG_ERRO_GENERICO = "Não foi possível concluir. Tente novamente em instantes.";

const PARECE_INGLES = /\b(the|is|not|could|failed|unable|must|cannot|does|already|invalid|error|exceeded|missing|unexpected|denied|found|request)\b/i;
const PARECE_PORTUGUES = /[ãõçáéíóúâêô]|\b(não|para|com|uma|tente|erro|de|do|da)\b/i;

/**
 * Traduz uma mensagem de erro conhecida, mantendo um prefixo de contexto ("foto.jpg: ...").
 * Mensagens em português passam intactas; inglês desconhecido vira uma mensagem genérica.
 */
export function traduzirErro(mensagem: string): string {
    for (const [padrao, traducao] of POR_TRECHO) {
        const m = mensagem.match(padrao);
        if (!m) continue;
        const texto = traducao.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? "");
        // Prefixo até o último ": " antes do trecho reconhecido (exceto "TypeError: " e afins).
        const antes = mensagem.slice(0, m.index);
        const corte = antes.lastIndexOf(": ");
        const prefixo = corte >= 0 ? antes.slice(0, corte + 2) : "";
        return prefixo && !/^\w*Error:\s*$/.test(prefixo) ? `${prefixo}${texto}` : texto;
    }
    if (PARECE_INGLES.test(mensagem) && !PARECE_PORTUGUES.test(mensagem)) {
        console.warn("[erro sem tradução]", mensagem);
        return MSG_ERRO_GENERICO;
    }
    return mensagem;
}

/** Mensagem amigável a partir de qualquer erro (Error, PostgrestError, AuthError, string). */
export function mensagemErro(erro: unknown, padrao = "Tente novamente."): string {
    const texto =
        typeof erro === "string" ? erro : erro && typeof erro === "object" && "message" in erro ? String((erro as { message: unknown }).message ?? "") : "";
    return texto ? traduzirErro(texto) : padrao;
}
