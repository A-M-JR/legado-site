import { useEffect, useState } from "react";
import { Outlet, useNavigate, NavLink, useOutletContext } from "react-router-dom";
import { HeartPulse, ArrowLeft, Menu, LogOut } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
    SheetTrigger,
} from "@/components/ui/sheet";
import { MpBottomNav, itensDoMenu } from "./MpBottomNav";
import { MpNotificacoesBell } from "./MpNotificacoesBell";
import { MpConsentimentoGate } from "./MpConsentimentoGate";
import { getMarcaClinica, limparMpScope, type MarcaClinica } from "../services/mpScope";
import { consentimentoService } from "../services/consentimentoService";
import { cirurgiaService } from "../services/cirurgiaService";
import { MP_TERMO_VERSAO } from "../lib/termo";
import { esquecerAparelho } from "@/lib/push";

export default function MpLayout() {
    const navigate = useNavigate();
    const parentContext = useOutletContext<{
        userProfile?: { titular_id: string | null; role: string };
    }>();
    const [multiModulo, setMultiModulo] = useState(true);
    const [saindo, setSaindo] = useState(false);
    // null = verificando; "erro" = não deu para confirmar o aceite (rede/sessão).
    const [consentimentoOk, setConsentimentoOk] = useState<boolean | "erro" | null>(null);
    const [tentativaConsentimento, setTentativaConsentimento] = useState(0);
    const [temCirurgia, setTemCirurgia] = useState(false);
    const [marca, setMarca] = useState<MarcaClinica | null>(null);
    const itensMenu = itensDoMenu(temCirurgia);

    useEffect(() => {
        limparMpScope();
    }, []);

    // LGPD: sem confirmação do aceite o módulo NÃO abre. Antes, qualquer falha na checagem
    // (ex.: sem internet) liberava o acesso sem o termo aceito.
    useEffect(() => {
        let cancelado = false;
        setConsentimentoOk(null);
        consentimentoService
            .jaAceitou(MP_TERMO_VERSAO)
            .then((ok) => !cancelado && setConsentimentoOk(ok))
            .catch(() => !cancelado && setConsentimentoOk("erro"));
        return () => {
            cancelado = true;
        };
    }, [tentativaConsentimento]);

    useEffect(() => {
        if (consentimentoOk !== true) return;
        cirurgiaService
            .atual()
            .then((c) => setTemCirurgia(!!c))
            .catch(() => undefined);
        getMarcaClinica()
            .then(setMarca)
            .catch(() => undefined);
    }, [consentimentoOk]);

    useEffect(() => {
        async function checkModulos() {
            const titularId = parentContext?.userProfile?.titular_id;
            if (!titularId) {
                setMultiModulo(false);
                return;
            }
            const { count } = await supabase
                .from("titular_modulos")
                .select("*", { count: "exact", head: true })
                .eq("titular_id", titularId)
                .eq("habilitado", true);
            setMultiModulo((count ?? 0) > 1);
        }
        checkModulos();
    }, [parentContext?.userProfile?.titular_id]);

    async function sairConta() {
        setSaindo(true);
        limparMpScope();
        // Este aparelho para de receber avisos de quem saiu.
        await esquecerAparelho();
        await supabase.auth.signOut();
        navigate("/legado-app/login", { replace: true });
    }

    if (consentimentoOk === null) {
        return (
            <div className="min-h-screen bg-[#f8fcfb] flex items-center justify-center">
                <HeartPulse className="h-8 w-8 text-[#5ba58c] animate-pulse" />
            </div>
        );
    }

    if (consentimentoOk === "erro") {
        return (
            <div className="min-h-screen bg-[#f8fcfb] flex flex-col items-center justify-center gap-4 px-6 text-center">
                <HeartPulse className="h-8 w-8 text-[#5ba58c]" />
                <p className="text-xl font-bold text-[#255f4f]">Não foi possível verificar o termo de consentimento</p>
                <p className="max-w-sm text-sm text-[#6b8c7d]">
                    Confira a internet e tente de novo. O módulo só abre depois de confirmarmos o seu aceite.
                </p>
                <button
                    type="button"
                    onClick={() => setTentativaConsentimento((t) => t + 1)}
                    className="rounded-xl bg-[#5ba58c] px-5 py-3 font-bold text-white active:scale-[0.98]"
                >
                    Tentar de novo
                </button>
                <button
                    type="button"
                    onClick={() => navigate("/legado-app/selecao-modulos")}
                    className="text-sm font-semibold text-[#6b8c7d] py-2"
                >
                    Voltar
                </button>
            </div>
        );
    }

    if (consentimentoOk === false) {
        return <MpConsentimentoGate onAceito={() => setConsentimentoOk(true)} />;
    }

    return (
        <div className="flex flex-col min-h-screen bg-[#f8fcfb]">
            <header className="h-16 bg-white border-b border-[#d1e5dc] flex items-center justify-between px-4 md:px-6 sticky top-0 z-50">
                <div className="flex items-center gap-2">
                    <Sheet>
                        <SheetTrigger className="p-2 rounded-xl hover:bg-[#f4fbf8] text-[#6b8c7d] md:hidden">
                            <Menu className="h-5 w-5" />
                        </SheetTrigger>
                        <SheetContent side="left" className="w-72">
                            <SheetHeader>
                                <SheetTitle className="text-[#255f4f]">
                                    Medicina Preventiva
                                </SheetTitle>
                                <SheetDescription className="sr-only">
                                    Menu de navegação do módulo Medicina Preventiva
                                </SheetDescription>
                            </SheetHeader>
                            <nav className="mt-6 space-y-1">
                                {itensMenu.map((item) => (
                                    <NavLink
                                        key={item.path}
                                        to={item.path}
                                        end={item.end}
                                        className={({ isActive }) =>
                                            `flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-sm ${
                                                isActive
                                                    ? "bg-[#e3f1eb] text-[#255f4f]"
                                                    : "text-[#6b8c7d] hover:bg-[#f4fbf8]"
                                            }`
                                        }
                                    >
                                        <item.icon className="h-5 w-5" />
                                        {item.label}
                                    </NavLink>
                                ))}
                            </nav>
                        </SheetContent>
                    </Sheet>

                    {marca?.logoUrl ? (
                        <div className="flex items-center gap-2 min-w-0">
                            <img
                                src={marca.logoUrl}
                                alt={marca.nome}
                                className="h-10 w-10 shrink-0 object-contain"
                            />
                            <div className="min-w-0 leading-tight">
                                <span className="block text-[#255f4f] font-bold text-sm sm:text-base truncate max-w-[45vw] sm:max-w-none">
                                    {marca.nome}
                                </span>
                                <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9db4aa]">
                                    Medicina Preventiva
                                </span>
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2">
                            <div className="bg-[#5ba58c] p-2 rounded-xl">
                                <HeartPulse className="text-white h-5 w-5" />
                            </div>
                            <span className="text-[#255f4f] font-bold text-lg hidden sm:inline">
                                Medicina Preventiva
                            </span>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <MpNotificacoesBell />
                    {multiModulo ? (
                        <button
                            type="button"
                            onClick={() => navigate("/legado-app/selecao-modulos")}
                            className="flex items-center gap-1 text-sm font-bold text-[#5ba58c] hover:bg-[#f4fbf8] px-3 py-2 rounded-xl"
                        >
                            <ArrowLeft className="h-4 w-4" />
                            <span className="hidden sm:inline">Módulos</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={sairConta}
                            disabled={saindo}
                            className="flex items-center gap-1 text-sm font-bold text-[#5ba58c] hover:bg-[#f4fbf8] px-3 py-2 rounded-xl disabled:opacity-50"
                        >
                            <LogOut className="h-4 w-4" />
                            <span className="hidden sm:inline">Sair</span>
                        </button>
                    )}
                </div>
            </header>

            <div className="flex flex-1 overflow-hidden">
                <aside className="hidden md:flex w-64 lg:w-72 bg-white border-r border-[#d1e5dc] flex-col p-4 gap-1">
                    {itensMenu.map((item) => (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.end}
                            className={({ isActive }) =>
                                `flex items-center gap-3 px-4 py-3 rounded-2xl font-semibold text-sm transition-all ${
                                    isActive
                                        ? "bg-[#5ba58c] text-white shadow-md"
                                        : "text-[#4f665a] hover:bg-[#f4fbf8]"
                                }`
                            }
                        >
                            <item.icon className="h-5 w-5" />
                            {item.label}
                        </NavLink>
                    ))}
                </aside>

                <main className="flex-1 overflow-y-auto p-4 pb-28 md:pb-8">
                    <div className="max-w-2xl lg:max-w-3xl mx-auto w-full">
                        <Outlet context={parentContext} />
                    </div>
                </main>
            </div>

            <MpBottomNav itens={itensMenu} />
        </div>
    );
}
