import { supabase } from "@/lib/supabaseClient";
import { mensagemErro } from "@/lib/erros";

// O cadastro cria primeiro a conta de login (auth) e só depois grava o titular. Se a gravação falha
// (CPF duplicado, foto, internet), a conta fica "pela metade" e a próxima tentativa recebe
// "User already registered". Sem service role no navegador não dá para apagar essa conta, então
// retomamos: entramos com a mesma senha e, se ainda não há titular para ela, o cadastro continua.

export const MSG_EMAIL_EM_USO =
    "Este e-mail já está cadastrado. Se a pessoa já tem acesso, use outro e-mail. Se uma tentativa anterior ficou pela metade, repita com a mesma senha usada da primeira vez.";

function jaRegistrado(mensagem: string): boolean {
    return /already registered|already been registered/i.test(mensagem);
}

/**
 * Cria (ou retoma) a conta de login e devolve o auth_id. Atenção: como o signUp, deixa a sessão
 * do navegador no usuário novo; quem chama restaura a sessão do admin/parceiro se precisar.
 */
export async function criarOuRetomarContaAuth(email: string, senha: string, nome?: string): Promise<string> {
    const { data, error } = await supabase.auth.signUp({
        email,
        password: senha,
        options: nome ? { data: { full_name: nome } } : undefined,
    });

    // Com confirmação de e-mail ligada, o Supabase não dá erro para e-mail existente:
    // devolve um usuário sem identities.
    const existente = (error && jaRegistrado(error.message)) || (!error && data.user?.identities?.length === 0);
    if (error && !existente) throw new Error(mensagemErro(error));
    if (!existente) {
        if (!data.user) throw new Error("Não foi possível criar o acesso. Tente novamente.");
        return data.user.id;
    }

    const { data: login, error: loginError } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (loginError || !login.user) throw new Error(MSG_EMAIL_EM_USO);

    const { data: titular } = await supabase.from("titulares").select("id").eq("auth_id", login.user.id).maybeSingle();
    const { data: perfil } = await supabase.from("usuarios_app").select("id").eq("auth_id", login.user.id).maybeSingle();
    if (titular || perfil) {
        throw new Error("Este e-mail já tem cadastro completo. Entre pela tela de login ou use \"Esqueci minha senha\".");
    }
    return login.user.id;
}
