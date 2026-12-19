// src/admin-parceiro/ParceiroLayout.tsx
import { useEffect, useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import {
    Sidebar,
    SidebarContent,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
    SidebarTrigger,
    SidebarFooter,
} from "@/components/ui/sidebar";
import {
    Users,
    LogOut,
    ChevronRight,
    Puzzle,
    CalendarClock,
    Activity,
    ListChecks,
    FlaskConical,
    Building2,
    UserCog,
    BellRing,
    Pill,
    Megaphone,
    Scissors,
    ArrowLeft,
    ShieldCheck,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import logoPadrao from "@/assets/logo-ilc.png";
import { ParceiroNotificacoesBell } from "./components/ParceiroNotificacoesBell";
import {
    definirParceiroDoMaster,
    ehAdminMaster,
    limparParceiroScope,
    parceiroDoMaster,
} from "./services/parceiroScope";
import { esquecerAparelho } from "@/lib/push";

type MenuItem = {
    title: string;
    icon: typeof Users;
    path: string;
    external?: boolean;
    somenteAdmin?: boolean;
    /** Só aparece se o parceiro tiver o módulo Medicina Preventiva habilitado. */
    moduloPreventiva?: boolean;
};

const menuItems: MenuItem[] = [
    { title: "Meus Clientes", icon: Users, path: "/admin-parceiro/dashboard" },
    {
        title: "Agenda",
        icon: CalendarClock,
        path: "/admin-parceiro/agenda",
        moduloPreventiva: true,
    },
    {
        title: "Cirurgias",
        icon: Scissors,
        path: "/admin-parceiro/cirurgias",
        moduloPreventiva: true,
    },
    {
        title: "Lembretes",
        icon: BellRing,
        path: "/admin-parceiro/lembretes",
        moduloPreventiva: true,
    },
    {
        title: "Sintomas recebidos",
        icon: Activity,
        path: "/admin-parceiro/sintomas",
        moduloPreventiva: true,
    },
    {
        title: "Exames",
        icon: FlaskConical,
        path: "/admin-parceiro/exames",
        moduloPreventiva: true,
    },
    {
        title: "Receitas",
        icon: Pill,
        path: "/admin-parceiro/receitas",
        moduloPreventiva: true,
    },
    {
        title: "Campanhas",
        icon: Megaphone,
        path: "/admin-parceiro/campanhas",
        moduloPreventiva: true,
    },
    {
        title: "Cadastro de sintomas",
        icon: ListChecks,
        path: "/admin-parceiro/sintomas/catalogo",
        moduloPreventiva: true,
    },
    {
        title: "Unidades e WhatsApp",
        icon: Building2,
        path: "/admin-parceiro/unidades",
        somenteAdmin: true,
        moduloPreventiva: true,
    },
    { title: "Equipe", icon: UserCog, path: "/admin-parceiro/equipe", somenteAdmin: true },
    {
        title: "Visualizar Módulos",
        icon: Puzzle,
        path: "/legado-app/selecao-modulos",
        external: true,
    },
];

interface ParceiroProfile {
    nome: string | null;
    email: string | null;
    logo_url: string | null;
    parceiro_id: string | null;
    role: string | null;
}

type ParceiroOpcao = { id: string; nome: string };

export default function ParceiroLayout() {
    const navigate = useNavigate();
    const location = useLocation();

    const [parceiroProfile, setParceiroProfile] = useState<ParceiroProfile | null>(null);
    const [moduloPreventivaAtivo, setModuloPreventivaAtivo] = useState(false);
    const [loading, setLoading] = useState(true);
    // Admin master: escolhe qual parceiro ver/editar (contexto gravado no servidor).
    const [isMaster, setIsMaster] = useState(false);
    const [parceirosOpcoes, setParceirosOpcoes] = useState<ParceiroOpcao[]>([]);
    const [trocandoParceiro, setTrocandoParceiro] = useState(false);
    const [versaoContexto, setVersaoContexto] = useState(0);

    useEffect(() => {
        async function loadParceiroData() {
            try {
                setLoading(true);

                const { data: authRes, error: authErr } = await supabase.auth.getUser();
                if (authErr) {
                    console.error("supabase.auth.getUser error:", authErr);
                }
                const user = authRes?.user;
                if (!user) {
                    setParceiroProfile({
                        nome: "Acesso Administrativo",
                        email: null,
                        logo_url: null,
                        parceiro_id: null,
                        role: null,
                    });
                    setLoading(false);
                    return;
                }

                // 1) buscar vínculo em usuarios_app — selecionar apenas colunas existentes
                const { data: perfilApp, error: perfilErr } = await supabase
                    .from("usuarios_app")
                    .select("parceiro_id, role, titular_id, auth_id")
                    .eq("auth_id", user.id)
                    .maybeSingle();

                if (perfilErr) {
                    console.error("Erro query usuarios_app:", perfilErr);
                    // Mostra fallback administrativo para evitar bloquear a UI
                    setParceiroProfile({
                        nome: "Acesso Administrativo",
                        email: user.email || null,
                        logo_url: null,
                        parceiro_id: null,
                        role: null,
                    });
                    setLoading(false);
                    return;
                }

                // Admin master: o parceiro vem do contexto escolhido no seletor, e ele
                // age como admin desse parceiro (a RLS garante o mesmo escopo).
                const master = ehAdminMaster(perfilApp?.role);
                setIsMaster(master);
                let parceiroAtivo: string | null = perfilApp?.parceiro_id ?? null;
                let roleAtiva: string | null = perfilApp?.role ?? null;
                if (master) {
                    const { data: lista } = await supabase
                        .from("parceiros")
                        .select("id, nome")
                        .order("nome");
                    setParceirosOpcoes((lista as ParceiroOpcao[] | null) ?? []);
                    parceiroAtivo = await parceiroDoMaster();
                    roleAtiva = "parceiro_admin";
                }
                setModuloPreventivaAtivo(false);

                // Módulos contratados (gate das telas de Medicina Preventiva)
                if (parceiroAtivo) {
                    const { data: modulosDoParceiro } = await supabase
                        .from("parceiro_modulos")
                        .select("habilitado, modulos(nome, slug)")
                        .eq("parceiro_id", parceiroAtivo)
                        .eq("habilitado", true);

                    setModuloPreventivaAtivo(
                        (modulosDoParceiro || []).some((m: any) => {
                            const nome = String(m.modulos?.nome ?? "").toLowerCase();
                            const slug = String(m.modulos?.slug ?? "").toLowerCase();
                            return nome.includes("preventiva") || slug.includes("preventiva");
                        })
                    );
                }

                // Se tem parceiro_id, buscar dados do parceiro (nome + logo_url)
                if (parceiroAtivo) {
                    // Selecionar somente colunas que existem na tabela 'parceiros'
                    const { data: dadosParceiro, error: dadosErr } = await supabase
                        .from("parceiros")
                        .select("nome, logo_url")
                        .eq("id", parceiroAtivo)
                        .maybeSingle();

                    if (dadosErr) {
                        console.error("Erro query parceiros:", dadosErr);
                        setParceiroProfile({
                            nome: "Parceiro",
                            email: user.email || null,
                            logo_url: null,
                            parceiro_id: parceiroAtivo,
                            role: roleAtiva,
                        });
                    } else {
                        setParceiroProfile({
                            nome: dadosParceiro?.nome || "Parceiro",
                            // email não está na tabela parceiros; usar email do auth como fallback
                            email: user.email || null,
                            logo_url: dadosParceiro?.logo_url || null,
                            parceiro_id: parceiroAtivo,
                            role: roleAtiva,
                        });
                    }
                } else {
                    // usuário sem vínculo de parceiro (admin)
                    setParceiroProfile({
                        nome: "Acesso Administrativo",
                        email: user.email || null,
                        logo_url: null,
                        parceiro_id: null,
                        role: roleAtiva,
                    });
                }
            } catch (err) {
                console.error("Erro ao carregar dados do ParceiroLayout:", err);
                setParceiroProfile({
                    nome: "Acesso Administrativo",
                    email: null,
                    logo_url: null,
                    parceiro_id: null,
                    role: null,
                });
            } finally {
                setLoading(false);
            }
        }

        loadParceiroData();
    }, [versaoContexto]);

    const trocarParceiro = async (parceiroId: string | null) => {
        setTrocandoParceiro(true);
        try {
            await definirParceiroDoMaster(parceiroId);
            setVersaoContexto((v) => v + 1);
        } catch (err) {
            console.error("Erro ao trocar parceiro:", err);
        } finally {
            setTrocandoParceiro(false);
        }
    };

    const voltarAoAdmin = async () => {
        // Encerra o "ver como parceiro" para não afetar o uso do app como paciente.
        try {
            await definirParceiroDoMaster(null);
        } catch (err) {
            console.error("Erro ao limpar contexto do parceiro:", err);
        }
        navigate("/admin/dashboard");
    };

    const handleLogout = async () => {
        if (isMaster) await definirParceiroDoMaster(null).catch(() => undefined);
        limparParceiroScope();
        // Este aparelho para de receber avisos de quem saiu.
        await esquecerAparelho();
        await supabase.auth.signOut();
        navigate("/legado-app/login");
    };

    const isOperador = parceiroProfile?.role === "parceiro_operador";
    const menuVisivel = menuItems.filter(
        (item) =>
            (!item.somenteAdmin || !isOperador) &&
            (!item.moduloPreventiva || moduloPreventivaAtivo)
    );
    const currentMenuTitle =
        menuVisivel.find((i) => i.path === location.pathname)?.title || "Painel Parceiro";

    // Sem o módulo contratado, as telas de Medicina Preventiva também ficam
    // fechadas para quem tentar entrar pela URL.
    useEffect(() => {
        if (loading || moduloPreventivaAtivo) return;

        const rotaBloqueada = menuItems.some(
            (item) => item.moduloPreventiva && location.pathname.startsWith(item.path)
        );

        if (rotaBloqueada) navigate("/admin-parceiro/dashboard", { replace: true });
    }, [loading, moduloPreventivaAtivo, location.pathname, navigate]);
    const logoParaExibir = parceiroProfile?.logo_url || logoPadrao;
    const nomeExibicao = parceiroProfile?.nome || "Carregando...";
    const iniciais =
        parceiroProfile?.nome
            ?.split(" ")
            .map((p) => p[0])
            .join("")
            .toUpperCase() || "PA";

    return (
        <SidebarProvider style={{ "--sidebar-width": "17.5rem" } as React.CSSProperties}>
            <div className="flex min-h-screen w-full bg-[#e3f1eb]">
                <Sidebar className="border-r border-[#d1e5dc] shadow-xl bg-white/90 backdrop-blur">
                    <SidebarContent className="bg-white">
                        <div className="px-6 pt-6 pb-4 flex items-center gap-3 border-b border-[#e0f0ea]">
                            <img
                                src={logoParaExibir}
                                alt={nomeExibicao}
                                className="h-11 w-11 shrink-0 object-contain"
                            />
                            <div>
                                <h2 className="text-xs font-extrabold text-[#255f4f] leading-tight uppercase tracking-[0.18em]">
                                    {nomeExibicao}
                                </h2>
                                <p className="text-[10px] font-semibold text-[#5ba58c] uppercase tracking-[0.25em] mt-1">
                                    {isMaster ? "Admin Master" : isOperador ? "Operador" : "Painel Parceiro"}
                                </p>
                            </div>
                        </div>

                        <SidebarGroup>
                            <SidebarGroupLabel className="px-5 mt-5 text-[11px] font-semibold text-[#6b8c7d] uppercase tracking-widest mb-3">
                                Menu Principal
                            </SidebarGroupLabel>
                            <SidebarGroupContent className="px-3 pb-5">
                                <SidebarMenu>
                                    {menuVisivel.map((item) => {
                                        const isActive = !item.external && location.pathname === item.path;
                                        return (
                                            <SidebarMenuItem key={item.path} className="mb-0.5">
                                                <SidebarMenuButton
                                                    onClick={() => navigate(item.path)}
                                                    className={cn(
                                                        "flex h-auto min-h-[44px] w-full items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 group border border-transparent",
                                                        isActive
                                                            ? "bg-[#e3f1eb] text-[#255f4f] border-[#c2e1d4] shadow-sm"
                                                            : "text-[#4f665a] hover:bg-[#f4fbf8] hover:text-[#255f4f]"
                                                    )}
                                                    tooltip={item.title}
                                                >
                                                    <item.icon
                                                        className={cn(
                                                            "h-5 w-5 shrink-0 transition-colors",
                                                            isActive ? "text-[#5ba58c]" : "text-[#9db4aa] group-hover:text-[#5ba58c]"
                                                        )}
                                                    />
                                                    <span className="flex-1 min-w-0 font-medium text-sm leading-snug">
                                                        {item.title}
                                                    </span>
                                                    {isActive && (
                                                        <ChevronRight className="h-4 w-4 shrink-0 text-[#5ba58c]" />
                                                    )}
                                                </SidebarMenuButton>
                                            </SidebarMenuItem>
                                        );
                                    })}
                                </SidebarMenu>
                            </SidebarGroupContent>
                        </SidebarGroup>
                    </SidebarContent>

                    <SidebarFooter className="p-4 border-t border-[#e0f0ea] bg-[#f5fbf8]">
                        <div className="flex items-center gap-3 px-2 py-3 mb-2 rounded-xl bg-white border border-[#e0f0ea] shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
                            <Avatar className="h-9 w-9 border-2 border-white shadow-sm">
                                <AvatarImage src={logoParaExibir} />
                                <AvatarFallback className="bg-[#d7efe5] text-[#255f4f] font-bold text-xs">{iniciais}</AvatarFallback>
                            </Avatar>
                            <div className="flex-1 overflow-hidden">
                                <p className="text-sm font-semibold text-[#255f4f] truncate">{parceiroProfile?.nome || "Parceiro"}</p>
                                <p className="text-xs text-[#6b8c7d] truncate">{parceiroProfile?.email || ""}</p>
                            </div>
                        </div>
                        {isMaster && (
                            <button
                                onClick={voltarAoAdmin}
                                className="flex items-center gap-2 px-3 py-2 mb-1 text-sm font-semibold text-[#255f4f] hover:bg-[#e3f1eb] rounded-md transition-all w-full group"
                            >
                                <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
                                Voltar ao Admin
                            </button>
                        )}
                        <button
                            onClick={handleLogout}
                            className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-[#885555] hover:text-[#b91c1c] hover:bg-[#fee2e2] rounded-md transition-all w-full group"
                        >
                            <LogOut className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
                            Sair do Sistema
                        </button>
                    </SidebarFooter>
                </Sidebar>

                <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
                    <header className="h-16 bg-white/80 backdrop-blur-md border-b border-[#d1e5dc] px-4 sm:px-8 flex items-center justify-between sticky top-0 z-10">
                        <div className="flex items-center gap-4">
                            <SidebarTrigger className="text-[#6b8c7d] hover:text-[#255f4f] transition-colors" />
                            <div className="h-4 w-[1px] bg-[#d1e5dc] mx-2 hidden sm:block" />
                            <h1 className="text-sm font-semibold text-[#255f4f] hidden sm:block">{currentMenuTitle}</h1>
                        </div>

                        <div className="flex items-center gap-3">
                            {isMaster && (
                                <select
                                    aria-label="Parceiro visualizado"
                                    value={parceiroProfile?.parceiro_id ?? ""}
                                    disabled={trocandoParceiro || loading}
                                    onChange={(e) => trocarParceiro(e.target.value || null)}
                                    className="h-9 max-w-[14rem] rounded-md border border-[#c2e1d4] bg-white px-2 text-sm text-[#255f4f] focus:outline-none focus:ring-2 focus:ring-[#5ba58c]"
                                >
                                    <option value="">Escolha o parceiro…</option>
                                    {parceirosOpcoes.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.nome}
                                        </option>
                                    ))}
                                </select>
                            )}
                            <ParceiroNotificacoesBell
                                key={parceiroProfile?.parceiro_id ?? "sem-parceiro"}
                                parceiroId={parceiroProfile?.parceiro_id ?? null}
                            />
                            <span className="hidden md:inline text-[10px] font-bold text-[#166534] bg-[#bbf7d0] px-3 py-1 rounded-full uppercase tracking-widest">
                                {isMaster ? "Master" : isOperador ? "Operador" : "Painel Parceiro"}
                            </span>
                        </div>
                    </header>

                    <div className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8 custom-scrollbar">
                        <div className="max-w-7xl mx-auto animate-in fade-in duration-500">
                            {isMaster && !loading && parceiroProfile?.parceiro_id && (
                                <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                                    <ShieldCheck className="h-4 w-4 shrink-0" />
                                    <span>
                                        Você está no painel de <strong>{parceiroProfile.nome}</strong> como admin master.
                                        Alterações feitas aqui valem para este parceiro.
                                    </span>
                                </div>
                            )}
                            {isMaster && !loading && !parceiroProfile?.parceiro_id ? (
                                <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#d1e5dc] bg-white p-6 text-center shadow-sm">
                                    <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-[#5ba58c]" />
                                    <h2 className="text-lg font-semibold text-[#255f4f]">Escolha um parceiro</h2>
                                    <p className="mt-1 mb-4 text-sm text-[#6b8c7d]">
                                        Selecione a clínica ou parceiro cujo painel você quer abrir.
                                    </p>
                                    <select
                                        aria-label="Escolher parceiro"
                                        value=""
                                        disabled={trocandoParceiro}
                                        onChange={(e) => e.target.value && trocarParceiro(e.target.value)}
                                        className="h-10 w-full rounded-md border border-[#c2e1d4] bg-white px-3 text-sm text-[#255f4f] focus:outline-none focus:ring-2 focus:ring-[#5ba58c]"
                                    >
                                        <option value="">Escolha o parceiro…</option>
                                        {parceirosOpcoes.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.nome}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            ) : (
                                <Outlet
                                    key={isMaster ? parceiroProfile?.parceiro_id ?? "sem-parceiro" : "parceiro"}
                                    context={{ userProfile: parceiroProfile }}
                                />
                            )}
                        </div>
                    </div>
                </main>
            </div>
        </SidebarProvider>
    );
}