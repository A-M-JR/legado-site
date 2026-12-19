import { supabase } from "@/lib/supabaseClient";
import { usuarioAtual } from "@/lib/sessao";
import type { ContatoCanal, ContatoClinica, Unidade } from "../types";

export type MpScope = {
    titularId: string | null;
    authId: string;
    parceiroId: string | null;
};

let scopeCache: MpScope | null = null;

export function limparMpScope() {
    scopeCache = null;
}

/**
 * Quem é o paciente desta conta. Fica em cache enquanto for a mesma conta.
 * Erro de consulta lança (e não entra no cache): antes, uma falha de rede gravava "sem paciente"
 * pelo resto da sessão e tudo passava a salvar sem titular (a clínica não via nada).
 */
export async function getMpScope(): Promise<MpScope | null> {
    // Cache de outra conta (alguém entrou no mesmo aparelho sem "Sair") não vale.
    const {
        data: { session },
    } = await supabase.auth.getSession();
    if (scopeCache && session?.user?.id === scopeCache.authId) return scopeCache;
    scopeCache = null;

    const user = await usuarioAtual(supabase.auth);
    if (!user) return null;

    const { data: ua, error: erroUa } = await supabase
        .from("usuarios_app")
        .select("titular_id, parceiro_id")
        .eq("auth_id", user.id)
        .maybeSingle();
    if (erroUa) throw new Error(erroUa.message);

    let titularId = ua?.titular_id ?? null;
    let parceiroId = ua?.parceiro_id ?? null;

    if (!titularId) {
        const { data: titular, error: erroTitular } = await supabase
            .from("titulares")
            .select("id")
            .eq("auth_id", user.id)
            .maybeSingle();
        if (erroTitular) throw new Error(erroTitular.message);
        titularId = titular?.id ?? null;
    }

    // O vínculo com a clínica fica em usuarios_app — titulares não tem parceiro_id.
    // Conta de familiar pode não ter o parceiro no próprio registro; nesse caso
    // buscamos pelo registro do titular.
    if (!parceiroId && titularId) {
        const { data: vinculo, error: erroVinculo } = await supabase
            .from("usuarios_app")
            .select("parceiro_id")
            .eq("titular_id", titularId)
            .not("parceiro_id", "is", null)
            .limit(1)
            .maybeSingle();
        if (erroVinculo) throw new Error(erroVinculo.message);
        parceiroId = vinculo?.parceiro_id ?? null;
    }

    scopeCache = { titularId, authId: user.id, parceiroId };
    return scopeCache;
}

export function scopePayload(scope: MpScope) {
    return {
        titular_id: scope.titularId,
        auth_id: scope.authId,
    };
}

type ScopedQuery = {
    eq: (column: string, value: string) => ScopedQuery;
};

// T sem restrição de propósito: "T extends ScopedQuery" fazia o TS comparar a fundo o builder do
// Supabase em cada chamada (TS2589). .eq() devolve o mesmo builder, então o tipo é preservado.
export function applyScope<T>(query: T, scope: MpScope): T {
    const q = query as unknown as ScopedQuery;
    if (scope.titularId) return q.eq("titular_id", scope.titularId) as unknown as T;
    return q.eq("auth_id", scope.authId) as unknown as T;
}

function mapUnidade(row: Record<string, unknown>): Unidade {
    return {
        id: String(row.id),
        parceiroId: String(row.parceiro_id ?? ""),
        nome: String(row.nome ?? ""),
        whatsappNumero: String(row.whatsapp_numero ?? ""),
        telefone: String(row.telefone ?? ""),
        endereco: String(row.endereco ?? ""),
        ativo: row.ativo !== false,
        ordem: Number(row.ordem ?? 0),
    };
}

/**
 * Unidade de referência do paciente: vínculo explícito -> unidade padrão do
 * parceiro -> primeira unidade ativa.
 */
export async function getUnidadeDoPaciente(): Promise<Unidade | null> {
    const scope = await getMpScope();
    if (!scope) return null;

    if (scope.titularId) {
        const { data: vinculo } = await supabase
            .from("mp_paciente_unidade")
            .select("unidade_id")
            .eq("titular_id", scope.titularId)
            .maybeSingle();

        if (vinculo?.unidade_id) {
            const { data } = await supabase
                .from("mp_unidades")
                .select("*")
                .eq("id", vinculo.unidade_id)
                .maybeSingle();
            if (data) return mapUnidade(data);
        }
    }

    if (!scope.parceiroId) return null;

    const { data: config } = await supabase
        .from("mp_parceiro_config")
        .select("unidade_padrao_id")
        .eq("parceiro_id", scope.parceiroId)
        .maybeSingle();

    if (config?.unidade_padrao_id) {
        const { data } = await supabase
            .from("mp_unidades")
            .select("*")
            .eq("id", config.unidade_padrao_id)
            .maybeSingle();
        if (data) return mapUnidade(data);
    }

    const { data: primeira } = await supabase
        .from("mp_unidades")
        .select("*")
        .eq("parceiro_id", scope.parceiroId)
        .eq("ativo", true)
        .order("ordem")
        .limit(1)
        .maybeSingle();

    return primeira ? mapUnidade(primeira) : null;
}

export async function getMensagemPadrao(): Promise<string> {
    const scope = await getMpScope();
    if (!scope?.parceiroId) return "";

    const { data } = await supabase
        .from("mp_parceiro_config")
        .select("whatsapp_mensagem_padrao")
        .eq("parceiro_id", scope.parceiroId)
        .maybeSingle();

    return String(data?.whatsapp_mensagem_padrao ?? "");
}

export type PacienteCard = {
    titularId: string | null;
    nome: string;
    fotoUrl?: string;
};

/** Dados do próprio paciente para exibir como pessoa na tela de família. */
export async function getPacienteCard(): Promise<PacienteCard> {
    const scope = await getMpScope();
    if (!scope) return { titularId: null, nome: "" };

    if (scope.titularId) {
        const { data } = await supabase
            .from("titulares")
            .select("nome, imagem_url")
            .eq("id", scope.titularId)
            .maybeSingle();

        if (data) {
            return {
                titularId: scope.titularId,
                nome: String(data.nome ?? ""),
                fotoUrl: data.imagem_url ? String(data.imagem_url) : undefined,
            };
        }
    }

    return { titularId: scope.titularId, nome: await getNomePaciente() };
}

export async function getNomePaciente(): Promise<string> {
    const scope = await getMpScope();
    if (!scope) return "";

    if (scope.titularId) {
        const { data } = await supabase
            .from("titulares")
            .select("nome")
            .eq("id", scope.titularId)
            .maybeSingle();
        if (data?.nome) return String(data.nome);
    }

    const {
        data: { user },
    } = await supabase.auth.getUser();
    return (user?.user_metadata?.full_name as string) || user?.email || "";
}

/** Tipo do parceiro que vendeu o plano ("clinica", "funeraria"…); null se não houver parceiro. */
export async function tipoDoParceiro(): Promise<string | null> {
    const scope = await getMpScope();
    if (!scope?.parceiroId) return null;
    const { data } = await supabase
        .from("parceiros")
        .select("tipo")
        .eq("id", scope.parceiroId)
        .maybeSingle();
    return (data?.tipo as string | null) ?? null;
}

export type MarcaClinica = { nome: string; logoUrl: string | null };

/** Nome e logo da clínica do paciente, para o cabeçalho do módulo; null se não houver clínica. */
export async function getMarcaClinica(): Promise<MarcaClinica | null> {
    const scope = await getMpScope();
    if (!scope?.parceiroId) return null;
    const { data } = await supabase
        .from("parceiros")
        .select("nome, logo_url")
        .eq("id", scope.parceiroId)
        .maybeSingle();
    if (!data) return null;
    return {
        nome: String(data.nome ?? ""),
        logoUrl: data.logo_url ? String(data.logo_url) : null,
    };
}

export const ALARME_MENSAGEM_PADRAO =
    "Esse sintoma precisa de avaliação rápida. Procure o pronto-atendimento mais próximo ou ligue 192 (SAMU). A equipe da clínica já foi avisada.";

/** Só dígitos; número sem DDI ganha o 55. */
export function numeroWhatsapp(numero: string): string {
    const digitos = numero.replace(/\D/g, "");
    if (!digitos) return "";
    return digitos.length <= 11 ? `55${digitos}` : digitos;
}

export function linkTelefone(numero: string): string {
    const digitos = numero.replace(/\D/g, "");
    return digitos ? `tel:${digitos}` : "";
}

/**
 * Como o paciente fala com a clínica: canal escolhido pela clínica (WhatsApp, telefone ou ambos),
 * números da unidade do paciente, site e a orientação de sinal de alarme.
 */
export async function getContatoClinica(): Promise<ContatoClinica | null> {
    const scope = await getMpScope();
    if (!scope?.parceiroId) return null;

    const [unidade, { data: cfg }, { data: parceiro }] = await Promise.all([
        getUnidadeDoPaciente(),
        // "*": banco sem a migration 040 ainda responde (sem as colunas novas).
        supabase.from("mp_parceiro_config").select("*").eq("parceiro_id", scope.parceiroId).maybeSingle(),
        supabase.from("parceiros").select("nome").eq("id", scope.parceiroId).maybeSingle(),
    ]);

    const canal = (cfg?.contato_canal as ContatoCanal | undefined) ?? "whatsapp";
    return {
        canal: canal === "telefone" || canal === "ambos" ? canal : "whatsapp",
        telefone: unidade?.telefone ?? "",
        whatsapp: unidade?.whatsappNumero ?? "",
        siteUrl: String(cfg?.site_url ?? ""),
        alarmeMensagem: String(cfg?.alarme_mensagem ?? "") || ALARME_MENSAGEM_PADRAO,
        nomeClinica: String(parceiro?.nome ?? ""),
        nomeUnidade: unidade?.nome ?? "",
    };
}
