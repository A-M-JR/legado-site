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
    PlayCircle,
    FileText,
    Link2,
    Phone,
} from "lucide-react";
import clsx from "clsx";
import { MiCard } from "@/modules/melhor-idade/components/MiCard";
import { MiPageHeader } from "@/modules/melhor-idade/components/MiPageHeader";
import { toast } from "@/hooks/use-toast";
import {
    cirurgiaService,
    CIRURGIA_STATUS_LABEL,
    etapasPendentes,
    mensagemPendente,
} from "../services/cirurgiaService";
import { getContatoClinica, getNomePaciente } from "../services/mpScope";
import { MensagemCirurgiaCard } from "../components/MensagemCirurgiaCard";
import { AlertaAlarme, BotoesContato } from "../components/ContatoClinica";
import { fmtDataHora, fmtDiaSemana, fmtHora, rotuloRelativo } from "../lib/datas";
import type {
    CirurgiaMensagem,
    CirurgiaMp,
    ConteudoCirurgia,
    ContatoClinica,
    EtapaCirurgia,
} from "../types";

const ICONE_CONTEUDO = { video: PlayCircle, pdf: FileText, link: Link2 } as const;

const ALERTA_PESQUISA =
    "Algumas respostas precisam de atenção. A equipe da clínica já foi avisada e vai entrar em contato. Se piorar (dor forte, febre, sangramento, falta de ar), procure o pronto-atendimento ou ligue 192.";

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
    const [mensagens, setMensagens] = useState<CirurgiaMensagem[]>([]);
    const [conteudos, setConteudos] = useState<ConteudoCirurgia[]>([]);
    const [contato, setContato] = useState<ContatoClinica | null>(null);
    const [alertaPesquisa, setAlertaPesquisa] = useState(false);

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
                cirurgiaService.mensagens(atual.id).then(setMensagens).catch(() => undefined);
                cirurgiaService.conteudos(atual).then(setConteudos).catch(() => undefined);
                getContatoClinica().then(setContato).catch(() => undefined);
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

    async function responderMensagem(
        m: CirurgiaMensagem,
        resposta: string,
        respostas?: Record<string, string | number>
    ) {
        try {
            const alerta = await cirurgiaService.responderMensagem(m.id, resposta, respostas);
            if (alerta) {
                setAlertaPesquisa(true);
                window.scrollTo({ top: 0, behavior: "smooth" });
            }
            toast({
                title: resposta === "impresso" ? "Pedido enviado" : "Resposta enviada",
                description:
                    resposta === "impresso"
                        ? "A clínica vai separar a cópia impressa para você."
                        : "A clínica já está sabendo.",
            });
            if (cirurgia) {
                setMensagens(await cirurgiaService.mensagens(cirurgia.id));
                // "Já estou em casa" muda o status da cirurgia.
                if (resposta === "em_casa") setCirurgia(await cirurgiaService.atual());
            }
        } catch (err) {
            toast({
                title: "Não foi possível enviar",
                description: err instanceof Error ? err.message : "Confira a internet e tente de novo.",
                variant: "destructive",
            });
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
    const mensagensPendentes = mensagens.filter(mensagemPendente);
    const mensagensRespondidas = mensagens.filter((m) => !mensagemPendente(m));

    return (
        <div className="space-y-5 sm:space-y-6 pb-28">
            <MiPageHeader
                eyebrow="Minha cirurgia"
                title={cirurgia.procedimento || "Cirurgia"}
                subtitle={CIRURGIA_STATUS_LABEL[cirurgia.status]}
            />

            {alertaPesquisa && (
                <AlertaAlarme contato={contato} titulo="Atenção à sua recuperação" mensagem={ALERTA_PESQUISA} />
            )}

            {mensagensPendentes.length > 0 && (
                <section className="space-y-3">
                    <h2 className="text-base sm:text-lg font-bold text-[#255f4f]">
                        {mensagensPendentes.length === 1
                            ? "1 mensagem da clínica para responder"
                            : `${mensagensPendentes.length} mensagens da clínica para responder`}
                    </h2>
                    {mensagensPendentes.map((m) => (
                        <MensagemCirurgiaCard
                            key={m.id}
                            mensagem={m}
                            onResponder={responderMensagem}
                            onRegistrarSintomas={() => navigate("/medicina-preventiva/sintomas")}
                        />
                    ))}
                </section>
            )}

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

            {conteudos.length > 0 && (
                <section className="space-y-3">
                    <div>
                        <h2 className="text-base sm:text-lg font-bold text-[#255f4f]">Vídeos e orientações</h2>
                        <p className="text-sm text-[#6b8c7d]">Material da clínica para você entender cada fase.</p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {conteudos.map((c) => {
                            const Icone = ICONE_CONTEUDO[c.tipo];
                            return (
                                <a
                                    key={c.id}
                                    href={/^https?:\/\//i.test(c.url) ? c.url : `https://${c.url}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-start gap-3 rounded-2xl border border-[#e6efe9] bg-white p-4 shadow-sm hover:border-[#c2e1d4] transition"
                                >
                                    <div className="shrink-0 p-2.5 rounded-xl bg-[#e3f1eb] text-[#5ba58c]">
                                        <Icone className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="font-bold text-[#255f4f]">{c.titulo}</p>
                                        {c.descricao && <p className="text-sm text-[#6b8c7d] mt-0.5">{c.descricao}</p>}
                                    </div>
                                </a>
                            );
                        })}
                    </div>
                </section>
            )}

            {mensagensRespondidas.length > 0 && (
                <section className="space-y-3">
                    <h2 className="text-base sm:text-lg font-bold text-[#255f4f]">Mensagens recebidas</h2>
                    {mensagensRespondidas.map((m) => (
                        <MensagemCirurgiaCard
                            key={m.id}
                            mensagem={m}
                            onResponder={responderMensagem}
                            onRegistrarSintomas={() => navigate("/medicina-preventiva/sintomas")}
                        />
                    ))}
                </section>
            )}

            {contato && (contato.telefone || contato.whatsapp || contato.siteUrl) && (
                <MiCard variant="soft" className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-center gap-2">
                        <Phone className="h-5 w-5 text-[#5ba58c]" />
                        <p className="font-bold text-[#255f4f]">
                            Fale com {contato.nomeClinica ? `a ${contato.nomeClinica}` : "a clínica"}
                        </p>
                    </div>
                    <BotoesContato contato={contato} />
                </MiCard>
            )}
        </div>
    );
}
