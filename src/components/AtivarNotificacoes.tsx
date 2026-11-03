import { useEffect, useState } from "react";
import { BellOff, BellRing, Loader2, Send, Share, PlusSquare } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { mensagemErro } from "@/lib/erros";
import { ativarPush, desativarPush, enviarTestePush, estadoPush, type EstadoPush } from "@/lib/push";

/** Cartão "Avisos no celular" que fica no topo da lista de notificações (sininho) de cada módulo. */
export function AtivarNotificacoes({ className = "" }: { className?: string }) {
    const { toast } = useToast();
    const [estado, setEstado] = useState<EstadoPush | null>(null);
    const [ocupado, setOcupado] = useState(false);

    useEffect(() => {
        estadoPush().then(setEstado).catch(() => setEstado("indisponivel"));
    }, []);

    async function executar(acao: () => Promise<void>, sucesso: string) {
        setOcupado(true);
        try {
            await acao();
            toast({ title: sucesso });
        } catch (erro) {
            toast({ variant: "destructive", title: "Notificações", description: mensagemErro(erro) });
        } finally {
            setEstado(await estadoPush().catch(() => "indisponivel" as const));
            setOcupado(false);
        }
    }

    if (!estado || estado === "indisponivel") return null;

    const caixa = `rounded-2xl border border-emerald-100 bg-emerald-50/60 p-3 text-sm text-slate-700 ${className}`;
    const botao =
        "inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition active:scale-[0.98] disabled:opacity-60";

    if (estado === "instalar-ios") {
        return (
            <div className={caixa}>
                <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <BellRing className="h-4 w-4" /> Receber avisos no iPhone
                </p>
                <p className="mt-1 leading-snug">
                    Toque em <Share className="inline h-3.5 w-3.5 -mt-0.5" /> <b>Compartilhar</b> e depois em{" "}
                    <PlusSquare className="inline h-3.5 w-3.5 -mt-0.5" /> <b>Adicionar à Tela de Início</b>. Abra pelo ícone e ative aqui.
                </p>
            </div>
        );
    }

    if (estado === "bloqueado") {
        return (
            <div className={caixa}>
                <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <BellOff className="h-4 w-4" /> Notificações bloqueadas
                </p>
                <p className="mt-1 leading-snug">Libere as notificações deste site nas configurações do navegador e volte aqui.</p>
            </div>
        );
    }

    if (estado === "desativado") {
        return (
            <div className={caixa}>
                <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <BellRing className="h-4 w-4" /> Avisos no celular
                </p>
                <p className="mt-1 leading-snug">Receba estes avisos mesmo com o app fechado.</p>
                <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => executar(ativarPush, "Notificações ativadas neste aparelho ✅")}
                    className={`${botao} mt-2 w-full bg-emerald-700 text-white hover:bg-emerald-800`}
                >
                    {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Ativar notificações
                </button>
            </div>
        );
    }

    return (
        <div className={caixa}>
            <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                <BellRing className="h-4 w-4" /> Avisos no celular ativados
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => executar(enviarTestePush, "Teste enviado. Deve chegar em alguns segundos.")}
                    className={`${botao} bg-emerald-700 text-white hover:bg-emerald-800`}
                >
                    {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar teste
                </button>
                <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => executar(desativarPush, "Notificações desativadas neste aparelho")}
                    className={`${botao} border border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50`}
                >
                    <BellOff className="h-4 w-4" /> Desativar
                </button>
            </div>
        </div>
    );
}
