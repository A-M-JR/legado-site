import { useState } from "react";
import { CheckCircle2, ExternalLink, FileText, Loader2, Printer } from "lucide-react";
import clsx from "clsx";
import { Textarea } from "@/components/ui/textarea";
import { MiCard } from "@/modules/melhor-idade/components/MiCard";
import { fmtDataHora } from "../lib/datas";
import { mensagemPendente } from "../services/cirurgiaService";
import type { CirurgiaMensagem } from "../types";

const BOTAO =
    "min-h-[48px] rounded-xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60";
const PRIMARIO = "bg-[#5ba58c] border-[#5ba58c] text-white hover:bg-[#4d927b]";
const SECUNDARIO = "bg-white border-[#d1e5dc] text-[#4f665a] hover:bg-[#f4fbf8]";

function abrirUrl(url: string) {
    const u = url.trim();
    if (!u) return;
    window.open(/^https?:\/\//i.test(u) ? u : `https://${u}`, "_blank", "noopener");
}

const RESPOSTA_LABEL: Record<string, string> = {
    li: "Você confirmou a leitura",
    impresso: "Você pediu a cópia impressa",
    em_casa: "Você informou que já está em casa",
    hospital: "Você informou que ainda está no hospital",
    respondido: "Você respondeu a pesquisa",
};

export function MensagemCirurgiaCard({
    mensagem,
    onResponder,
    onRegistrarSintomas,
}: {
    mensagem: CirurgiaMensagem;
    /** Envia a resposta; a página atualiza a lista. */
    onResponder: (m: CirurgiaMensagem, resposta: string, respostas?: Record<string, string | number>) => Promise<void>;
    onRegistrarSintomas: () => void;
}) {
    const [enviando, setEnviando] = useState<string | null>(null);
    const [respostas, setRespostas] = useState<Record<string, string | number>>({});
    const [faltando, setFaltando] = useState<string[]>([]);
    const pendente = mensagemPendente(mensagem);

    async function responder(resposta: string, extra?: Record<string, string | number>) {
        if (enviando) return;
        setEnviando(resposta);
        try {
            await onResponder(mensagem, resposta, extra);
        } finally {
            setEnviando(null);
        }
    }

    function enviarPesquisa() {
        const sem = mensagem.perguntas
            .filter((p) => p.tipo !== "texto" && respostas[p.id] === undefined)
            .map((p) => p.id);
        setFaltando(sem);
        if (sem.length) return;
        responder("respondido", respostas);
    }

    const botaoLi = (rotulo = "Li e entendi") => (
        <button
            type="button"
            disabled={!!enviando}
            onClick={() => responder("li")}
            className={clsx(BOTAO, PRIMARIO)}
        >
            {enviando === "li" ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : rotulo}
        </button>
    );

    return (
        <MiCard className={clsx("p-4 sm:p-5", pendente && "ring-2 ring-[#5ba58c]/40")}>
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-bold text-[#255f4f]">{mensagem.titulo}</p>
                    <p className="text-xs text-[#9db4aa] mt-0.5">{fmtDataHora(mensagem.enviadaEm)}</p>
                </div>
                {pendente && (
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-white bg-[#5ba58c] px-2 py-0.5 rounded-full">
                        Responder
                    </span>
                )}
            </div>

            {mensagem.texto && (
                <p className="text-sm text-[#4f665a] mt-2 whitespace-pre-line">{mensagem.texto}</p>
            )}

            {mensagem.anexoUrl && (
                <button
                    type="button"
                    onClick={() => abrirUrl(mensagem.anexoUrl)}
                    className="mt-3 flex items-center gap-2 text-sm font-semibold text-[#5ba58c]"
                >
                    <FileText className="h-4 w-4" />
                    Abrir orientações
                </button>
            )}

            {/* Já respondida: mostra o que foi respondido. */}
            {mensagem.respondidaEm && (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {RESPOSTA_LABEL[mensagem.resposta ?? ""] ?? "Respondida"} em {fmtDataHora(mensagem.respondidaEm)}
                </p>
            )}

            {mensagem.acao === "impresso" && mensagem.pediuImpresso && mensagem.resposta !== "impresso" && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <Printer className="h-4 w-4" />
                    Pedido de cópia impressa enviado à clínica
                </p>
            )}

            {/* "Quero impresso" pode ser pedido mesmo depois de confirmar a leitura. */}
            {mensagem.acao === "impresso" && (pendente || !mensagem.pediuImpresso) && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pendente && botaoLi()}
                    {!mensagem.pediuImpresso && (
                        <button
                            type="button"
                            disabled={!!enviando}
                            onClick={() => responder("impresso")}
                            className={clsx(BOTAO, SECUNDARIO, "flex items-center justify-center gap-2")}
                        >
                            {enviando === "impresso" ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Printer className="h-4 w-4" />
                            )}
                            Quero impresso
                        </button>
                    )}
                </div>
            )}

            {pendente && mensagem.acao === "confirmar" && <div className="mt-3 grid">{botaoLi()}</div>}

            {pendente && mensagem.acao === "alta" && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                        type="button"
                        disabled={!!enviando}
                        onClick={() => responder("em_casa")}
                        className={clsx(BOTAO, PRIMARIO)}
                    >
                        Sim, já estou em casa
                    </button>
                    <button
                        type="button"
                        disabled={!!enviando}
                        onClick={() => responder("hospital")}
                        className={clsx(BOTAO, SECUNDARIO)}
                    >
                        Ainda estou no hospital
                    </button>
                </div>
            )}

            {pendente && mensagem.acao === "sintomas" && (
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                        type="button"
                        disabled={!!enviando}
                        onClick={async () => {
                            await responder("li");
                            onRegistrarSintomas();
                        }}
                        className={clsx(BOTAO, PRIMARIO)}
                    >
                        Registrar sintomas
                    </button>
                    {botaoLi("Estou bem, obrigado")}
                </div>
            )}

            {mensagem.acao === "link" && mensagem.linkUrl && (
                <div className="mt-3 grid">
                    <button
                        type="button"
                        disabled={!!enviando}
                        onClick={() => {
                            abrirUrl(mensagem.linkUrl);
                            if (pendente) responder("li");
                        }}
                        className={clsx(BOTAO, PRIMARIO, "flex items-center justify-center gap-2")}
                    >
                        <ExternalLink className="h-4 w-4" />
                        Abrir
                    </button>
                </div>
            )}

            {pendente && mensagem.acao === "pesquisa" && (
                <div className="mt-4 space-y-4">
                    {mensagem.perguntas.map((p) => {
                        const valor = respostas[p.id];
                        const erro = faltando.includes(p.id);
                        return (
                            <div key={p.id} className="space-y-2">
                                <p className={clsx("text-sm font-semibold", erro ? "text-rose-600" : "text-[#255f4f]")}>
                                    {p.texto}
                                    {erro && " (responda)"}
                                </p>
                                {p.tipo === "sim_nao" && (
                                    <div className="grid grid-cols-2 gap-2">
                                        {(["sim", "nao"] as const).map((v) => (
                                            <button
                                                key={v}
                                                type="button"
                                                aria-pressed={valor === v}
                                                onClick={() => setRespostas((r) => ({ ...r, [p.id]: v }))}
                                                className={clsx(BOTAO, valor === v ? PRIMARIO : SECUNDARIO)}
                                            >
                                                {v === "sim" ? "Sim" : "Não"}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {p.tipo === "nota" && (
                                    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
                                        {Array.from({ length: 11 }, (_, n) => (
                                            <button
                                                key={n}
                                                type="button"
                                                aria-pressed={valor === n}
                                                onClick={() => setRespostas((r) => ({ ...r, [p.id]: n }))}
                                                className={clsx(
                                                    "h-11 rounded-lg border text-sm font-bold transition",
                                                    valor === n ? PRIMARIO : SECUNDARIO
                                                )}
                                            >
                                                {n}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {p.tipo === "texto" && (
                                    <Textarea
                                        rows={2}
                                        maxLength={1000}
                                        value={String(valor ?? "")}
                                        onChange={(e) => setRespostas((r) => ({ ...r, [p.id]: e.target.value }))}
                                    />
                                )}
                            </div>
                        );
                    })}
                    <button
                        type="button"
                        disabled={!!enviando}
                        onClick={enviarPesquisa}
                        className={clsx(BOTAO, PRIMARIO, "w-full")}
                    >
                        {enviando ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : "Enviar respostas"}
                    </button>
                </div>
            )}
        </MiCard>
    );
}
