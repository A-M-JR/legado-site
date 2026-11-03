// Notificações push (PWA). Ver supabase/migrations/029_push_notificacoes.sql.
//
// GET  /api/push                         → { publicKey } (chave VAPID pública para o navegador inscrever)
// POST /api/push  x-push-secret: <segredo>  { tabela, registro }  → gatilho do banco (pg_net)
// POST /api/push  Authorization: Bearer <jwt do usuário>  { teste: true } → notificação de teste para si mesmo
//
// Variáveis na Vercel: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…),
// PUSH_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY (só aqui no servidor; nunca no front).
import webpush from "web-push";

type Registro = {
    id?: string;
    titulo?: string;
    descricao?: string;
    link?: string | null;
    tipo?: string;
    titular_id?: string | null;
    auth_id?: string | null;
    parceiro_id?: string | null;
};
type Inscricao = { endpoint: string; p256dh: string; auth: string };
type Mensagem = { titulo: string; corpo: string; url: string; tag?: string };

const TABELAS = ["mi_notificacoes", "mp_notificacoes", "parceiro_notificacoes"] as const;
type Tabela = (typeof TABELAS)[number];

// Para onde vai quem toca na notificação quando ela não tem link.
const INICIO: Record<Tabela, string> = {
    mi_notificacoes: "/melhor-idade",
    mp_notificacoes: "/medicina-preventiva",
    parceiro_notificacoes: "/admin-parceiro",
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
}

function supabaseUrl(): string | undefined {
    return process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
}

/** REST do Supabase com a service role (ignora RLS: precisa ver inscrições de várias pessoas). */
async function rest<T>(caminho: string, init: RequestInit = {}): Promise<T> {
    const url = supabaseUrl();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes");
    // Aceita a service_role antiga (JWT "eyJ…", vai também no Bearer) ou a secret key nova ("sb_secret_…",
    // que só pode ir no cabeçalho apikey). As antigas serão desligadas pelo Supabase em 2027.
    const auth = key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {};
    const res = await fetch(`${url}/rest/v1/${caminho}`, {
        ...init,
        headers: { apikey: key, ...auth, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`REST ${caminho.split("?")[0]}: HTTP ${res.status}`);
    return (res.status === 204 ? [] : await res.json()) as T;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v : null);

/**
 * Quem recebe, no mesmo critério do sininho:
 * - parceiro_notificacoes → admins/operadoras ativos do parceiro;
 * - mi/mp com titular_id → todos ligados ao titular (titular + família);
 * - sem titular_id → só o auth_id da linha.
 */
async function destinatarios(tabela: Tabela, r: Registro): Promise<string[]> {
    const ids = new Set<string>();
    const parceiro = uuid(r.parceiro_id);
    const titular = uuid(r.titular_id);

    if (tabela === "parceiro_notificacoes") {
        if (!parceiro) return [];
        const linhas = await rest<{ auth_id: string; status: string | null }[]>(
            `usuarios_app?parceiro_id=eq.${parceiro}&role=in.(parceiro_admin,parceiro_operador)&select=auth_id,status`
        );
        linhas.filter((l) => l.status !== "inativo").forEach((l) => l.auth_id && ids.add(l.auth_id));
        return [...ids];
    }

    if (uuid(r.auth_id)) ids.add(r.auth_id!);
    if (titular) {
        const [usuarios, titulares] = await Promise.all([
            rest<{ auth_id: string; status: string | null }[]>(`usuarios_app?titular_id=eq.${titular}&select=auth_id,status`),
            rest<{ auth_id: string | null }[]>(`titulares?id=eq.${titular}&select=auth_id`),
        ]);
        usuarios.filter((u) => u.status !== "inativo").forEach((u) => u.auth_id && ids.add(u.auth_id));
        titulares.forEach((t) => t.auth_id && ids.add(t.auth_id));
    }
    return [...ids];
}

async function inscricoesDe(authIds: string[]): Promise<Inscricao[]> {
    if (authIds.length === 0) return [];
    return rest<Inscricao[]>(`push_inscricoes?auth_id=in.(${authIds.join(",")})&select=endpoint,p256dh,auth`);
}

let vapidPronto = false;
function configurarVapid(): void {
    if (vapidPronto) return;
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    if (!pub || !priv) throw new Error("VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY ausentes");
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contato@legadoeconforto.com.br", pub, priv);
    vapidPronto = true;
}

/** Envia para cada aparelho; aparelhos que não existem mais (404/410) saem da tabela. */
async function entregar(inscricoes: Inscricao[], msg: Mensagem): Promise<{ enviados: number; removidos: number; falhas: number }> {
    configurarVapid();
    const payload = JSON.stringify(msg);
    let enviados = 0;
    let falhas = 0;
    const mortos: string[] = [];

    await Promise.all(
        inscricoes.map(async (i) => {
            try {
                await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, {
                    TTL: 60 * 60 * 12,
                    urgency: "high",
                });
                enviados++;
            } catch (erro) {
                const status = (erro as { statusCode?: number }).statusCode;
                if (status === 404 || status === 410) mortos.push(i.endpoint);
                else {
                    falhas++;
                    console.error("[push] falha ao enviar", status, (erro as Error).message);
                }
            }
        })
    );

    for (const endpoint of mortos) {
        await rest(`push_inscricoes?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: "DELETE" }).catch(() => undefined);
    }
    return { enviados, removidos: mortos.length, falhas };
}

function linkSeguro(link: unknown, padrao: string): string {
    // Só caminhos do próprio site: a notificação nunca abre domínio de terceiros.
    return typeof link === "string" && /^\/(?!\/)/.test(link) ? link : padrao;
}

/** Valida o JWT do usuário logado no Supabase Auth e devolve o id. */
async function usuarioDoToken(token: string): Promise<string | null> {
    const url = supabaseUrl();
    const anon = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !anon || !token) return null;
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string };
    return uuid(user.id);
}

export async function GET(): Promise<Response> {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    if (!publicKey) return json({ erro: "Push não configurado no servidor." }, 503);
    return new Response(JSON.stringify({ publicKey }), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, s-maxage=3600" },
    });
}

export async function POST(request: Request): Promise<Response> {
    let corpo: { tabela?: string; registro?: Registro; teste?: boolean };
    try {
        corpo = await request.json();
    } catch {
        return json({ erro: "JSON inválido" }, 400);
    }

    try {
        // Teste: o próprio usuário logado recebe em todos os aparelhos dele.
        if (corpo.teste) {
            const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
            const authId = await usuarioDoToken(token);
            if (!authId) return json({ erro: "Sessão inválida. Entre novamente." }, 401);
            const inscricoes = await inscricoesDe([authId]);
            if (inscricoes.length === 0) return json({ erro: "Nenhum aparelho com notificações ativadas." }, 404);
            const r = await entregar(inscricoes, {
                titulo: "Instituto Legado e Conforto",
                corpo: "Tudo certo! As notificações estão chegando neste aparelho. 💙",
                url: "/",
                tag: "teste",
            });
            return json(r);
        }

        // Gatilho do banco.
        const segredo = process.env.PUSH_WEBHOOK_SECRET;
        if (!segredo || request.headers.get("x-push-secret") !== segredo) return json({ erro: "não autorizado" }, 401);
        const tabela = corpo.tabela as Tabela;
        if (!TABELAS.includes(tabela) || !corpo.registro) return json({ erro: "tabela inválida" }, 400);

        const r = corpo.registro;
        const inscricoes = await inscricoesDe(await destinatarios(tabela, r));
        if (inscricoes.length === 0) return json({ enviados: 0 });
        const resultado = await entregar(inscricoes, {
            titulo: (r.titulo || "Instituto Legado e Conforto").slice(0, 120),
            corpo: (r.descricao || "").slice(0, 240),
            url: linkSeguro(r.link, INICIO[tabela]),
            tag: r.id,
        });
        return json(resultado);
    } catch (erro) {
        console.error("[push]", erro);
        return json({ erro: erro instanceof Error ? erro.message : String(erro) }, 500);
    }
}
