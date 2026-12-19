import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    CalendarClock,
    Building2 as Hospital,
    Stethoscope,
    UtensilsCrossed,
    CheckCircle2,
    CircleDashed,
    ChevronRight,
    Loader2,
    Scissors,
    MessageSquareHeart,
} from "lucide-react";
import clsx from "clsx";
import { MiCard } from "@/modules/melhor-idade/components/MiCard";
import { MiPageHeader } from "@/modules/melhor-idade/components/MiPageHeader";
import { toast } from "@/hooks/use-toast";
import {
    cirurgiaService,
    CIRURGIA_STATUS_LABEL,
    etapasPendentes,
} from "../services/cirurgiaService";
import { getNomePaciente } from "../services/mpScope";
import { fmtDataHora, fmtDiaSemana, fmtHora, rotuloRelativo } from "../lib/datas";
import type { CirurgiaMp, EtapaCirurgia } from "../types";

/** Atalho de cada tipo de etapa para a tela onde o paciente registra o que fez. */
const ATALHOS: Partial<Record<EtapaCirurgia["tipo"], { label: string; path: string }>> = {
    avaliacao_cardiologica: {
        label: "Registrar a consulta",
        path: "/medicina-preventiva/receitas-consultas",
    },
    avaliacao_anestesica: {
        label: "Registrar a consulta",
        path: "/medicina-preventiva/receitas-consultas",
    },
    exames: { label: "Informar meus exames", path: "/medicina-preventiva/exames-laudos" },
};

export default function CirurgiaPage() {
    const navigate = useNavigate();
    const [carregando, setCarregando] = useState(true);
    const [cirurgia, setCirurgia] = useState<CirurgiaMp | null>(null);
    const [etapas, setEtapas] = useState<EtapaCirurgia[]>([]);
    const [boasVindas, setBoasVindas] = useState("");
    const [respondendo, setRespondendo] = useState<string | null>(null);

    const carregar = useCallback(async () => {
        try {
            const atual = await cirurgiaService.atual();
            setCirurgia(atual);
            if (atual) {
                const [lista, nome] = await Promise.all([
                    cirurgiaService.etapas(atual.id),
                    getNomePaciente(),
                ]);
                setEtapas(lista);
                cirurgiaService
                    .boasVindas(atual, nome)
                    .then(setBoasVindas)
                    .catch(() => undefined);
            }
        } catch {
            toast({
                title: "Não foi possível carregar",
                description: "Confira a internet e tente de novo.",
                variant: "destructive",
            });
        } finally {
            setCarregando(false);
        }
    }, []);

    useEffect(() => {
        carregar();
    }, [carregar]);

    async function responder(etapa: EtapaCirurgia, opcaoId: string) {
        if (respondendo || etapa.resposta === opcaoId) return;
        const opcao = etapa.opcoes.find((o) => o.id === opcaoId);
        if (!opcao) return;

        const anterior = etapas;
        setRespondendo(etapa.id);
        // Mostra a escolha na hora; se o envio falhar, volta como estava.
        setEtapas((lista) =>
            lista.map((e) =>
                e.id === etapa.id
                    ? {
                          ...e,
                          resposta: opcao.id,
                          respostaLabel: opcao.label,
                          concluida: opcao.concluida,
                          respondidoEm: new Date().toISOString(),
                      }
                    : e
            )
        );
        try {
            await cirurgiaService.responder(etapa.id, opcao.id);
            toast({ title: "Resposta enviada", description: "A clínica já está sabendo." });
        } catch {
            setEtapas(anterior);
            toast({
                title: "Não foi possível enviar",
                description: "Confira a internet e tente de novo.",
                variant: "destructive",
            });
        } finally {
            setRespondendo(null);
        }
    }

    if (carregando) {
        return (
            <div className="py-20 flex justify-center">
                <Loader2 className="h-7 w-7 animate-spin text-[#5ba58c]" />
            </div>
        );
    }

    if (!cirurgia) {
        return (
            <div className="space-y-5 pb-28">
                <MiPageHeader eyebrow="Medicina Preventiva" title="Minha cirurgia" />
                <MiCard variant="soft" className="p-6 text-center">
                    <Scissors className="h-8 w-8 mx-auto text-[#9db4aa]" />
                    <p className="font-bold text-[#255f4f] mt-3">Nenhuma cirurgia em acompanhamento</p>
                    <p className="text-sm text-[#6b8c7d] mt-1">
                        Quando a clínica cadastrar uma cirurgia para você, as etapas aparecem aqui.
                    </p>
                </MiCard>
            </div>
        );
    }

    const pendentes = etapasPendentes(etapas).length;
    const feitas = etapas.length - pendentes;
    const preOperatorio = cirurgia.status === "indicada" || cirurgia.status === "agendada";

    return (
        <div className="space-y-5 sm:space-y-6 pb-28">
            <MiPageHeader
                eyebrow="Minha cirurgia"
                title={cirurgia.procedimento || "Cirurgia"}
                subtitle={CIRURGIA_STATUS_LABEL[cirurgia.status]}
            />

            <MiCard variant="accent" className="p-5 sm:p-6">
                <div className="flex items-start gap-4">
                    <div className="shrink-0 p-3 rounded-2xl bg-[#5ba58c] text-white shadow-sm">
                        <CalendarClock className="h-6 w-6" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                        {cirurgia.dataCirurgia ? (
                            <>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9db4aa]">
                                        Data da cirurgia
                                    </p>
                                    {preOperatorio && (
                                        <span className="text-[10px] font-bold text-white bg-[#5ba58c] px-2 py-0.5 rounded-full">
                                            {rotuloRelativo(cirurgia.dataCirurgia)}
                                        </span>
                                    )}
                                </div>
                                <p className="text-lg sm:text-xl font-bold text-[#255f4f] capitalize">
                                    {fmtDiaSemana(cirurgia.dataCirurgia)} · {fmtHora(cirurgia.dataCirurgia)}
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#9db4aa]">
                                    Data da cirurgia
                                </p>
                                <p className="font-bold text-[#255f4f]">A definir</p>
                                <p className="text-sm text-[#6b8c7d]">
                                    Assim que a guia for liberada e a data marcada, você recebe um aviso aqui.
                                </p>
                            </>
                        )}
                        <div className="space-y-1 text-sm text-[#4f665a]">
                            {cirurgia.hospital && (
                                <p className="flex items-center gap-2">
                                    <Hospital className="h-4 w-4 text-[#9db4aa]" />
                                    {cirurgia.hospital}
                                </p>
                            )}
                            {cirurgia.cirurgiao && (
                                <p className="flex items-center gap-2">
                                    <Stethoscope className="h-4 w-4 text-[#9db4aa]" />
                                    {cirurgia.cirurgiao}
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {cirurgia.orientacaoJejum && (
                    <div className="mt-4 flex items-start gap-3 rounded-2xl bg-amber-50 border border-amber-100 p-3">
                        <UtensilsCrossed className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-xs font-bold uppercase tracking-wide text-amber-700">Jejum</p>
                            <p className="text-sm text-[#4f665a]">{cirurgia.orientacaoJejum}</p>
                        </div>
                    </div>
                )}

                {cirurgia.observacoes && (
                    <p className="mt-3 text-sm text-[#4f665a] whitespace-pre-line">{cirurgia.observacoes}</p>
                )}
            </MiCard>

            {boasVindas && (
                <MiCard variant="soft" className="p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                        <MessageSquareHeart className="h-5 w-5 text-[#5ba58c] shrink-0 mt-0.5" />
                        <p className="text-sm text-[#4f665a] whitespace-pre-line">{boasVindas}</p>
                    </div>
                </MiCard>
            )}

            {etapas.length > 0 && (
                <section className="space-y-3">
                    <div>
                        <h2 className="text-base sm:text-lg font-bold text-[#255f4f]">Antes da cirurgia</h2>
                        <p className="text-sm text-[#6b8c7d]">
                            {pendentes === 0
                                ? "Tudo pronto! Você concluiu todas as etapas."
                                : `${feitas} de ${etapas.length} etapas concluídas. Toque na opção que mostra em que pé está cada uma.`}
                        </p>
                        <div className="mt-2 h-2 rounded-full bg-[#e3f1eb] overflow-hidden">
                            <div
                                className="h-full bg-[#5ba58c] transition-all"
                                style={{ width: `${etapas.length ? (feitas / etapas.length) * 100 : 0}%` }}
                            />
                        </div>
                    </div>

                    {etapas.map((etapa) => {
                        const atalho = ATALHOS[etapa.tipo];
                        return (
                            <MiCard key={etapa.id} className="p-4 sm:p-5">
                                <div className="flex items-start gap-3">
                                    {etapa.concluida ? (
                                        <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
                                    ) : (
                                        <CircleDashed className="h-6 w-6 text-[#9db4aa] shrink-0" />
                                    )}
                                    <div className="flex-1 min-w-0">
                                        <p className="font-bold text-[#255f4f]">{etapa.titulo}</p>
                                        {etapa.descricao && (
                                            <p className="text-sm text-[#6b8c7d] mt-0.5">{etapa.descricao}</p>
                                        )}
                                        {etapa.respondidoEm && (
                                            <p className="text-xs text-[#9db4aa] mt-1">
                                                Última resposta: {fmtDataHora(etapa.respondidoEm)}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {etapa.opcoes.map((opcao) => {
                                        const selecionada = etapa.resposta === opcao.id;
                                        return (
                                            <button
                                                key={opcao.id}
                                                type="button"
                                                disabled={respondendo === etapa.id}
                                                onClick={() => responder(etapa, opcao.id)}
                                                aria-pressed={selecionada}
                                                className={clsx(
                                                    "min-h-[48px] rounded-xl border px-4 py-2.5 text-sm font-semibold text-left transition active:scale-[0.98] disabled:opacity-60",
                                                    selecionada
                                                        ? opcao.concluida
                                                            ? "bg-emerald-600 border-emerald-600 text-white"
                                                            : "bg-[#5ba58c] border-[#5ba58c] text-white"
                                                        : "bg-white border-[#d1e5dc] text-[#4f665a] hover:bg-[#f4fbf8]"
                                                )}
                                            >
                                                {opcao.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {atalho && (
                                    <button
                                        type="button"
                                        onClick={() => navigate(atalho.path)}
                                        className="mt-3 flex items-center gap-1 text-sm font-semibold text-[#5ba58c]"
                                    >
                                        {atalho.label}
                                        <ChevronRight className="h-4 w-4" />
                                    </button>
                                )}
                            </MiCard>
                        );
                    })}
                </section>
            )}
        </div>
    );
}
