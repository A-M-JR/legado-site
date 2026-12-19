import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import {
    ordenarRegua,
    reguaService,
    rotuloQuando,
    type ReguaModeloInput,
} from "../../services/cirurgiasParceiroService";
import type { PerguntaPesquisa, ReguaAcao, ReguaModelo } from "@/modules/medicina-preventiva/types";

const ACAO_LABEL: Record<ReguaAcao, string> = {
    confirmar: "Botão “Li e entendi”",
    impresso: "“Li e entendi” + “Quero impresso”",
    alta: "Pergunta “Já está em casa?”",
    sintomas: "Atalho para registrar sintomas",
    pesquisa: "Pesquisa (perguntas)",
    link: "Abrir um link",
    nenhuma: "Só informativa",
};

const MODELO_VAZIO: ReguaModeloInput = {
    base: "cirurgia",
    dias: 1,
    hora: 10,
    titulo: "",
    texto: "",
    anexoUrl: "",
    acao: "confirmar",
    linkUrl: "",
    perguntas: [],
    ativo: true,
};

const SELECT = "w-full h-10 rounded-md border border-input bg-background px-3 text-sm";

function novoIdPergunta(): string {
    return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function ReguaTab({ erro }: { erro: (err: unknown) => void }) {
    const [modelos, setModelos] = useState<ReguaModelo[]>([]);
    const [loading, setLoading] = useState(true);
    const [modalAberto, setModalAberto] = useState(false);
    const [editandoId, setEditandoId] = useState<string | null>(null);
    const [form, setForm] = useState<ReguaModeloInput>(MODELO_VAZIO);
    const [salvando, setSalvando] = useState(false);
    const [adicionandoPadrao, setAdicionandoPadrao] = useState(false);

    const carregar = useCallback(async () => {
        setLoading(true);
        try {
            setModelos(await reguaService.list());
        } catch (err) {
            erro(err);
        } finally {
            setLoading(false);
        }
    }, [erro]);

    useEffect(() => {
        carregar();
    }, [carregar]);

    function abrir(m?: ReguaModelo) {
        setEditandoId(m?.id ?? null);
        setForm(m ? { ...m, perguntas: m.perguntas.map((p) => ({ ...p })) } : MODELO_VAZIO);
        setModalAberto(true);
    }

    function setPergunta(i: number, p: Partial<PerguntaPesquisa>) {
        setForm((f) => ({
            ...f,
            perguntas: f.perguntas.map((q, j) => (j === i ? { ...q, ...p } : q)),
        }));
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (salvando) return;
        const perguntas = form.perguntas
            .map((p) => ({ ...p, texto: p.texto.trim() }))
            .filter((p) => p.texto)
            .map((p) => (p.tipo === "sim_nao" ? p : { id: p.id, texto: p.texto, tipo: p.tipo }));
        if (!form.titulo.trim()) {
            toast({ title: "Informe o título da mensagem", variant: "destructive" });
            return;
        }
        if (form.acao === "pesquisa" && perguntas.length === 0) {
            toast({ title: "A pesquisa precisa de ao menos uma pergunta", variant: "destructive" });
            return;
        }
        if (form.acao === "link" && !form.linkUrl.trim()) {
            toast({ title: "Informe o link", variant: "destructive" });
            return;
        }
        setSalvando(true);
        try {
            const dados: ReguaModeloInput = {
                ...form,
                titulo: form.titulo.trim(),
                texto: form.texto.trim(),
                anexoUrl: form.anexoUrl.trim(),
                linkUrl: form.linkUrl.trim(),
                perguntas,
            };
            if (editandoId) await reguaService.update(editandoId, dados);
            else await reguaService.create(dados);
            toast({ title: "Mensagem salva", description: "Vale para os próximos envios." });
            setModalAberto(false);
            carregar();
        } catch (err) {
            erro(err);
        } finally {
            setSalvando(false);
        }
    }

    async function alternar(m: ReguaModelo) {
        setModelos((lista) => lista.map((x) => (x.id === m.id ? { ...x, ativo: !m.ativo } : x)));
        try {
            await reguaService.setAtivo(m.id, !m.ativo);
        } catch (err) {
            erro(err);
            carregar();
        }
    }

    async function excluir(m: ReguaModelo) {
        const ok = await confirmDialog({
            title: "Excluir esta mensagem?",
            description: `"${m.titulo}" deixa de ser enviada. O que já foi enviado continua no histórico dos pacientes. Para pausar, prefira desligar.`,
            confirmLabel: "Excluir",
            variant: "destructive",
        });
        if (!ok) return;
        try {
            await reguaService.remove(m.id);
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    async function adicionarPadrao() {
        const ok = await confirmDialog({
            title: "Adicionar as mensagens padrão?",
            description:
                "As 7 mensagens padrão (véspera, dia da cirurgia, orientações, alta, sintomas, pesquisa do D+4 e satisfação) são acrescentadas à lista. As que você já tem continuam.",
            confirmLabel: "Adicionar",
        });
        if (!ok) return;
        setAdicionandoPadrao(true);
        try {
            const n = await reguaService.adicionarPadrao();
            toast({ title: `${n} mensagens adicionadas` });
            carregar();
        } catch (err) {
            erro(err);
        } finally {
            setAdicionandoPadrao(false);
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-sm text-[#6b8c7d] max-w-2xl">
                    Mensagens enviadas sozinhas no app do paciente (com aviso no celular), contadas a partir da
                    data da cirurgia ou da alta. Use <code>{"{paciente}"}</code>, <code>{"{clinica}"}</code>,{" "}
                    <code>{"{procedimento}"}</code>, <code>{"{hospital}"}</code>, <code>{"{data}"}</code>,{" "}
                    <code>{"{hora}"}</code>, <code>{"{jejum}"}</code> e <code>{"{cirurgiao}"}</code>.
                </p>
                <div className="flex gap-2 shrink-0">
                    <Button variant="outline" onClick={adicionarPadrao} disabled={adicionandoPadrao}>
                        {adicionandoPadrao ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                            <Sparkles className="mr-2 h-4 w-4" />
                        )}
                        Modelos padrão
                    </Button>
                    <Button onClick={() => abrir()} className="bg-[#5ba58c] text-white">
                        <Plus className="mr-2 h-4 w-4" /> Nova mensagem
                    </Button>
                </div>
            </div>

            {loading ? (
                <div className="py-12 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[#5ba58c]" />
                </div>
            ) : modelos.length === 0 ? (
                <Card>
                    <CardContent className="py-12 text-center text-sm text-[#6b8c7d]">
                        Nenhuma mensagem automática. Use “Modelos padrão” para começar.
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-2">
                    {ordenarRegua(modelos).map((m) => (
                        <Card key={m.id} className={m.ativo ? "" : "opacity-60"}>
                            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-start gap-3">
                                <span className="shrink-0 w-fit text-xs font-bold text-[#255f4f] bg-[#e3f1eb] rounded-full px-3 py-1">
                                    {rotuloQuando(m)}
                                </span>
                                <div className="flex-1 min-w-0">
                                    <p className="font-semibold text-[#255f4f]">{m.titulo}</p>
                                    <p className="text-xs text-[#6b8c7d] line-clamp-2 whitespace-pre-line">{m.texto}</p>
                                    <p className="text-[11px] text-[#9db4aa] mt-1">
                                        {ACAO_LABEL[m.acao]}
                                        {m.acao === "pesquisa" ? ` · ${m.perguntas.length} pergunta(s)` : ""}
                                        {m.anexoUrl ? " · com anexo" : ""}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <Switch
                                        checked={m.ativo}
                                        onCheckedChange={() => alternar(m)}
                                        aria-label={m.ativo ? "Desligar" : "Ligar"}
                                    />
                                    <Button variant="ghost" size="sm" onClick={() => abrir(m)}>
                                        <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => excluir(m)}
                                        className="text-rose-500 hover:text-rose-600"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <Dialog open={modalAberto} onOpenChange={setModalAberto}>
                <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="text-[#255f4f]">
                            {editandoId ? "Editar mensagem automática" : "Nova mensagem automática"}
                        </DialogTitle>
                        <DialogDescription>
                            Enviada uma vez para cada cirurgia, no dia e hora escolhidos (horário de Brasília).
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={salvar} className="space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Contar a partir</label>
                                <select
                                    value={form.base}
                                    onChange={(e) =>
                                        setForm((f) => ({ ...f, base: e.target.value as ReguaModeloInput["base"] }))
                                    }
                                    className={SELECT}
                                >
                                    <option value="cirurgia">da cirurgia</option>
                                    <option value="alta">da alta</option>
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Dias (−1 = véspera)</label>
                                <Input
                                    type="number"
                                    min={-30}
                                    max={90}
                                    value={form.dias}
                                    onChange={(e) => setForm((f) => ({ ...f, dias: Number(e.target.value) || 0 }))}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">Hora</label>
                                <select
                                    value={form.hora}
                                    onChange={(e) => setForm((f) => ({ ...f, hora: Number(e.target.value) }))}
                                    className={SELECT}
                                >
                                    {Array.from({ length: 24 }, (_, h) => (
                                        <option key={h} value={h}>
                                            {String(h).padStart(2, "0")}:00
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <p className="text-xs text-[#9db4aa] -mt-2">Envio: {rotuloQuando(form)}</p>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Título</label>
                            <Input
                                value={form.titulo}
                                onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
                                placeholder="Sua cirurgia é amanhã"
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Texto</label>
                            <Textarea
                                rows={5}
                                value={form.texto}
                                onChange={(e) => setForm((f) => ({ ...f, texto: e.target.value }))}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">O que o paciente faz</label>
                            <select
                                value={form.acao}
                                onChange={(e) => {
                                    const acao = e.target.value as ReguaAcao;
                                    setForm((f) => ({
                                        ...f,
                                        acao,
                                        perguntas:
                                            acao === "pesquisa" && f.perguntas.length === 0
                                                ? [{ id: novoIdPergunta(), texto: "", tipo: "sim_nao" }]
                                                : f.perguntas,
                                    }));
                                }}
                                className={SELECT}
                            >
                                {(Object.keys(ACAO_LABEL) as ReguaAcao[]).map((a) => (
                                    <option key={a} value={a}>
                                        {ACAO_LABEL[a]}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Anexo (link do PDF ou vídeo de orientações, opcional)
                            </label>
                            <Input
                                value={form.anexoUrl}
                                onChange={(e) => setForm((f) => ({ ...f, anexoUrl: e.target.value }))}
                                placeholder="https://..."
                            />
                        </div>

                        {form.acao === "link" && (
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-[#4f665a]">
                                    Link (ex.: formulário de pesquisa da clínica)
                                </label>
                                <Input
                                    value={form.linkUrl}
                                    onChange={(e) => setForm((f) => ({ ...f, linkUrl: e.target.value }))}
                                    placeholder="https://..."
                                />
                            </div>
                        )}

                        {form.acao === "pesquisa" && (
                            <div className="space-y-2 rounded-xl border border-[#e0f0ea] p-3">
                                <p className="text-xs font-semibold text-[#4f665a]">Perguntas</p>
                                {form.perguntas.map((p, i) => (
                                    <div key={p.id} className="grid grid-cols-1 sm:grid-cols-[1fr_120px_150px_auto] gap-2">
                                        <Input
                                            value={p.texto}
                                            onChange={(e) => setPergunta(i, { texto: e.target.value })}
                                            placeholder="Está conseguindo se alimentar?"
                                        />
                                        <select
                                            value={p.tipo}
                                            onChange={(e) =>
                                                setPergunta(i, { tipo: e.target.value as PerguntaPesquisa["tipo"] })
                                            }
                                            className={SELECT}
                                        >
                                            <option value="sim_nao">Sim / Não</option>
                                            <option value="nota">Nota 0–10</option>
                                            <option value="texto">Texto livre</option>
                                        </select>
                                        {p.tipo === "sim_nao" ? (
                                            <select
                                                value={p.alertaSe ?? ""}
                                                onChange={(e) =>
                                                    setPergunta(i, {
                                                        alertaSe: (e.target.value || undefined) as PerguntaPesquisa["alertaSe"],
                                                    })
                                                }
                                                className={SELECT}
                                                title="Resposta que gera aviso urgente para a equipe"
                                            >
                                                <option value="">Sem alerta</option>
                                                <option value="sim">Alerta se Sim</option>
                                                <option value="nao">Alerta se Não</option>
                                            </select>
                                        ) : (
                                            <span />
                                        )}
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() =>
                                                setForm((f) => ({ ...f, perguntas: f.perguntas.filter((_, j) => j !== i) }))
                                            }
                                            className="text-rose-500"
                                        >
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        setForm((f) => ({
                                            ...f,
                                            perguntas: [...f.perguntas, { id: novoIdPergunta(), texto: "", tipo: "sim_nao" }],
                                        }))
                                    }
                                >
                                    <Plus className="h-4 w-4 mr-1" /> Pergunta
                                </Button>
                                <p className="text-[11px] text-[#9db4aa]">
                                    Resposta com alerta avisa a equipe com urgência e orienta o paciente a procurar
                                    atendimento se piorar.
                                </p>
                            </div>
                        )}

                        <div className="flex gap-2 pt-2">
                            <Button type="button" variant="outline" className="flex-1" onClick={() => setModalAberto(false)}>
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
