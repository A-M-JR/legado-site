import { useEffect, useRef, useState } from "react";
import {
    Pill,
    Plus,
    Camera,
    Loader2,
    Stethoscope,
    MapPin,
    Clock,
    CalendarX,
    Power,
    Pencil,
    Trash2,
} from "lucide-react";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { uploadImagem } from "@/lib/uploadImage";
import { dataISOParaBR, isDataISOValida } from "@/lib/masks";
import { MiCard } from "@/modules/melhor-idade/components/MiCard";
import { MiPageHeader } from "@/modules/melhor-idade/components/MiPageHeader";
import { MiDatePicker } from "@/modules/melhor-idade/components/MiDatePicker";
import { receitasService } from "../services/receitasService";
import { consultasService } from "../services/consultasService";
import { MP_RECEITAS_FOLDER, MP_STORAGE_BUCKET, isFotoValida } from "../lib/storage";
import { getMpScope } from "../services/mpScope";
import { ImgArquivo, RECEITAS_BUCKET } from "@/lib/arquivoPrivado";
import {
    fmtData,
    fmtDataHora,
    rotuloRelativo,
    isoParaInputLocal,
    inputLocalParaIso,
} from "../lib/datas";
import type { ConsultaMp, ReceitaMp } from "../types";
import { CampoEspecialidade } from "@/components/CampoEspecialidade";

const FREQUENCIA_OPCOES = [
    "1x ao dia",
    "2x ao dia",
    "3x ao dia",
    "De 8/8h",
    "De 12/12h",
    "Semanal",
    "Outro",
] as const;

const STATUS_LABEL: Record<ConsultaMp["status"], string> = {
    agendada: "Agendada",
    confirmada: "Confirmada",
    realizada: "Realizada",
    cancelada: "Cancelada",
    faltou: "Faltou",
};

const STATUS_COR: Record<ConsultaMp["status"], string> = {
    agendada: "bg-[#e3f1eb] text-[#255f4f]",
    confirmada: "bg-emerald-100 text-emerald-700",
    realizada: "bg-slate-100 text-slate-600",
    cancelada: "bg-rose-100 text-rose-700",
    faltou: "bg-amber-100 text-amber-700",
};

const FORM_INICIAL = {
    medicamento: "",
    dosagem: "",
    frequencia: "",
    frequenciaOutro: "",
    inicio: "",
    validade: "",
    medico: "",
    especialidade: "",
    fotoUrl: "",
    observacoes: "",
};

const TIPO_CONSULTA_OPCOES: { id: ConsultaMp["tipo"]; label: string }[] = [
    { id: "presencial", label: "Presencial" },
    { id: "online", label: "Online" },
    { id: "retorno", label: "Retorno" },
    { id: "exame", label: "Exame" },
];

const CONSULTA_FORM_INICIAL = {
    dataHora: "",
    profissional: "",
    especialidade: "",
    local: "",
    tipo: "presencial" as ConsultaMp["tipo"],
    observacoes: "",
};

const HORAS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTOS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/** Minutos de 5 em 5, mantendo um valor antigo fora da grade (ex.: 14:18 de uma consulta já salva). */
function minutosCom(atual: string): string[] {
    return atual && !MINUTOS.includes(atual) ? [...MINUTOS, atual].sort() : MINUTOS;
}

/** Troca hora e/ou minuto de "yyyy-MM-ddTHH:mm"; sem data escolhida ainda, usa hoje. */
function trocarHora(dataHora: string, hora: string | null, minuto: string | null): string {
    const hoje = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const data = dataHora.slice(0, 10) || `${hoje.getFullYear()}-${pad(hoje.getMonth() + 1)}-${pad(hoje.getDate())}`;
    const h = hora ?? (dataHora.slice(11, 13) || "09");
    const m = minuto ?? (dataHora.slice(14, 16) || "00");
    return `${data}T${h}:${m}`;
}

export default function ReceitasConsultasPage() {
    const [receitas, setReceitas] = useState<ReceitaMp[]>([]);
    const [consultas, setConsultas] = useState<ConsultaMp[]>([]);
    const [modalReceita, setModalReceita] = useState(false);
    const [editandoId, setEditandoId] = useState<string | null>(null);
    const [form, setForm] = useState(FORM_INICIAL);
    const [enviandoFoto, setEnviandoFoto] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const [fotoAmpliada, setFotoAmpliada] = useState<string | null>(null);

    const [modalConsulta, setModalConsulta] = useState(false);
    const [editandoConsultaId, setEditandoConsultaId] = useState<string | null>(null);
    const [formConsulta, setFormConsulta] = useState(CONSULTA_FORM_INICIAL);
    const [salvandoConsulta, setSalvandoConsulta] = useState(false);

    const [carregando, setCarregando] = useState(true);
    const [erroLista, setErroLista] = useState(false);
    // Muda a cada abertura/fechamento do modal: upload de foto que termina depois disso é descartado
    // (antes, a foto podia cair na receita aberta em seguida).
    const uploadIdRef = useRef(0);

    function carregar() {
        setCarregando(true);
        setErroLista(false);
        Promise.all([receitasService.list(), consultasService.list()])
            .then(([r, c]) => {
                setReceitas(r);
                setConsultas(c);
            })
            .catch(() => setErroLista(true))
            .finally(() => setCarregando(false));
    }

    useEffect(() => {
        carregar();
    }, []);

    /** null = gravou, mas recarregar falhou: tenta recarregar tudo. */
    function aplicarReceitas(lista: ReceitaMp[] | null) {
        if (lista) setReceitas(lista);
        else carregar();
    }

    function aplicarConsultas(lista: ConsultaMp[] | null) {
        if (lista) setConsultas(lista);
        else carregar();
    }

    const temDadosManuais =
        !!editandoId &&
        [form.medicamento, form.dosagem, form.frequencia, form.inicio, form.validade, form.medico, form.especialidade].some(Boolean);

    const ativas = receitas.filter((r) => r.ativa);
    const inativas = receitas.filter((r) => !r.ativa);
    const futuras = consultasService.futuras(consultas);
    const passadas = consultasService.passadas(consultas);

    function abrirNova() {
        uploadIdRef.current++;
        setEnviandoFoto(false);
        setEditandoId(null);
        setForm(FORM_INICIAL);
        setModalReceita(true);
    }

    function abrirEdicao(r: ReceitaMp) {
        const preset = FREQUENCIA_OPCOES.includes(
            r.frequencia as (typeof FREQUENCIA_OPCOES)[number]
        );
        uploadIdRef.current++;
        setEnviandoFoto(false);
        setEditandoId(r.id);
        setForm({
            medicamento: r.medicamento,
            dosagem: r.dosagem,
            frequencia: preset ? r.frequencia : r.frequencia ? "Outro" : "",
            frequenciaOutro: preset ? "" : r.frequencia,
            inicio: r.inicio ? r.inicio.slice(0, 10) : "",
            validade: r.validade ? r.validade.slice(0, 10) : "",
            medico: r.medico,
            especialidade: r.especialidade,
            fotoUrl: isFotoValida(r.fotoUrl) ? r.fotoUrl! : "",
            observacoes: r.observacoes,
        });
        setModalReceita(true);
    }

    async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = "";

        const meuUpload = ++uploadIdRef.current;
        setEnviandoFoto(true);
        let motivo = "";
        // Foto de receita vai para o bucket privado (LGPD): o banco guarda o caminho e a tela
        // gera URL assinada. Conta sem titular não passa nas regras do bucket e segue no público.
        const titularId = (await getMpScope().catch(() => null))?.titularId;
        const url = await uploadImagem({
            file,
            ...(titularId
                ? { folder: `${titularId}/receitas-mp`, bucket: RECEITAS_BUCKET, devolverCaminho: true }
                : { folder: MP_RECEITAS_FOLDER, bucket: MP_STORAGE_BUCKET }),
            // Receita precisa ser legível na foto ampliada (512px, o padrão de avatar, ficava ilegível).
            maxWidthOrHeight: 1600,
            maxSizeMB: 1.5,
            onErro: (m) => (motivo = m),
        });
        if (meuUpload !== uploadIdRef.current) return; // modal fechado ou outra receita aberta
        setEnviandoFoto(false);

        if (!url) {
            toast({
                title: "Erro no upload",
                description: motivo || "Não foi possível enviar a foto da receita.",
                variant: "destructive",
            });
            return;
        }
        setForm((f) => ({ ...f, fotoUrl: url }));
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (salvando || enviandoFoto) return;
        if (!isFotoValida(form.fotoUrl) && !form.medicamento.trim()) {
            toast({
                title: "Adicione a foto da receita",
                description: "Toque em \"Tirar ou escolher foto da receita\".",
                variant: "destructive",
            });
            return;
        }

        for (const [label, valor] of [
            ["Início", form.inicio],
            ["Validade", form.validade],
        ] as const) {
            if (valor && !isDataISOValida(valor)) {
                toast({
                    title: `${label} inválida`,
                    description: "Escolha uma data no calendário.",
                    variant: "destructive",
                });
                return;
            }
        }

        const frequencia =
            form.frequencia === "Outro" ? form.frequenciaOutro.trim() : form.frequencia.trim();

        setSalvando(true);
        try {
            const original = editandoId ? receitas.find((r) => r.id === editandoId) : undefined;
            const payload = {
                medicamento: form.medicamento.trim(),
                dosagem: form.dosagem.trim(),
                frequencia,
                inicio: form.inicio,
                validade: form.validade,
                medico: form.medico.trim(),
                especialidade: form.especialidade.trim(),
                // Na edição, só mexe na data da consulta se o início mudou (receitas antigas têm essa
                // data em campo próprio, que antes era apagado ao editar qualquer coisa).
                dataConsulta:
                    original && form.inicio === (original.inicio ? original.inicio.slice(0, 10) : "")
                        ? original.dataConsulta
                        : form.inicio
                          ? dataISOParaBR(form.inicio)
                          : "",
                fotoUrl: isFotoValida(form.fotoUrl) ? form.fotoUrl : undefined,
                // Editar não reativa uma receita arquivada.
                ativa: original ? original.ativa : true,
                observacoes: form.observacoes.trim(),
            };

            aplicarReceitas(
                editandoId
                    ? await receitasService.update(editandoId, payload)
                    : await receitasService.add(payload)
            );

            setModalReceita(false);
            setForm(FORM_INICIAL);
            setEditandoId(null);
            toast({ title: editandoId ? "Receita atualizada" : "Receita salva" });
        } catch (err) {
            toast({
                title: "Erro ao salvar",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        } finally {
            setSalvando(false);
        }
    }

    async function alternarAtiva(r: ReceitaMp) {
        try {
            aplicarReceitas(await receitasService.setAtiva(r.id, !r.ativa));
            toast({ title: r.ativa ? "Receita arquivada" : "Receita reativada" });
        } catch (err) {
            toast({
                title: "Erro",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        }
    }

    function abrirNovaConsulta() {
        setEditandoConsultaId(null);
        setFormConsulta(CONSULTA_FORM_INICIAL);
        setModalConsulta(true);
    }

    function abrirEdicaoConsulta(c: ConsultaMp) {
        setEditandoConsultaId(c.id);
        setFormConsulta({
            dataHora: isoParaInputLocal(c.dataHora),
            profissional: c.profissional,
            especialidade: c.especialidade,
            local: c.local,
            tipo: c.tipo,
            observacoes: c.observacoes,
        });
        setModalConsulta(true);
    }

    async function salvarConsulta(e: React.FormEvent) {
        e.preventDefault();
        if (salvandoConsulta) return;
        if (!formConsulta.dataHora) {
            toast({
                title: "Informe a data e a hora",
                description: "Escolha quando será a consulta.",
                variant: "destructive",
            });
            return;
        }

        setSalvandoConsulta(true);
        try {
            const payload = {
                dataHora: inputLocalParaIso(formConsulta.dataHora),
                profissional: formConsulta.profissional.trim(),
                especialidade: formConsulta.especialidade.trim(),
                local: formConsulta.local.trim(),
                tipo: formConsulta.tipo,
                observacoes: formConsulta.observacoes.trim(),
            };

            aplicarConsultas(
                editandoConsultaId
                    ? await consultasService.update(editandoConsultaId, payload)
                    : await consultasService.add(payload)
            );

            setModalConsulta(false);
            setFormConsulta(CONSULTA_FORM_INICIAL);
            setEditandoConsultaId(null);
            toast({ title: editandoConsultaId ? "Consulta atualizada" : "Consulta agendada" });
        } catch (err) {
            toast({
                title: "Erro ao salvar",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        } finally {
            setSalvandoConsulta(false);
        }
    }

    async function removerConsulta(c: ConsultaMp) {
        if (!window.confirm("Remover esta consulta?")) return;
        try {
            aplicarConsultas(await consultasService.remove(c.id));
            toast({ title: "Consulta removida" });
        } catch (err) {
            toast({
                title: "Erro",
                description: err instanceof Error ? err.message : "Tente novamente.",
                variant: "destructive",
            });
        }
    }

    function renderReceita(r: ReceitaMp) {
        return (
            <MiCard key={r.id} className="p-4">
                <div className="flex items-start gap-3">
                    {r.fotoUrl ? (
                        <button
                            type="button"
                            onClick={() => setFotoAmpliada(r.fotoUrl!)}
                            className="shrink-0"
                        >
                            <ImgArquivo
                                valor={r.fotoUrl}
                                alt={r.medicamento ? `Receita de ${r.medicamento}` : "Foto da receita"}
                                className="h-14 w-14 rounded-xl object-cover border border-[#e6efe9]"
                            />
                        </button>
                    ) : (
                        <div className="shrink-0 p-3 rounded-xl bg-blue-50 text-blue-600">
                            <Pill className="h-5 w-5" />
                        </div>
                    )}

                    <div className="flex-1 min-w-0">
                        <p
                            className={clsx(
                                "font-bold text-sm sm:text-base",
                                r.ativa ? "text-[#255f4f]" : "text-[#9db4aa]"
                            )}
                        >
                            {r.medicamento || "Receita"}
                        </p>
                        {!r.medicamento && r.criadoEm && (
                            <p className="text-xs text-[#6b8c7d] mt-0.5">Guardada em {fmtData(r.criadoEm)}</p>
                        )}
                        <p className="text-xs text-[#6b8c7d] mt-0.5">
                            {[r.dosagem, r.frequencia].filter(Boolean).join(" · ")}
                        </p>
                        {(r.medico || r.especialidade) && (
                            <p className="text-xs text-[#9db4aa] mt-0.5">
                                {[r.medico, r.especialidade].filter(Boolean).join(" · ")}
                            </p>
                        )}
                        {r.validade && (
                            <p className="text-[11px] text-[#9db4aa] mt-1">
                                Validade: {fmtData(r.validade)}
                            </p>
                        )}
                        {r.observacoes && (
                            <p className="text-xs text-[#6b8c7d] mt-1">{r.observacoes}</p>
                        )}
                    </div>

                    <div className="flex flex-col gap-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => abrirEdicao(r)}
                            className="p-2 rounded-lg text-[#9db4aa] hover:text-[#5ba58c] hover:bg-[#f4fbf8]"
                            aria-label="Editar receita"
                        >
                            <Pencil className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => alternarAtiva(r)}
                            className="p-2 rounded-lg text-[#9db4aa] hover:text-amber-600 hover:bg-amber-50"
                            aria-label={r.ativa ? "Arquivar receita" : "Reativar receita"}
                        >
                            <Power className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            </MiCard>
        );
    }

    function renderConsulta(c: ConsultaMp, futura: boolean) {
        return (
            <MiCard key={c.id} className="p-4" variant={futura ? "accent" : "default"}>
                <div className="flex items-start gap-3">
                    <div className="shrink-0 p-3 rounded-xl bg-white text-[#5ba58c] shadow-sm">
                        <Stethoscope className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-[#255f4f] text-sm sm:text-base">
                                {c.profissional || "Consulta"}
                            </p>
                            <span
                                className={clsx(
                                    "text-[10px] font-bold px-2 py-0.5 rounded-full",
                                    STATUS_COR[c.status]
                                )}
                            >
                                {STATUS_LABEL[c.status]}
                            </span>
                            {futura && (
                                <span className="text-[10px] font-bold text-white bg-[#5ba58c] px-2 py-0.5 rounded-full">
                                    {rotuloRelativo(c.dataHora)}
                                </span>
                            )}
                            <span
                                className={clsx(
                                    "text-[10px] font-bold px-2 py-0.5 rounded-full",
                                    c.origem === "paciente"
                                        ? "bg-indigo-100 text-indigo-700"
                                        : "bg-slate-100 text-slate-600"
                                )}
                            >
                                {c.origem === "paciente" ? "Marcada por você" : "Agendada pela clínica"}
                            </span>
                        </div>
                        {c.especialidade && (
                            <p className="text-xs text-[#6b8c7d] mt-0.5">{c.especialidade}</p>
                        )}
                        <p className="text-xs text-[#4f665a] mt-1 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-[#9db4aa]" />
                            {fmtDataHora(c.dataHora)}
                        </p>
                        {c.local && (
                            <p className="text-xs text-[#4f665a] mt-0.5 flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5 text-[#9db4aa]" />
                                {c.local}
                            </p>
                        )}
                        {c.observacoes && (
                            <p className="text-xs text-[#6b8c7d] mt-1">{c.observacoes}</p>
                        )}

                        {c.origem === "paciente" && (
                            <div className="flex items-center gap-3 mt-2">
                                <button
                                    type="button"
                                    onClick={() => abrirEdicaoConsulta(c)}
                                    className="flex items-center gap-1.5 text-xs font-semibold text-[#5ba58c] hover:underline"
                                >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Editar
                                </button>
                                <button
                                    type="button"
                                    onClick={() => removerConsulta(c)}
                                    className="flex items-center gap-1.5 text-xs font-semibold text-rose-500 hover:underline"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Remover
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </MiCard>
        );
    }

    return (
        <div className="space-y-5 sm:space-y-6 pb-28">
            <MiPageHeader
                eyebrow="Acompanhamento"
                title="Receitas e consultas"
                subtitle="Suas receitas em um lugar só e a agenda que a clínica marcou para você."
            />

            {carregando && receitas.length === 0 && consultas.length === 0 && (
                <MiCard variant="soft" className="p-6 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[#9db4aa]" />
                </MiCard>
            )}
            {erroLista && !carregando && (
                <MiCard variant="soft" className="p-6 text-center space-y-3">
                    <p className="text-sm text-[#6b8c7d]">
                        Não foi possível carregar suas receitas e consultas. Confira a internet.
                    </p>
                    <Button variant="outline" size="sm" onClick={carregar}>
                        Tentar de novo
                    </Button>
                </MiCard>
            )}

            <Tabs defaultValue="consultas">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="consultas">Consultas</TabsTrigger>
                    <TabsTrigger value="receitas">Receitas</TabsTrigger>
                </TabsList>

                <TabsContent value="consultas" className="space-y-5 mt-4">
                    <MiCard variant="soft" className="p-3">
                        <p className="text-xs text-[#6b8c7d] text-center">
                            A clínica agenda consultas para você, e você também pode marcar as suas.
                            Todas aparecem aqui e para a equipe.
                        </p>
                    </MiCard>

                    <div className="flex justify-end">
                        <Button
                            onClick={abrirNovaConsulta}
                            className="bg-[#5ba58c] text-white rounded-xl"
                            size="sm"
                        >
                            <Plus className="mr-2 h-4 w-4" /> Nova consulta
                        </Button>
                    </div>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-[#255f4f]">Próximas</h2>
                        {futuras.length === 0 && (carregando || erroLista) ? null : futuras.length === 0 ? (
                            <MiCard variant="soft" className="p-6 text-center">
                                <CalendarX className="h-6 w-6 mx-auto text-[#9db4aa]" />
                                <p className="text-sm text-[#6b8c7d] mt-2">
                                    Nenhuma consulta agendada no momento.
                                </p>
                            </MiCard>
                        ) : (
                            <div className="space-y-2">
                                {futuras.map((c) => renderConsulta(c, true))}
                            </div>
                        )}
                    </section>

                    {passadas.length > 0 && (
                        <section className="space-y-2">
                            <h2 className="text-base font-bold text-[#255f4f]">Histórico</h2>
                            <div className="space-y-2">
                                {passadas.map((c) => renderConsulta(c, false))}
                            </div>
                        </section>
                    )}
                </TabsContent>

                <TabsContent value="receitas" className="space-y-5 mt-4">
                    <div className="flex justify-end">
                        <Button
                            onClick={abrirNova}
                            className="bg-[#5ba58c] text-white rounded-xl"
                            size="sm"
                        >
                            <Plus className="mr-2 h-4 w-4" /> Nova receita
                        </Button>
                    </div>

                    {receitas.length === 0 && (carregando || erroLista) ? null : ativas.length === 0 && inativas.length === 0 ? (
                        <MiCard variant="soft" className="p-8 text-center">
                            <p className="text-sm text-[#6b8c7d]">
                                Nenhuma receita cadastrada. Tire uma foto da receita e guarde aqui.
                            </p>
                        </MiCard>
                    ) : (
                        <>
                            <div className="space-y-2">{ativas.map(renderReceita)}</div>
                            {inativas.length > 0 && (
                                <section className="space-y-2">
                                    <h2 className="text-sm font-bold text-[#9db4aa] uppercase tracking-wide">
                                        Arquivadas
                                    </h2>
                                    <div className="space-y-2">{inativas.map(renderReceita)}</div>
                                </section>
                            )}
                        </>
                    )}
                </TabsContent>
            </Tabs>

            <Dialog
                open={modalReceita}
                onOpenChange={(aberto) => {
                    if (salvando) return;
                    if (!aberto) {
                        uploadIdRef.current++; // descarta upload de foto em andamento
                        setEnviandoFoto(false);
                    }
                    setModalReceita(aberto);
                }}
            >
                <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-[#255f4f]">
                            {editandoId ? "Editar receita" : "Nova receita"}
                        </DialogTitle>
                        <DialogDescription>
                            Tire uma foto da receita e guarde aqui.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={salvar} className="space-y-4">

                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Foto da receita
                            </label>
                            <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#9fd0bd] bg-[#f4faf7] px-4 py-6 text-center text-[#255f4f]">
                                {form.fotoUrl ? (
                                    <ImgArquivo
                                        valor={form.fotoUrl}
                                        alt="Prévia da receita"
                                        className="max-h-48 rounded-xl object-contain border border-[#e6efe9]"
                                    />
                                ) : enviandoFoto ? (
                                    <Loader2 className="h-8 w-8 animate-spin text-[#5ba58c]" />
                                ) : (
                                    <Camera className="h-8 w-8 text-[#5ba58c]" />
                                )}
                                <span className="text-sm font-bold">
                                    {enviandoFoto ? "Enviando..." : form.fotoUrl ? "Trocar foto" : "Tirar ou escolher foto da receita"}
                                </span>
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleUpload}
                                />
                            </label>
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


                        {/* Por enquanto só a foto (a leitura automática da receita virá depois). Receitas antigas
                            com dados digitados continuam mostrando esses campos ao editar. */}
                        {temDadosManuais && (
                            <div className="space-y-4 rounded-2xl border border-[#e6efe9] p-3">

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Medicamento
                            </label>
                            <Input
                                value={form.medicamento}
                                onChange={(e) =>
                                    setForm((f) => ({ ...f, medicamento: e.target.value }))
                                }
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Dosagem
                                </label>
                                <Input
                                    value={form.dosagem}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, dosagem: e.target.value }))
                                    }
                                    placeholder="Ex.: 50 mg"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Frequência
                                </label>
                                <select
                                    value={form.frequencia}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, frequencia: e.target.value }))
                                    }
                                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                                >
                                    <option value="">Selecione</option>
                                    {FREQUENCIA_OPCOES.map((f) => (
                                        <option key={f} value={f}>
                                            {f}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {form.frequencia === "Outro" && (
                            <Input
                                value={form.frequenciaOutro}
                                onChange={(e) =>
                                    setForm((f) => ({ ...f, frequenciaOutro: e.target.value }))
                                }
                                placeholder="Descreva a frequência"
                            />
                        )}

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Início
                                </label>
                                <MiDatePicker
                                    value={form.inicio}
                                    onChange={(iso) => setForm((f) => ({ ...f, inicio: iso }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Validade
                                </label>
                                <MiDatePicker
                                    value={form.validade}
                                    onChange={(iso) => setForm((f) => ({ ...f, validade: iso }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Médico
                                </label>
                                <Input
                                    value={form.medico}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, medico: e.target.value }))
                                    }
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Especialidade
                                </label>
                                <CampoEspecialidade
                                    value={form.especialidade}
                                    onChange={(especialidade) => setForm((f) => ({ ...f, especialidade }))}
                                />
                            </div>
                        </div>

                            </div>
                        )}

                        <div className="flex gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1"
                                disabled={salvando}
                                onClick={() => {
                                    uploadIdRef.current++;
                                    setEnviandoFoto(false);
                                    setModalReceita(false);
                                }}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                disabled={salvando || enviandoFoto}
                                className="flex-1 bg-[#5ba58c] text-white"
                            >
                                {salvando ? "Salvando..." : "Salvar"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={modalConsulta} onOpenChange={setModalConsulta}>
                <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-[#255f4f]">
                            {editandoConsultaId ? "Editar consulta" : "Nova consulta"}
                        </DialogTitle>
                        <DialogDescription>
                            Marque uma consulta. A clínica também acompanha pela agenda.
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={salvarConsulta} className="space-y-4">
                        {/* Data e hora separadas: o datetime-local do navegador no computador não tem botão de
                            confirmar e as pessoas ficavam presas no calendário. */}
                        <div className="grid grid-cols-[1fr_auto] gap-3 items-start">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Data</label>
                                <MiDatePicker
                                    value={formConsulta.dataHora.slice(0, 10)}
                                    onChange={(iso) =>
                                        setFormConsulta((f) => ({
                                            ...f,
                                            dataHora: iso ? `${iso}T${f.dataHora.slice(11, 16) || "09:00"}` : "",
                                        }))
                                    }
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Hora</label>
                                <div className="flex items-center gap-1">
                                    <select
                                        aria-label="Hora"
                                        value={formConsulta.dataHora.slice(11, 13) || "09"}
                                        onChange={(e) =>
                                            setFormConsulta((f) => ({ ...f, dataHora: trocarHora(f.dataHora, e.target.value, null) }))
                                        }
                                        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                                    >
                                        {HORAS.map((h) => (
                                            <option key={h} value={h}>
                                                {h}
                                            </option>
                                        ))}
                                    </select>
                                    <span className="font-bold text-[#4f665a]">:</span>
                                    <select
                                        aria-label="Minutos"
                                        value={formConsulta.dataHora.slice(14, 16) || "00"}
                                        onChange={(e) =>
                                            setFormConsulta((f) => ({ ...f, dataHora: trocarHora(f.dataHora, null, e.target.value) }))
                                        }
                                        className="h-10 rounded-md border border-input bg-background px-2 text-sm"
                                    >
                                        {minutosCom(formConsulta.dataHora.slice(14, 16)).map((m) => (
                                            <option key={m} value={m}>
                                                {m}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Profissional
                                </label>
                                <Input
                                    value={formConsulta.profissional}
                                    onChange={(e) =>
                                        setFormConsulta((f) => ({
                                            ...f,
                                            profissional: e.target.value,
                                        }))
                                    }
                                    placeholder="Dr(a). ..."
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Especialidade
                                </label>
                                <CampoEspecialidade
                                    value={formConsulta.especialidade}
                                    onChange={(especialidade) => setFormConsulta((f) => ({ ...f, especialidade }))}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Local</label>
                                <Input
                                    value={formConsulta.local}
                                    onChange={(e) =>
                                        setFormConsulta((f) => ({ ...f, local: e.target.value }))
                                    }
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Tipo</label>
                                <select
                                    value={formConsulta.tipo}
                                    onChange={(e) =>
                                        setFormConsulta((f) => ({
                                            ...f,
                                            tipo: e.target.value as ConsultaMp["tipo"],
                                        }))
                                    }
                                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                                >
                                    {TIPO_CONSULTA_OPCOES.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Observações
                            </label>
                            <Textarea
                                value={formConsulta.observacoes}
                                onChange={(e) =>
                                    setFormConsulta((f) => ({ ...f, observacoes: e.target.value }))
                                }
                                rows={2}
                            />
                        </div>

                        <div className="flex gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                className="flex-1"
                                onClick={() => setModalConsulta(false)}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="submit"
                                disabled={salvandoConsulta}
                                className="flex-1 bg-[#5ba58c] text-white"
                            >
                                {salvandoConsulta ? "Salvando..." : "Salvar"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog open={!!fotoAmpliada} onOpenChange={() => setFotoAmpliada(null)}>
                <DialogContent className="sm:max-w-[640px] p-2">
                    <DialogHeader className="sr-only">
                        <DialogTitle>Foto da receita</DialogTitle>
                        <DialogDescription>Imagem ampliada</DialogDescription>
                    </DialogHeader>
                    {fotoAmpliada && (
                        <ImgArquivo
                            valor={fotoAmpliada}
                            alt="Receita ampliada"
                            className="w-full rounded-xl"
                        />
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}
