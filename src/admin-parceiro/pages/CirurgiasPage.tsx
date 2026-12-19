import { useCallback, useEffect, useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    Loader2,
    Pencil,
    Trash2,
    Plus,
    Building2 as Hospital,
    CalendarClock,
    CheckCircle2,
    CircleDashed,
    ChevronDown,
    ChevronUp,
    AlertTriangle,
    Clock,
    Printer,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReguaTab } from "./cirurgias/ReguaTab";
import { ConteudosTab } from "./cirurgias/ConteudosTab";
import { ConfigJornadaTab } from "./cirurgias/ConfigJornadaTab";
import { MensagensPaciente } from "./cirurgias/MensagensPaciente";
import { toast } from "@/hooks/use-toast";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import {
    cirurgiasParceiroService,
    resumoMensagens,
    type CirurgiaComEtapas,
} from "../services/cirurgiasParceiroService";
import { listPacientes, type PacienteResumo } from "../services/parceiroScope";
import { unidadesService } from "../services/unidadesService";
import { fmtDataHora, isoParaInputLocal, inputLocalParaIso } from "@/modules/medicina-preventiva/lib/datas";
import { CIRURGIA_STATUS_LABEL } from "@/modules/medicina-preventiva/services/cirurgiaService";
import type { CirurgiaStatus, EtapaCirurgia, Unidade } from "@/modules/medicina-preventiva/types";

const STATUS_COR: Record<CirurgiaStatus, string> = {
    indicada: "bg-amber-100 text-amber-700",
    agendada: "bg-emerald-100 text-emerald-700",
    realizada: "bg-blue-100 text-blue-700",
    alta: "bg-sky-100 text-sky-700",
    concluida: "bg-slate-100 text-slate-600",
    cancelada: "bg-rose-100 text-rose-700",
};

const STATUS_LISTA = Object.keys(CIRURGIA_STATUS_LABEL) as CirurgiaStatus[];

const FORM_INICIAL = {
    titularId: "",
    unidadeId: "",
    procedimento: "",
    cirurgiao: "",
    hospital: "",
    dataHoraLocal: "",
    orientacaoJejum: "",
    observacoes: "",
    status: "indicada" as CirurgiaStatus,
};

// Fora do componente: referência estável para as abas (usada em dependências de efeitos).
function erro(err: unknown) {
    toast({
        title: "Erro",
        description: err instanceof Error ? err.message : "Tente novamente.",
        variant: "destructive",
    });
}

function corEtapa(e: EtapaCirurgia): string {
    if (e.concluida) return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (e.resposta) return "bg-amber-50 text-amber-700 border-amber-200";
    return "bg-slate-50 text-slate-500 border-slate-200";
}

export default function CirurgiasPage() {
    const { userProfile } = useOutletContext<{ userProfile?: { parceiro_id?: string | null } }>();
    const parceiroId = userProfile?.parceiro_id ?? null;

    const [cirurgias, setCirurgias] = useState<CirurgiaComEtapas[]>([]);
    const [pacientes, setPacientes] = useState<PacienteResumo[]>([]);
    const [unidades, setUnidades] = useState<Unidade[]>([]);
    const [loading, setLoading] = useState(true);
    const [erroCarga, setErroCarga] = useState<string | null>(null);
    const [filtroStatus, setFiltroStatus] = useState<CirurgiaStatus | "ativas" | "todas">("ativas");
    const [abertas, setAbertas] = useState<Set<string>>(new Set());

    const [modalAberto, setModalAberto] = useState(false);
    const [editandoId, setEditandoId] = useState<string | null>(null);
    const [form, setForm] = useState(FORM_INICIAL);
    const [salvando, setSalvando] = useState(false);

    const [novaEtapa, setNovaEtapa] = useState<Record<string, string>>({});


    const carregar = useCallback(async () => {
        setLoading(true);
        try {
            setCirurgias(await cirurgiasParceiroService.list({ status: filtroStatus }));
            setErroCarga(null);
        } catch (err) {
            setErroCarga(err instanceof Error ? err.message : "Erro ao carregar.");
        } finally {
            setLoading(false);
        }
    }, [filtroStatus]);

    useEffect(() => {
        if (!parceiroId) {
            setLoading(false);
            return;
        }
        listPacientes(parceiroId).then(setPacientes);
        unidadesService.list().then(setUnidades);
    }, [parceiroId]);

    useEffect(() => {
        if (parceiroId) carregar();
    }, [parceiroId, carregar]);

    const pacienteSelecionado = useMemo(
        () => pacientes.find((p) => p.titularId === form.titularId) ?? null,
        [pacientes, form.titularId]
    );

    function alternar(id: string) {
        setAbertas((atual) => {
            const novo = new Set(atual);
            if (novo.has(id)) novo.delete(id);
            else novo.add(id);
            return novo;
        });
    }

    function abrirNova() {
        setEditandoId(null);
        setForm(FORM_INICIAL);
        setModalAberto(true);
    }

    function abrirEdicao(c: CirurgiaComEtapas) {
        setEditandoId(c.id);
        setForm({
            titularId: c.titularId,
            unidadeId: c.unidadeId ?? "",
            procedimento: c.procedimento,
            cirurgiao: c.cirurgiao,
            hospital: c.hospital,
            dataHoraLocal: c.dataCirurgia ? isoParaInputLocal(c.dataCirurgia) : "",
            orientacaoJejum: c.orientacaoJejum,
            observacoes: c.observacoes,
            status: c.status,
        });
        setModalAberto(true);
    }

    async function selecionarPaciente(titularId: string) {
        setForm((f) => ({ ...f, titularId }));
        if (!titularId) return;
        const unidadeId = await unidadesService.getUnidadeDoPaciente(titularId);
        if (unidadeId) setForm((f) => ({ ...f, unidadeId }));
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (salvando) return;
        if (!form.titularId || !form.procedimento.trim()) {
            toast({
                title: "Campos obrigatórios",
                description: "Escolha o paciente e informe o procedimento.",
                variant: "destructive",
            });
            return;
        }

        setSalvando(true);
        try {
            const dataCirurgia = form.dataHoraLocal ? inputLocalParaIso(form.dataHoraLocal) : null;
            const dados = {
                titularId: form.titularId,
                authId: pacienteSelecionado?.authId ?? null,
                unidadeId: form.unidadeId || null,
                procedimento: form.procedimento.trim(),
                cirurgiao: form.cirurgiao.trim(),
                hospital: form.hospital.trim(),
                dataCirurgia,
                orientacaoJejum: form.orientacaoJejum.trim(),
                observacoes: form.observacoes.trim(),
            };

            if (editandoId) {
                // Marcou a data numa cirurgia ainda "em preparação": passa para "data marcada".
                const status =
                    form.status === "indicada" && dataCirurgia ? "agendada" : form.status;
                await cirurgiasParceiroService.update(editandoId, { ...dados, status });
                toast({ title: "Cirurgia atualizada" });
            } else {
                await cirurgiasParceiroService.create(dados);
                toast({
                    title: "Cirurgia cadastrada",
                    description: "O paciente recebeu a mensagem de boas-vindas e as etapas no app.",
                });
            }
            setModalAberto(false);
            carregar();
        } catch (err) {
            erro(err);
        } finally {
            setSalvando(false);
        }
    }

    async function mudarStatus(c: CirurgiaComEtapas, status: CirurgiaStatus) {
        try {
            await cirurgiasParceiroService.update(c.id, { status });
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    async function excluir(c: CirurgiaComEtapas) {
        const ok = await confirmDialog({
            title: "Excluir esta cirurgia?",
            description: `${c.procedimento || "Cirurgia"} de ${c.pacienteNome || "paciente"}. As etapas e respostas também são apagadas. Para manter o histórico, prefira mudar o status para "Cancelada".`,
            confirmLabel: "Excluir",
            variant: "destructive",
        });
        if (!ok) return;
        try {
            await cirurgiasParceiroService.remove(c.id);
            toast({ title: "Cirurgia excluída" });
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    async function responderPeloPaciente(etapa: EtapaCirurgia, resposta: string) {
        try {
            await cirurgiasParceiroService.responderEtapa(etapa.id, resposta);
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    async function adicionarEtapa(c: CirurgiaComEtapas) {
        const titulo = (novaEtapa[c.id] ?? "").trim();
        if (!titulo) return;
        try {
            const ordem = c.etapas.reduce((m, e) => Math.max(m, e.ordem), 0) + 1;
            await cirurgiasParceiroService.addEtapa(c, titulo, "", ordem);
            setNovaEtapa((n) => ({ ...n, [c.id]: "" }));
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    async function removerEtapa(etapa: EtapaCirurgia) {
        const ok = await confirmDialog({
            title: "Remover esta etapa?",
            description: `"${etapa.titulo}" deixa de aparecer para o paciente.`,
            confirmLabel: "Remover",
            variant: "destructive",
        });
        if (!ok) return;
        try {
            await cirurgiasParceiroService.removeEtapa(etapa.id);
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-[#255f4f]">Cirurgias</h1>
                    <p className="text-sm text-[#6b8c7d]">
                        Cadastre a indicação e acompanhe o paciente do pré-operatório até o pós: etapas, mensagens automáticas e respostas.
                    </p>
                </div>
                <Button onClick={abrirNova} className="bg-[#5ba58c] text-white">
                    <Plus className="mr-2 h-4 w-4" /> Nova cirurgia
                </Button>
            </div>

            <Tabs defaultValue="pacientes" className="space-y-4">
                <TabsList className="flex-wrap h-auto">
                    <TabsTrigger value="pacientes">Pacientes</TabsTrigger>
                    <TabsTrigger value="regua">Mensagens automáticas</TabsTrigger>
                    <TabsTrigger value="conteudos">Vídeos e links</TabsTrigger>
                    <TabsTrigger value="config">Configurações</TabsTrigger>
                </TabsList>

                <TabsContent value="regua">
                    <ReguaTab erro={erro} />
                </TabsContent>
                <TabsContent value="conteudos">
                    <ConteudosTab erro={erro} />
                </TabsContent>
                <TabsContent value="config">
                    <ConfigJornadaTab erro={erro} />
                </TabsContent>

                <TabsContent value="pacientes" className="space-y-4">
            <div className="flex items-center gap-3">
                <select
                    value={filtroStatus}
                    onChange={(e) => setFiltroStatus(e.target.value as typeof filtroStatus)}
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                    <option value="ativas">Em acompanhamento</option>
                    <option value="todas">Todas</option>
                    {STATUS_LISTA.map((s) => (
                        <option key={s} value={s}>
                            {CIRURGIA_STATUS_LABEL[s]}
                        </option>
                    ))}
                </select>
                <span className="text-sm text-[#6b8c7d]">{cirurgias.length} cirurgia(s)</span>
            </div>

            {loading ? (
                <div className="py-12 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[#5ba58c]" />
                </div>
            ) : erroCarga ? (
                <Card>
                    <CardContent className="py-10 text-center text-sm text-rose-600">
                        Não foi possível carregar as cirurgias ({erroCarga}).
                    </CardContent>
                </Card>
            ) : cirurgias.length === 0 ? (
                <Card>
                    <CardContent className="py-12 text-center text-sm text-[#6b8c7d]">
                        Nenhuma cirurgia encontrada com esse filtro.
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-3">
                    {cirurgias.map((c) => {
                        const feitas = c.etapas.filter((e) => e.concluida).length;
                        const total = c.etapas.length;
                        const aberta = abertas.has(c.id);
                        const resumo = resumoMensagens(c.mensagens);
                        return (
                            <Card key={c.id}>
                                <CardContent className="p-4 sm:p-5 space-y-3">
                                    <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                                        <div className="flex-1 min-w-0">
                                            <p className="font-bold text-[#255f4f]">
                                                {c.pacienteNome || "Paciente"}
                                            </p>
                                            <p className="text-sm text-[#4f665a]">
                                                {c.procedimento}
                                                {c.cirurgiao ? ` · ${c.cirurgiao}` : ""}
                                            </p>
                                            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6b8c7d]">
                                                <span className="flex items-center gap-1">
                                                    <CalendarClock className="h-3.5 w-3.5" />
                                                    {c.dataCirurgia ? fmtDataHora(c.dataCirurgia) : "Data a definir"}
                                                </span>
                                                {c.hospital && (
                                                    <span className="flex items-center gap-1">
                                                        <Hospital className="h-3.5 w-3.5" />
                                                        {c.hospital}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                            <select
                                                value={c.status}
                                                onChange={(e) => mudarStatus(c, e.target.value as CirurgiaStatus)}
                                                className={`text-xs font-semibold rounded-full px-2 py-1 border-0 ${STATUS_COR[c.status]}`}
                                            >
                                                {STATUS_LISTA.map((s) => (
                                                    <option key={s} value={s}>
                                                        {CIRURGIA_STATUS_LABEL[s]}
                                                    </option>
                                                ))}
                                            </select>
                                            <Button variant="ghost" size="sm" onClick={() => abrirEdicao(c)}>
                                                <Pencil className="h-4 w-4" />
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => excluir(c)}
                                                className="text-rose-500 hover:text-rose-600"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>

                                    {(resumo.alertas > 0 || resumo.semResposta > 0 || resumo.impressos > 0) && (
                                        <div className="flex flex-wrap gap-2 text-xs font-semibold">
                                            {resumo.alertas > 0 && (
                                                <span className="flex items-center gap-1 rounded-full bg-rose-100 text-rose-700 px-2 py-0.5">
                                                    <AlertTriangle className="h-3.5 w-3.5" />
                                                    {resumo.alertas} resposta(s) de atenção
                                                </span>
                                            )}
                                            {resumo.semResposta > 0 && (
                                                <span className="flex items-center gap-1 rounded-full bg-amber-100 text-amber-700 px-2 py-0.5">
                                                    <Clock className="h-3.5 w-3.5" />
                                                    {resumo.semResposta} mensagem(ns) sem confirmação
                                                </span>
                                            )}
                                            {resumo.impressos > 0 && (
                                                <span className="flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-700 px-2 py-0.5">
                                                    <Printer className="h-3.5 w-3.5" />
                                                    Pediu orientações impressas
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => alternar(c.id)}
                                        className="w-full text-left"
                                    >
                                        <div className="flex items-center justify-between text-xs font-semibold text-[#4f665a] mb-1">
                                            <span>
                                                Etapas: {feitas}/{total} concluídas
                                            </span>
                                            <span className="flex items-center gap-1 text-[#5ba58c]">
                                                {aberta ? "Fechar" : "Ver etapas e mensagens"}
                                                {aberta ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                            </span>
                                        </div>
                                        <div className="h-2 rounded-full bg-[#e3f1eb] overflow-hidden">
                                            <div
                                                className="h-full bg-[#5ba58c] transition-all"
                                                style={{ width: total ? `${(feitas / total) * 100}%` : "0%" }}
                                            />
                                        </div>
                                        {!aberta && (
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {c.etapas.map((e) => (
                                                    <span
                                                        key={e.id}
                                                        className={`text-[11px] px-2 py-0.5 rounded-full border ${corEtapa(e)}`}
                                                    >
                                                        {e.titulo}: {e.respostaLabel ?? "sem resposta"}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </button>

                                    {aberta && (
                                        <div className="space-y-2 pt-1">
                                            {c.etapas.map((e) => (
                                                <div
                                                    key={e.id}
                                                    className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-[#e0f0ea] p-3"
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm font-semibold text-[#255f4f] flex items-center gap-1.5">
                                                            {e.concluida ? (
                                                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                                            ) : (
                                                                <CircleDashed className="h-4 w-4 text-[#9db4aa]" />
                                                            )}
                                                            {e.titulo}
                                                        </p>
                                                        <p className="text-xs text-[#6b8c7d]">
                                                            {e.respondidoEm
                                                                ? `Respondido em ${fmtDataHora(e.respondidoEm)}`
                                                                : "O paciente ainda não respondeu"}
                                                        </p>
                                                    </div>
                                                    <select
                                                        value={e.resposta ?? ""}
                                                        onChange={(ev) =>
                                                            ev.target.value && responderPeloPaciente(e, ev.target.value)
                                                        }
                                                        className={`h-9 rounded-md border px-2 text-sm ${corEtapa(e)}`}
                                                        title="Marcar resposta (ex.: paciente avisou por telefone)"
                                                    >
                                                        <option value="">Sem resposta</option>
                                                        {e.opcoes.map((o) => (
                                                            <option key={o.id} value={o.id}>
                                                                {o.label}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => removerEtapa(e)}
                                                        className="text-rose-500 hover:text-rose-600 self-end sm:self-auto"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            ))}
                                            <div className="flex gap-2">
                                                <Input
                                                    value={novaEtapa[c.id] ?? ""}
                                                    onChange={(ev) =>
                                                        setNovaEtapa((n) => ({ ...n, [c.id]: ev.target.value }))
                                                    }
                                                    placeholder="Nova etapa (ex.: Levar exames de imagem)"
                                                    onKeyDown={(ev) => {
                                                        if (ev.key === "Enter") {
                                                            ev.preventDefault();
                                                            adicionarEtapa(c);
                                                        }
                                                    }}
                                                />
                                                <Button
                                                    variant="outline"
                                                    onClick={() => adicionarEtapa(c)}
                                                    disabled={!(novaEtapa[c.id] ?? "").trim()}
                                                >
                                                    <Plus className="h-4 w-4 mr-1" /> Adicionar
                                                </Button>
                                            </div>

                                            <div className="pt-3 space-y-2">
                                                <p className="text-sm font-semibold text-[#255f4f]">
                                                    Mensagens automáticas ({c.mensagens.length})
                                                </p>
                                                <MensagensPaciente mensagens={c.mensagens} />
                                            </div>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}
                </TabsContent>
            </Tabs>

            <Dialog open={modalAberto} onOpenChange={setModalAberto}>
                <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-[#255f4f]">
                            {editandoId ? "Editar cirurgia" : "Nova cirurgia"}
                        </DialogTitle>
                        <DialogDescription>
                            {editandoId
                                ? "Se você marcar ou mudar a data, o paciente é avisado no app."
                                : "Ao salvar, o paciente recebe a mensagem de boas-vindas e as etapas (guia, avaliação cardiológica, anestésica e exames)."}
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={salvar} className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Paciente</label>
                            <select
                                value={form.titularId}
                                onChange={(e) => selecionarPaciente(e.target.value)}
                                disabled={!!editandoId}
                                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
                                required
                            >
                                <option value="">Selecione o paciente</option>
                                {pacientes.map((p) => (
                                    <option key={p.titularId} value={p.titularId}>
                                        {p.nome}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Procedimento</label>
                                <Input
                                    value={form.procedimento}
                                    onChange={(e) => setForm((f) => ({ ...f, procedimento: e.target.value }))}
                                    placeholder="Colecistectomia"
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Cirurgião</label>
                                <Input
                                    value={form.cirurgiao}
                                    onChange={(e) => setForm((f) => ({ ...f, cirurgiao: e.target.value }))}
                                    placeholder="Dra. Ana Souza"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Hospital</label>
                                <Input
                                    value={form.hospital}
                                    onChange={(e) => setForm((f) => ({ ...f, hospital: e.target.value }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Data e hora (se já marcada)
                                </label>
                                <Input
                                    type="datetime-local"
                                    value={form.dataHoraLocal}
                                    onChange={(e) => setForm((f) => ({ ...f, dataHoraLocal: e.target.value }))}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Unidade</label>
                            <select
                                value={form.unidadeId}
                                onChange={(e) => setForm((f) => ({ ...f, unidadeId: e.target.value }))}
                                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                            >
                                <option value="">Sem unidade</option>
                                {unidades.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {u.nome}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Orientação de jejum</label>
                            <Input
                                value={form.orientacaoJejum}
                                onChange={(e) => setForm((f) => ({ ...f, orientacaoJejum: e.target.value }))}
                                placeholder="Comer até as 22h da véspera; depois, só água até 2h antes"
                            />
                        </div>

                        {editandoId && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Status</label>
                                <select
                                    value={form.status}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, status: e.target.value as CirurgiaStatus }))
                                    }
                                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                                >
                                    {STATUS_LISTA.map((s) => (
                                        <option key={s} value={s}>
                                            {CIRURGIA_STATUS_LABEL[s]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Observações ao paciente</label>
                            <Textarea
                                value={form.observacoes}
                                onChange={(e) => setForm((f) => ({ ...f, observacoes: e.target.value }))}
                                rows={3}
                            />
                        </div>

                        <div className="flex gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1"
                                onClick={() => setModalAberto(false)}
                            >
                                Cancelar
                            </Button>
                            <Button type="submit" disabled={salvando} className="flex-1 bg-[#5ba58c] text-white">
                                {salvando ? "Salvando..." : "Salvar"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
}
