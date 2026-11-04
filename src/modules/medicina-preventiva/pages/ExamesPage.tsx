import { useEffect, useRef, useState } from "react";
import {
    FlaskConical,
    Plus,
    Paperclip,
    Loader2,
    Camera,
    Trash2,
    Building2,
    CalendarClock,
    Pencil,
    X,
} from "lucide-react";
import clsx from "clsx";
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
import { toast } from "@/hooks/use-toast";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { removerArquivo, uploadArquivo, validarTipo } from "@/lib/uploadArquivo";
import { MiCard, MiFilterPills } from "@/modules/melhor-idade/components/MiCard";
import { MiPageHeader } from "@/modules/melhor-idade/components/MiPageHeader";
import { MiDatePicker } from "@/modules/melhor-idade/components/MiDatePicker";
import { AnexoGaleria, VisualizadorAnexo, origemDoAnexo } from "../components/ExameAnexos";
import { examesService } from "../services/examesService";
import { getMpScope } from "../services/mpScope";
import { MP_EXAMES_PASTA } from "../lib/storage";
import { fmtData, fmtDataHora } from "../lib/datas";
import type { ExameArquivo, ExameMp, ExameTipo } from "../types";
import { CampoEspecialidade } from "@/components/CampoEspecialidade";

const FILTROS = [
    { id: "todos", label: "Todos" },
    { id: "pendentes", label: "Em aberto" },
    { id: "resultados", label: "Com resultado" },
];

const STATUS_LABEL: Record<ExameMp["status"], string> = {
    solicitado: "Solicitado",
    agendado: "Agendado",
    realizado: "Realizado",
    resultado_disponivel: "Resultado disponível",
    cancelado: "Cancelado",
};

const STATUS_COR: Record<ExameMp["status"], string> = {
    solicitado: "bg-amber-100 text-amber-700",
    agendado: "bg-[#e3f1eb] text-[#255f4f]",
    realizado: "bg-blue-100 text-blue-700",
    resultado_disponivel: "bg-emerald-100 text-emerald-700",
    cancelado: "bg-rose-100 text-rose-700",
};

const TIPO_LABEL: Record<ExameTipo, string> = {
    laboratorial: "Laboratorial",
    imagem: "Imagem",
    outro: "Outro",
};

const FORM_INICIAL = {
    nomeExame: "",
    tipo: "laboratorial" as ExameTipo,
    medicoSolicitante: "",
    especialidade: "",
    laboratorio: "",
    dataSolicitacao: "",
    dataRealizacao: "",
    observacoes: "",
    status: "solicitado" as ExameMp["status"],
    resultadoResumo: "",
};

/** Envia os arquivos para o storage; os que falharem voltam em `falhas` com o motivo. */
async function enviarArquivos(files: File[]) {
    const scope = await getMpScope();
    if (!scope?.titularId) throw new Error("Conta sem paciente vinculado.");

    const enviados: ExameArquivo[] = [];
    const falhas: string[] = [];
    for (const file of files) {
        const erroTipo = validarTipo(file);
        if (erroTipo) {
            falhas.push(`${file.name}: ${erroTipo}`);
            continue;
        }
        try {
            enviados.push(
                await uploadArquivo({ file, titularId: scope.titularId, pasta: MP_EXAMES_PASTA })
            );
        } catch (err) {
            falhas.push(`${file.name}: ${err instanceof Error ? err.message : "falha no envio"}`);
        }
    }
    return { enviados, falhas };
}

/** Upload deu certo mas a gravação no exame falhou: apaga os arquivos para não ficarem órfãos. */
async function descartarEnviados(enviados: ExameArquivo[]) {
    await Promise.all(enviados.map((a) => removerArquivo(a.path).catch(() => undefined)));
}

function avisarFalhas(falhas: string[]) {
    if (!falhas.length) return;
    toast({
        title: "Alguns arquivos não subiram",
        description: falhas.join(" · "),
        variant: "destructive",
    });
}

export default function ExamesPage() {
    const [exames, setExames] = useState<ExameMp[]>([]);
    const [filtro, setFiltro] = useState("todos");
    const [modalNovo, setModalNovo] = useState(false);
    const [form, setForm] = useState(FORM_INICIAL);
    // Exame em edição (null = cadastro novo) e arquivos escolhidos no formulário, enviados ao salvar.
    const [editando, setEditando] = useState<ExameMp | null>(null);
    const [pendentes, setPendentes] = useState<File[]>([]);
    const [salvando, setSalvando] = useState(false);
    // Exames com envio em andamento (um Set: dá para anexar em dois exames ao mesmo tempo).
    const [enviandoIds, setEnviandoIds] = useState<Set<string>>(new Set());
    const [removendoPath, setRemovendoPath] = useState<string | null>(null);
    const [visualizando, setVisualizando] = useState<ExameArquivo | null>(null);
    const [carregando, setCarregando] = useState(true);
    const [erroLista, setErroLista] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
    const formArquivoRef = useRef<HTMLInputElement>(null);
    const formCameraRef = useRef<HTMLInputElement>(null);
    // Exame que pediu o seletor. Não vira "enviando" até chegar arquivo: no iPhone, cancelar o
    // seletor não dispara change e o botão ficava com spinner para sempre.
    const alvoAnexoRef = useRef<string | null>(null);

    function carregar() {
        setCarregando(true);
        setErroLista(false);
        examesService
            .list()
            .then(setExames)
            .catch(() => setErroLista(true))
            .finally(() => setCarregando(false));
    }

    useEffect(() => {
        carregar();
    }, []);

    function marcarEnvio(id: string, ativo: boolean) {
        setEnviandoIds((atual) => {
            const novo = new Set(atual);
            if (ativo) novo.add(id);
            else novo.delete(id);
            return novo;
        });
    }

    const filtrados = exames.filter((e) => {
        if (filtro === "pendentes") return e.status === "solicitado" || e.status === "agendado";
        if (filtro === "resultados")
            return e.status === "resultado_disponivel" || e.arquivos.length > 0;
        return true;
    });

    function abrirNovo() {
        setEditando(null);
        setForm(FORM_INICIAL);
        setPendentes([]);
        setModalNovo(true);
    }

    function abrirEdicao(exame: ExameMp) {
        setEditando(exame);
        setForm({
            nomeExame: exame.nomeExame,
            tipo: exame.tipo,
            medicoSolicitante: exame.medicoSolicitante ?? "",
            especialidade: exame.especialidade ?? "",
            laboratorio: exame.laboratorio ?? "",
            dataSolicitacao: exame.dataSolicitacao ?? "",
            dataRealizacao: exame.dataRealizacao ?? "",
            observacoes: exame.observacoes ?? "",
            status: exame.status,
            resultadoResumo: exame.resultadoResumo ?? "",
        });
        setPendentes([]);
        setModalNovo(true);
    }

    function escolherNoForm(e: React.ChangeEvent<HTMLInputElement>) {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        const invalidos: string[] = [];
        const validos = files.filter((f) => {
            const erro = validarTipo(f);
            if (erro) invalidos.push(`${f.name}: ${erro}`);
            return !erro;
        });
        avisarFalhas(invalidos);
        setPendentes((atual) => [...atual, ...validos]);
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (!form.nomeExame.trim() || salvando) return;

        setSalvando(true);
        let enviados: ExameArquivo[] = [];
        let gravou = false;
        try {
            const resultado = pendentes.length
                ? await enviarArquivos(pendentes)
                : { enviados: [] as ExameArquivo[], falhas: [] as string[] };
            enviados = resultado.enviados;
            const { falhas } = resultado;
            const enviadoEm = new Date().toISOString();
            const novosArquivos = enviados.map((a) => ({
                ...a,
                origem: "paciente" as const,
                enviadoEm,
            }));
            const dados = {
                nomeExame: form.nomeExame.trim(),
                tipo: form.tipo,
                medicoSolicitante: form.medicoSolicitante.trim(),
                especialidade: form.especialidade.trim(),
                laboratorio: form.laboratorio.trim(),
                dataSolicitacao: form.dataSolicitacao,
                dataRealizacao: form.dataRealizacao,
                resultadoResumo: form.resultadoResumo.trim(),
                observacoes: form.observacoes.trim(),
            };

            if (editando) {
                // Exame lançado pela clínica: o paciente só atualiza andamento e resultado.
                const campos =
                    editando.origem === "clinica"
                        ? {
                              dataRealizacao: dados.dataRealizacao,
                              resultadoResumo: dados.resultadoResumo,
                              observacoes: dados.observacoes,
                          }
                        : dados;
                let lista = await examesService.update(editando.id, { ...campos, status: form.status });
                gravou = true;
                // Anexos à parte, somados à lista atual do banco: a do modal pode estar velha
                // (a clínica pode ter mandado um laudo enquanto o modal estava aberto).
                if (enviados.length) {
                    gravou = false;
                    lista = await examesService.anexarVarios(editando.id, enviados);
                    gravou = true;
                }
                aplicarLista(lista);
            } else {
                aplicarLista(
                    await examesService.add({
                        ...dados,
                        status: novosArquivos.length
                            ? "resultado_disponivel"
                            : form.dataRealizacao
                              ? "realizado"
                              : "solicitado",
                        arquivos: novosArquivos,
                    })
                );
                gravou = true;
            }
            avisarFalhas(falhas);
            toast({ title: editando ? "Exame atualizado" : "Exame cadastrado" });
            setForm(FORM_INICIAL);
            setPendentes([]);
            setEditando(null);
            setModalNovo(false);
        } catch (err) {
            // Os arquivos escolhidos continuam em `pendentes` para tentar de novo; os já enviados
            // são apagados para não duplicar nem ficar órfãos no storage.
            if (!gravou && enviados.length) await descartarEnviados(enviados);
            toast({
                title: "Erro ao salvar",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        } finally {
            setSalvando(false);
        }
    }

    /** Lista devolvida depois de gravar; null = gravou, mas recarregar falhou → tenta de novo. */
    function aplicarLista(lista: ExameMp[] | null) {
        if (lista) setExames(lista);
        else carregar();
    }

    function pedirArquivo(exameId: string, camera = false) {
        alvoAnexoRef.current = exameId;
        (camera ? cameraRef : inputRef).current?.click();
    }

    async function anexar(e: React.ChangeEvent<HTMLInputElement>) {
        const files = Array.from(e.target.files ?? []);
        const exameId = alvoAnexoRef.current;
        alvoAnexoRef.current = null;
        e.target.value = "";
        if (!files.length || !exameId) return;

        marcarEnvio(exameId, true);
        let enviados: ExameArquivo[] = [];
        try {
            const resultado = await enviarArquivos(files);
            enviados = resultado.enviados;
            const { falhas } = resultado;
            if (enviados.length) {
                const lista = await examesService.anexarVarios(exameId, enviados);
                enviados = [];
                aplicarLista(lista);
                toast({
                    title:
                        enviados.length === 1
                            ? "Arquivo anexado"
                            : `${enviados.length} arquivos anexados`,
                });
            }
            avisarFalhas(falhas);
        } catch (err) {
            if (enviados.length) await descartarEnviados(enviados);
            toast({
                title: "Erro ao anexar",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        } finally {
            marcarEnvio(exameId, false);
        }
    }

    async function removerAnexo(exameId: string, arquivo: ExameArquivo) {
        const ok = await confirmDialog({
            title: "Remover este arquivo?",
            description: `${arquivo.nome} será apagado do seu exame.`,
            confirmLabel: "Remover",
        });
        if (!ok) return;

        setRemovendoPath(arquivo.path);
        try {
            aplicarLista(await examesService.removerAnexo(exameId, arquivo.path));
            toast({ title: "Arquivo removido" });
        } catch (err) {
            toast({
                title: "Não foi possível remover",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        } finally {
            setRemovendoPath(null);
        }
    }

    async function removerExame(exame: ExameMp) {
        // Apaga o exame e todos os anexos de uma vez, sem volta: pede confirmação.
        const ok = await confirmDialog({
            title: "Remover este exame?",
            description: exame.arquivos.length
                ? `${exame.nomeExame} e ${exame.arquivos.length === 1 ? "o arquivo anexado" : `os ${exame.arquivos.length} arquivos anexados`} serão apagados.`
                : `${exame.nomeExame} será apagado.`,
            confirmLabel: "Remover",
        });
        if (!ok) return;

        try {
            aplicarLista(await examesService.remove(exame.id));
            toast({ title: "Exame removido" });
        } catch (err) {
            toast({
                title: "Não foi possível remover",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        }
    }

    return (
        <div className="space-y-5 sm:space-y-6 pb-28">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <MiPageHeader
                    eyebrow="Exames"
                    title="Exames e laudos"
                    subtitle="Pedidos, agendamentos e resultados — seus e os solicitados pela clínica."
                />
                <Button
                    onClick={abrirNovo}
                    className="hidden sm:flex bg-[#5ba58c] text-white rounded-xl shrink-0"
                >
                    <Plus className="mr-2 h-4 w-4" /> Novo exame
                </Button>
            </div>

            <MiFilterPills options={FILTROS} value={filtro} onChange={setFiltro} />

            <input
                ref={inputRef}
                type="file"
                accept="application/pdf,image/*"
                multiple
                className="hidden"
                onChange={anexar}
            />
            <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={anexar}
            />

            <div className="space-y-2">
                {carregando && exames.length === 0 ? (
                    <MiCard variant="soft" className="p-8 flex justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-[#9db4aa]" />
                    </MiCard>
                ) : erroLista && exames.length === 0 ? (
                    <MiCard variant="soft" className="p-8 text-center space-y-3">
                        <p className="text-sm text-[#6b8c7d]">
                            Não foi possível carregar seus exames. Confira a internet.
                        </p>
                        <Button variant="outline" size="sm" onClick={carregar}>
                            Tentar de novo
                        </Button>
                    </MiCard>
                ) : filtrados.length === 0 ? (
                    <MiCard variant="soft" className="p-8 text-center">
                        <FlaskConical className="h-6 w-6 mx-auto text-[#9db4aa]" />
                        <p className="text-sm text-[#6b8c7d] mt-2">
                            Nenhum exame por aqui ainda.
                        </p>
                    </MiCard>
                ) : (
                    filtrados.map((exame) => (
                        <MiCard key={exame.id} className="p-4">
                            <div className="flex items-start gap-3">
                                <div className="shrink-0 p-3 rounded-xl bg-blue-50 text-blue-600">
                                    <FlaskConical className="h-5 w-5" />
                                </div>

                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <p className="font-bold text-[#255f4f] text-sm sm:text-base">
                                            {exame.nomeExame}
                                        </p>
                                        <span
                                            className={clsx(
                                                "text-[10px] font-bold px-2 py-0.5 rounded-full",
                                                STATUS_COR[exame.status]
                                            )}
                                        >
                                            {STATUS_LABEL[exame.status]}
                                        </span>
                                        {exame.origem === "clinica" && (
                                            <span className="text-[10px] font-bold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">
                                                Pela clínica
                                            </span>
                                        )}
                                    </div>

                                    <p className="text-xs text-[#6b8c7d] mt-0.5">
                                        {TIPO_LABEL[exame.tipo]}
                                        {exame.medicoSolicitante
                                            ? ` · ${exame.medicoSolicitante}`
                                            : ""}
                                    </p>

                                    {exame.laboratorio && (
                                        <p className="text-xs text-[#4f665a] mt-1 flex items-center gap-1.5">
                                            <Building2 className="h-3.5 w-3.5 text-[#9db4aa]" />
                                            {exame.laboratorio}
                                        </p>
                                    )}

                                    {exame.dataHoraAgendada && (
                                        <p className="text-xs text-[#4f665a] mt-0.5 flex items-center gap-1.5">
                                            <CalendarClock className="h-3.5 w-3.5 text-[#9db4aa]" />
                                            {fmtDataHora(exame.dataHoraAgendada)}
                                        </p>
                                    )}

                                    {exame.dataRealizacao && (
                                        <p className="text-[11px] text-[#9db4aa] mt-0.5">
                                            Realizado em {fmtData(exame.dataRealizacao)}
                                        </p>
                                    )}

                                    {exame.resultadoResumo && (
                                        <p className="text-xs text-[#4f665a] mt-1 bg-[#f4fbf8] rounded-lg p-2">
                                            {exame.resultadoResumo}
                                        </p>
                                    )}

                                    {exame.observacoes && (
                                        <p className="text-xs text-[#6b8c7d] mt-1">
                                            {exame.observacoes}
                                        </p>
                                    )}

                                    <AnexoGaleria
                                        arquivos={exame.arquivos}
                                        origemExame={exame.origem}
                                        onAbrir={setVisualizando}
                                        onRemover={(a) => removerAnexo(exame.id, a)}
                                        removendoPath={removendoPath}
                                    />

                                    {exame.arquivos.some(
                                        (a) => origemDoAnexo(a, exame.origem) === "clinica"
                                    ) && (
                                        <p className="text-[11px] text-[#9db4aa] mt-1.5">
                                            Toque no laudo para ver em tela cheia ou baixar.
                                        </p>
                                    )}

                                    <div className="flex items-center gap-3 mt-2 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() => pedirArquivo(exame.id)}
                                            disabled={enviandoIds.has(exame.id)}
                                            className="flex items-center gap-1.5 text-xs font-semibold text-[#5ba58c] hover:underline disabled:opacity-50"
                                        >
                                            {enviandoIds.has(exame.id) ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Paperclip className="h-3.5 w-3.5" />
                                            )}
                                            Anexar laudo ou pedido
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => pedirArquivo(exame.id, true)}
                                            disabled={enviandoIds.has(exame.id)}
                                            className="sm:hidden flex items-center gap-1.5 text-xs font-semibold text-[#5ba58c] hover:underline disabled:opacity-50"
                                        >
                                            <Camera className="h-3.5 w-3.5" />
                                            Tirar foto
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => abrirEdicao(exame)}
                                            className="flex items-center gap-1.5 text-xs font-semibold text-[#5ba58c] hover:underline"
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                            Editar
                                        </button>

                                        {exame.origem === "paciente" && (
                                            <button
                                                type="button"
                                                onClick={() => removerExame(exame)}
                                                className="flex items-center gap-1.5 text-xs font-semibold text-[#9db4aa] hover:text-rose-500 ml-auto"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                Remover
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </MiCard>
                    ))
                )}
            </div>

            <button
                type="button"
                onClick={abrirNovo}
                className="sm:hidden fixed bottom-24 right-4 z-40 h-14 w-14 rounded-full bg-[#5ba58c] text-white shadow-lg flex items-center justify-center"
                aria-label="Novo exame"
            >
                <Plus className="h-6 w-6" />
            </button>

            <Dialog open={modalNovo} onOpenChange={(aberto) => !salvando && setModalNovo(aberto)}>
                <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-[#255f4f]">
                            {editando ? "Editar exame" : "Novo exame"}
                        </DialogTitle>
                        <DialogDescription>
                            {editando?.origem === "clinica"
                                ? "Exame lançado pela clínica: você pode atualizar a situação, o resultado e anexar o laudo."
                                : editando
                                  ? "Atualize os dados, a situação ou anexe o resultado."
                                  : "Cadastre um exame que você fez ou que precisa fazer."}
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={salvar} className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Nome do exame
                            </label>
                            <Input
                                disabled={editando?.origem === "clinica"}
                                value={form.nomeExame}
                                onChange={(e) =>
                                    setForm((f) => ({ ...f, nomeExame: e.target.value }))
                                }
                                placeholder="Ex.: Hemograma completo"
                                required
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Tipo</label>
                                <select
                                    disabled={editando?.origem === "clinica"}
                                    value={form.tipo}
                                    onChange={(e) =>
                                        setForm((f) => ({
                                            ...f,
                                            tipo: e.target.value as ExameTipo,
                                        }))
                                    }
                                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                                >
                                    {(Object.keys(TIPO_LABEL) as ExameTipo[]).map((t) => (
                                        <option key={t} value={t}>
                                            {TIPO_LABEL[t]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Laboratório
                                </label>
                                <Input
                                    disabled={editando?.origem === "clinica"}
                                    value={form.laboratorio}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, laboratorio: e.target.value }))
                                    }
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Médico solicitante
                                </label>
                                <Input
                                    disabled={editando?.origem === "clinica"}
                                    value={form.medicoSolicitante}
                                    onChange={(e) =>
                                        setForm((f) => ({
                                            ...f,
                                            medicoSolicitante: e.target.value,
                                        }))
                                    }
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Especialidade
                                </label>
                                <CampoEspecialidade
                                    disabled={editando?.origem === "clinica"}
                                    value={form.especialidade}
                                    onChange={(especialidade) => setForm((f) => ({ ...f, especialidade }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Data do pedido
                                </label>
                                <MiDatePicker
                                    disabled={editando?.origem === "clinica"}
                                    value={form.dataSolicitacao}
                                    onChange={(iso) =>
                                        setForm((f) => ({ ...f, dataSolicitacao: iso }))
                                    }
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Data em que fez
                                </label>
                                <MiDatePicker
                                    value={form.dataRealizacao}
                                    onChange={(iso) =>
                                        setForm((f) => ({ ...f, dataRealizacao: iso }))
                                    }
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Observações
                            </label>
                            <Textarea
                                value={form.observacoes}
                                onChange={(e) =>
                                    setForm((f) => ({ ...f, observacoes: e.target.value }))
                                }
                                rows={2}
                            />
                        </div>

                        {editando && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Situação
                                </label>
                                <select
                                    value={form.status}
                                    onChange={(e) =>
                                        setForm((f) => ({
                                            ...f,
                                            status: e.target.value as ExameMp["status"],
                                        }))
                                    }
                                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                                >
                                    {(Object.keys(STATUS_LABEL) as ExameMp["status"][]).map((st) => (
                                        <option key={st} value={st}>
                                            {STATUS_LABEL[st]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {editando && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Resumo do resultado
                                </label>
                                <Textarea
                                    value={form.resultadoResumo}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, resultadoResumo: e.target.value }))
                                    }
                                    rows={2}
                                    placeholder="Opcional. Ex.: tudo normal, colesterol um pouco alto…"
                                />
                            </div>
                        )}

                        <div className="rounded-xl border-2 border-dashed border-[#5ba58c] bg-[#f4fbf8] p-3 space-y-2">
                            <p className="text-sm font-bold text-[#255f4f] flex items-center gap-1.5">
                                <Paperclip className="h-4 w-4" />
                                Anexe o pedido ou o resultado
                            </p>
                            <p className="text-xs text-[#4f665a]">
                                PDF ou foto, já aqui. Se preferir, anexe depois pelo botão
                                “Anexar laudo ou pedido” no exame.
                            </p>
                            <div className="flex gap-2 flex-wrap">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => formArquivoRef.current?.click()}
                                >
                                    <Paperclip className="mr-1.5 h-4 w-4" /> Escolher arquivo
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="sm:hidden"
                                    onClick={() => formCameraRef.current?.click()}
                                >
                                    <Camera className="mr-1.5 h-4 w-4" /> Tirar foto
                                </Button>
                            </div>
                            {pendentes.length > 0 && (
                                <ul className="space-y-1">
                                    {pendentes.map((f, i) => (
                                        <li
                                            key={`${f.name}-${i}`}
                                            className="flex items-center gap-2 text-xs text-[#255f4f] bg-white rounded-lg px-2 py-1.5"
                                        >
                                            <span className="flex-1 min-w-0 truncate">{f.name}</span>
                                            <button
                                                type="button"
                                                aria-label={`Tirar ${f.name}`}
                                                onClick={() =>
                                                    setPendentes((atual) =>
                                                        atual.filter((_, j) => j !== i)
                                                    )
                                                }
                                                className="p-1 text-[#9db4aa] hover:text-rose-500"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <input
                                ref={formArquivoRef}
                                type="file"
                                accept="application/pdf,image/*"
                                multiple
                                className="hidden"
                                onChange={escolherNoForm}
                            />
                            <input
                                ref={formCameraRef}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={escolherNoForm}
                            />
                        </div>

                        <div className="flex gap-2 pt-1">
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1"
                                disabled={salvando}
                                onClick={() => setModalNovo(false)}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                disabled={salvando}
                                className="flex-1 bg-[#5ba58c] text-white"
                            >
                                {salvando ? "Salvando..." : "Salvar"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            <VisualizadorAnexo arquivo={visualizando} onClose={() => setVisualizando(null)} />
        </div>
    );
}
