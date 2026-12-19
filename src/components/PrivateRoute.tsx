// src/components/PrivateRoute.tsx
import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { comLimite, ehErroDeRede, FalhaDeRede, usuarioAtual } from "../lib/sessao";

interface UserProfile {
    role: "admin_master" | "parceiro_admin" | "parceiro_operador" | "titular" | "familiar";
    parceiro_id: string | null;
    titular_id: string | null;
    status: "ativo" | "inativo" | "inadimplente" | "vitalicio";
}

async function resolverIdentidadeLogin(
    profile: UserProfile,
    user: { email?: string; user_metadata?: Record<string, unknown> }
) {
    let usuarioNome =
        (user.user_metadata?.full_name as string | undefined) ||
        user.email ||
        "Usuário";

    if (profile.titular_id) {
        const { data: titular } = await supabase
            .from("titulares")
            .select("nome")
            .eq("id", profile.titular_id)
            .maybeSingle();

        if (titular?.nome) usuarioNome = titular.nome;
    } else if (ehEquipeParceiro(profile.role) && profile.parceiro_id) {
        const { data: parceiro } = await supabase
            .from("parceiros")
            .select("nome")
            .eq("id", profile.parceiro_id)
            .maybeSingle();

        if (parceiro?.nome) usuarioNome = parceiro.nome;
    } else if (profile.role === "admin_master") {
        usuarioNome =
            (user.user_metadata?.full_name as string | undefined) ||
            user.email ||
            "Administrador";
    }

    return {
        usuario_nome: usuarioNome,
        usuario_email: user.email ?? null,
        usuario_role: profile.role,
    };
}

function ehEquipeParceiro(role?: string | null): boolean {
    return role === "parceiro_admin" || role === "parceiro_operador";
}

/** Trecho do nome do módulo (tabela modulos) exigido pela rota; null = rota sem módulo. */
function moduloDaRota(path: string): "legado" | "idoso" | "preventiva" | null {
    if (path === "/medicina-preventiva" || path.startsWith("/medicina-preventiva/")) return "preventiva";
    if (path === "/melhor-idade" || path.startsWith("/melhor-idade/")) return "idoso";
    if (path.startsWith("/legado-app/") && !path.startsWith("/legado-app/selecao-modulos")) return "legado";
    return null;
}

// Nomes dos módulos liberados, por conta, por pouco tempo: evita 2 consultas a cada troca de tela.
const CACHE_MODULOS_MS = 60_000;
let cacheModulos: { chave: string; nomes: string[]; em: number } | null = null;

/** Erro de rede lança FalhaDeRede (vira "Sem conexão"); qualquer outro erro = não liberado. */
async function nomesModulosLiberados(profile: UserProfile): Promise<string[]> {
    const equipe = ehEquipeParceiro(profile.role);
    const dono = equipe ? profile.parceiro_id : profile.titular_id;
    if (!dono || !(equipe || profile.role === "titular" || profile.role === "familiar")) return [];

    const chave = `${profile.role}:${dono}`;
    if (cacheModulos && cacheModulos.chave === chave && Date.now() - cacheModulos.em < CACHE_MODULOS_MS) {
        return cacheModulos.nomes;
    }

    const { data: vinculos, error } = await comLimite(
        equipe
            ? supabase.from("parceiro_modulos").select("modulo_id").eq("parceiro_id", dono).eq("habilitado", true)
            : supabase.from("titular_modulos").select("modulo_id").eq("titular_id", dono).eq("habilitado", true)
    );
    if (error) {
        if (ehErroDeRede(error)) throw new FalhaDeRede(error.message);
        return [];
    }
    const ids = (vinculos ?? []).map((r: { modulo_id: string }) => r.modulo_id);

    let nomes: string[] = [];
    if (ids.length > 0) {
        const { data: modulos, error: erroModulos } = await comLimite(
            supabase.from("modulos").select("nome").in("id", ids).eq("ativo", true)
        );
        if (erroModulos) {
            if (ehErroDeRede(erroModulos)) throw new FalhaDeRede(erroModulos.message);
            return [];
        }
        nomes = (modulos ?? []).map((m: { nome: string | null }) => (m.nome ?? "").toLowerCase());
    }

    cacheModulos = { chave, nomes, em: Date.now() };
    return nomes;
}

/** O módulo da rota está habilitado para esta conta? */
async function moduloLiberado(profile: UserProfile, chave: string): Promise<boolean> {
    const nomes = await nomesModulosLiberados(profile);
    return nomes.some((n) => n.includes(chave));
}

let isLoggingIn = false;

interface PrivateRouteProps {
    allowedRoles?: string[];
}

export default function PrivateRoute({ allowedRoles }: PrivateRouteProps) {
    const [loading, setLoadingEstado] = useState(true);
    const [isAuth, setIsAuthEstado] = useState(false);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [systemInMaintenance, setSystemInMaintenance] = useState(false);
    const [semConexao, setSemConexao] = useState(false);
    const [tentativa, setTentativa] = useState(0);
    const location = useLocation();
    const navigateOriginal = useNavigate();

    useEffect(() => {
        // Uma checagem antiga (rota anterior) que termina depois da nova não pode redirecionar nem mexer no estado.
        let cancelado = false;
        const navigate: typeof navigateOriginal = ((...args: Parameters<typeof navigateOriginal>) => {
            if (!cancelado) return navigateOriginal(...args);
        }) as typeof navigateOriginal;
        const setLoading = (v: boolean) => !cancelado && setLoadingEstado(v);
        const setIsAuth = (v: boolean) => !cancelado && setIsAuthEstado(v);

        async function checkAuth() {
            try {
                const user = await usuarioAtual(supabase.auth);

                if (!user) {
                    setIsAuth(false);
                    setLoading(false);
                    return;
                }

                setIsAuth(true);

                // buscar perfil do usuário
                const { data: profile, error } = await comLimite(
                    supabase
                        .from("usuarios_app")
                        .select("role, parceiro_id, titular_id, status")
                        .eq("auth_id", user.id)
                        .maybeSingle()
                );

                if (error && ehErroDeRede(error)) throw new FalhaDeRede(error.message);
                if (cancelado) return;

                if (error || !profile) {
                    console.error("Erro ao buscar perfil:", error);
                    setIsAuth(false);
                    setLoading(false);
                    return;
                }

                setSemConexao(false);
                setUserProfile(profile);

                // Se allowedRoles foi passado, checar permissão imediatamente
                if (allowedRoles && Array.isArray(allowedRoles) && !allowedRoles.includes(profile.role)) {
                    setLoading(false);
                    return navigate("/bloqueado", { replace: true, state: { status: "bloqueado" } });
                }

                // buscar configuração do sistema (manutenção)
                // Sem resposta, segue sem manutenção (não trava a entrada por causa disso).
                const { data: configData } = await comLimite(
                    supabase.from("config_sistema").select("manutencao_ativa").limit(1).maybeSingle()
                ).catch(() => ({ data: null }));
                if (cancelado) return;

                if (configData?.manutencao_ativa) {
                    setSystemInMaintenance(true);
                }

                // log de acesso (uma vez por sessão) — em segundo plano: não segura a tela.
                const logKey = `log_${user.id}`;
                let logRegistrado: string | null = null;
                try {
                    logRegistrado = sessionStorage.getItem(logKey);
                } catch {
                    logRegistrado = null;
                }

                if (!logRegistrado && !isLoggingIn) {
                    isLoggingIn = true;
                    (async () => {
                        try {
                            const identidade = await resolverIdentidadeLogin(profile, user);
                            const { error: erroLog } = await supabase.from("login_logs").insert({
                                auth_id: user.id,
                                parceiro_id: profile.parceiro_id,
                                user_agent: navigator.userAgent,
                                sucesso: true,
                                ...identidade,
                            });
                            if (!erroLog) sessionStorage.setItem(logKey, "true");
                        } catch (erroLog) {
                            console.warn("[login_logs]", erroLog);
                        } finally {
                            isLoggingIn = false;
                        }
                    })();
                }

                // verificar status da conta
                if (profile.status !== "ativo" && profile.status !== "vitalicio") {
                    setLoading(false);
                    return;
                }

                const path = location.pathname;

                // DEBUG (remove se quiser)
                // console.log("allowedRoles:", allowedRoles);
                // console.log("profile.role:", profile.role);
                // console.log("path:", path);

                // -------------------------------------
                // 🔐 BLOQUEIOS DE SEGURANÇA (corrigidos)
                // - primeiro tratamos o caso do painel do parceiro (/admin-parceiro ou /parceiro)
                // - NÃO deixar a checagem genérica de "/admin" bloquear o "/admin-parceiro"
                // -------------------------------------

                // Painel parceiro: equipe da clínica, ou admin master (escolhe o parceiro lá dentro).
                if (
                    (path.startsWith("/parceiro") || path.startsWith("/admin-parceiro")) &&
                    !ehEquipeParceiro(profile.role) &&
                    profile.role !== "admin_master"
                ) {
                    return navigate("/bloqueado", { replace: true, state: { status: "bloqueado" } });
                }

                // Se o caminho for admin "master" (rota /admin ou /admin/...), apenas admin_master
                // IMPORTANTE: impedir que /admin-parceiro entre aqui, por isso checamos NOT startsWith /admin-parceiro
                if (path.startsWith("/admin") && !path.startsWith("/admin-parceiro") && profile.role !== "admin_master") {
                    return navigate("/bloqueado", { replace: true, state: { status: "bloqueado" } });
                }

                // Titular/familiar não podem acessar rotas administrativas
                if (
                    (profile.role === "titular" || profile.role === "familiar") &&
                    (path.startsWith("/admin") || path.startsWith("/parceiro") || path.startsWith("/admin-parceiro"))
                ) {
                    return navigate("/bloqueado", { replace: true, state: { status: "bloqueado" } });
                }

                // -------------------------------------
                // 🎯 REDIRECIONAMENTO INTELIGENTE
                // -------------------------------------

                // preview de módulos (admin master e parceiro podem visualizar o app)
                const isAdminModuloPreview =
                    path.startsWith("/legado-app") ||
                    path.startsWith("/melhor-idade") ||
                    path.startsWith("/medicina-preventiva");
                if (
                    profile.role === "admin_master" &&
                    !path.startsWith("/admin") &&
                    !isAdminModuloPreview
                ) {
                    return navigate("/admin", { replace: true });
                }

                // parceiro -> /admin-parceiro (padronizado)
                if (
                    ehEquipeParceiro(profile.role) &&
                    !path.startsWith("/admin-parceiro") &&
                    !path.startsWith("/parceiro") &&
                    !isAdminModuloPreview
                ) {
                    return navigate("/admin-parceiro", { replace: true });
                }

                // titular/familiar -> lógica de seleção de módulos
                if (
                    (profile.role === "titular" || profile.role === "familiar") &&
                    (path === "/" || path === "/legado-app")
                ) {
                    const { data: modulosData, error: modulosErro } = await comLimite(
                        supabase
                            .from("titular_modulos")
                            .select("modulos(nome)")
                            .eq("titular_id", profile.titular_id)
                            .eq("habilitado", true)
                    );
                    if (modulosErro && ehErroDeRede(modulosErro)) throw new FalhaDeRede(modulosErro.message);
                    if (cancelado) return;

                    const modulos: string[] = (modulosData ?? [])
                        .map((item: any) => item?.modulos?.nome)
                        .filter(Boolean);
                    const qtdModulos = modulos.length;

                    if (qtdModulos === 0) {
                        return navigate("/bloqueado", { replace: true, state: { status: "inativo" } });
                    } else if (qtdModulos === 1) {
                        const nomeModulo = modulos[0];
                        if (nomeModulo === "Legado") return navigate("/legado-app/menu", { replace: true });
                        if (nomeModulo === "Cuidado ao Idoso") return navigate("/melhor-idade", { replace: true });
                        if (nomeModulo === "Medicina Preventiva") return navigate("/medicina-preventiva", { replace: true });
                        if (nomeModulo === "Cuidados Paliativos") return navigate("/bloqueado", { replace: true, state: { status: "em_breve" } });
                    } else {
                        return navigate("/legado-app/selecao-modulos", { replace: true });
                    }
                }

                // -------------------------------------
                // 🧩 MÓDULO PRECISA ESTAR LIBERADO
                // Antes, digitar o endereço (ex.: /medicina-preventiva) abria o módulo mesmo sem
                // ele estar habilitado. Titular/familiar: titular_modulos; equipe da clínica
                // (pré-visualização): parceiro_modulos. Admin master vê tudo.
                // -------------------------------------
                const chaveModulo = moduloDaRota(path);
                if (chaveModulo && profile.role !== "admin_master") {
                    const liberado = await moduloLiberado(profile, chaveModulo);
                    if (cancelado) return;
                    if (!liberado) {
                        return navigate("/bloqueado", { replace: true, state: { status: "bloqueado" } });
                    }
                }

                setLoading(false);
            } catch (err) {
                if (cancelado) return;
                console.error("Erro na autenticação:", err);
                if (err instanceof FalhaDeRede || ehErroDeRede(err as Error)) {
                    // Logado, mas sem conexão: mostra "Tentar de novo" em vez de mandar ao login.
                    setSemConexao(true);
                } else {
                    setIsAuth(false);
                }
                setLoading(false);
            }
        }

        checkAuth();

        const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
            if (event === "SIGNED_OUT") {
                setIsAuth(false);
                setUserProfile(null);
                sessionStorage.clear();
                cacheModulos = null;
                isLoggingIn = false;
                navigate("/legado-app/login", { replace: true });
            }
        });

        return () => {
            cancelado = true;
            authListener?.subscription.unsubscribe();
        };
    }, [navigateOriginal, location.pathname, allowedRoles, tentativa]);

    // loading UI
    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-gradient-to-br from-legado-primary/5 via-white to-legado-primary/10">
                <div className="text-center">
                    <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-legado-primary/30 border-t-legado-primary mb-4"></div>
                    <p className="text-gray-600 font-medium">Carregando seu ambiente...</p>
                </div>
            </div>
        );
    }

    // logado, mas sem resposta do servidor (só antes de a tela abrir a primeira vez)
    if (semConexao && !userProfile) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center bg-[#f6f1e8]">
                <p className="text-xl font-bold text-[#2f6b5c]">Sem conexão no momento</p>
                <p className="max-w-sm text-[#4a5d54]">Não conseguimos falar com o servidor. Confira a internet e tente de novo.</p>
                <button
                    type="button"
                    onClick={() => {
                        setSemConexao(false);
                        setLoadingEstado(true);
                        setTentativa((t) => t + 1);
                    }}
                    className="rounded-xl bg-[#2f6b5c] px-5 py-3 font-bold text-white active:scale-[0.98]"
                >
                    Tentar de novo
                </button>
            </div>
        );
    }

    // não autenticado
    if (!isAuth) {
        return <Navigate to="/legado-app/login" replace />;
    }

    // manutenção
    if (systemInMaintenance && userProfile?.role !== "admin_master") {
        return <Navigate to="/bloqueado" replace state={{ status: "manutencao" }} />;
    }

    // status da conta
    if (userProfile && userProfile.status !== "ativo" && userProfile.status !== "vitalicio") {
        return <Navigate to="/bloqueado" replace state={{ status: userProfile.status }} />;
    }

    return <Outlet context={{ userProfile }} />;
}