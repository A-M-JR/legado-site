import { Component, type ReactNode } from "react";
import { ehFalhaDeVersao, inicioDaArea, recarregarParaVersaoNova, recarregarSemCache } from "@/lib/carregarTela";

type Props = { children: ReactNode; chave: string };
type Estado = { erro: Error | null; chave: string };

/**
 * Sem isto, qualquer erro ao montar uma tela desmontava o app inteiro (tela branca, sem voltar).
 * Mostra uma tela com "Tentar de novo"/"Início" e se limpa sozinha quando a rota muda (prop chave).
 */
export class ErroTela extends Component<Props, Estado> {
    state: Estado = { erro: null, chave: this.props.chave };

    static getDerivedStateFromError(erro: Error): Partial<Estado> {
        return { erro };
    }

    static getDerivedStateFromProps(props: Props, estado: Estado): Partial<Estado> | null {
        return props.chave !== estado.chave ? { erro: null, chave: props.chave } : null;
    }

    componentDidCatch(erro: Error) {
        console.error("[tela]", erro);
        if (ehFalhaDeVersao(erro)) recarregarParaVersaoNova();
    }

    render() {
        if (!this.state.erro) return this.props.children;
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center bg-[#f6f1e8]">
                <p className="text-xl font-bold text-[#2f6b5c]">Algo não carregou direito</p>
                <p className="max-w-sm text-[#4a5d54]">Pode ser a internet ou uma atualização do app. Tente de novo.</p>
                <div className="flex gap-3">
                    <button
                        type="button"
                        onClick={() => recarregarSemCache()}
                        className="rounded-xl bg-[#2f6b5c] px-5 py-3 font-bold text-white active:scale-[0.98]"
                    >
                        Tentar de novo
                    </button>
                    <button
                        type="button"
                        onClick={() => window.location.assign(inicioDaArea(window.location.pathname))}
                        className="rounded-xl border-2 border-[#2f6b5c] px-5 py-3 font-bold text-[#2f6b5c] active:scale-[0.98]"
                    >
                        Início
                    </button>
                </div>
            </div>
        );
    }
}
