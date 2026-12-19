import { AlertTriangle, CheckCircle2, Clock, Printer } from "lucide-react";
import { fmtDataHora } from "@/modules/medicina-preventiva/lib/datas";
import { rotuloQuando } from "../../services/cirurgiasParceiroService";
import type { CirurgiaMensagem } from "@/modules/medicina-preventiva/types";

const RESPOSTA_LABEL: Record<string, string> = {
    li: "Leu e confirmou",
    impresso: "Pediu impresso",
    em_casa: "Já está em casa",
    hospital: "Ainda no hospital",
    respondido: "Respondeu",
};

function valorResposta(v: string | number | undefined): string {
    if (v === undefined) return "—";
    if (v === "sim") return "Sim";
    if (v === "nao") return "Não";
    return String(v);
}

export function MensagensPaciente({ mensagens }: { mensagens: CirurgiaMensagem[] }) {
    if (mensagens.length === 0) {
        return (
            <p className="text-xs text-[#9db4aa]">
                Nenhuma mensagem automática enviada ainda. Elas começam quando a data da cirurgia é marcada.
            </p>
        );
    }

    return (
        <div className="space-y-2">
            {mensagens.map((m) => {
                const aguardando = m.acao !== "nenhuma" && !m.respondidaEm;
                return (
                    <div
                        key={m.id}
                        className={`rounded-xl border p-3 ${
                            m.alerta ? "border-rose-200 bg-rose-50/60" : "border-[#e0f0ea]"
                        }`}
                    >
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold text-[#255f4f] bg-[#e3f1eb] rounded-full px-2 py-0.5">
                                {rotuloQuando(m)}
                            </span>
                            <p className="text-sm font-semibold text-[#255f4f]">{m.titulo}</p>
                            <span className="text-[11px] text-[#9db4aa]">enviada {fmtDataHora(m.enviadaEm)}</span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                            {aguardando ? (
                                <span className="flex items-center gap-1 font-semibold text-amber-700">
                                    <Clock className="h-3.5 w-3.5" /> Sem resposta
                                </span>
                            ) : m.respondidaEm ? (
                                <span className="flex items-center gap-1 font-semibold text-emerald-700">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    {RESPOSTA_LABEL[m.resposta ?? ""] ?? "Respondida"} em {fmtDataHora(m.respondidaEm)}
                                </span>
                            ) : (
                                <span className="text-[#9db4aa]">Informativa</span>
                            )}
                            {m.pediuImpresso && (
                                <span className="flex items-center gap-1 font-semibold text-indigo-700">
                                    <Printer className="h-3.5 w-3.5" /> Separar cópia impressa
                                </span>
                            )}
                            {m.alerta && (
                                <span className="flex items-center gap-1 font-semibold text-rose-700">
                                    <AlertTriangle className="h-3.5 w-3.5" /> Resposta de atenção
                                </span>
                            )}
                        </div>

                        {m.acao === "pesquisa" && m.respostas && (
                            <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
                                {m.perguntas.map((p) => {
                                    const v = m.respostas?.[p.id];
                                    const atencao = p.tipo === "sim_nao" && p.alertaSe && v === p.alertaSe;
                                    return (
                                        <div key={p.id} className="flex gap-2">
                                            <dt className="text-[#6b8c7d]">{p.texto}</dt>
                                            <dd
                                                className={`font-semibold ${
                                                    atencao ? "text-rose-700" : "text-[#255f4f]"
                                                }`}
                                            >
                                                {valorResposta(v)}
                                            </dd>
                                        </div>
                                    );
                                })}
                            </dl>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
