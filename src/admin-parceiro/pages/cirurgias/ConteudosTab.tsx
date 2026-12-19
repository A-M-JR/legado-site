import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ExternalLink, FileText, Link2, Loader2, Pencil, PlayCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { conteudosCirurgiaService, type ConteudoInput } from "../../services/cirurgiasParceiroService";
import type { ConteudoCirurgia } from "@/modules/medicina-preventiva/types";

const TIPOS: { id: ConteudoCirurgia["tipo"]; label: string; Icone: typeof PlayCircle }[] = [
    { id: "video", label: "Vídeo", Icone: PlayCircle },
    { id: "pdf", label: "PDF", Icone: FileText },
    { id: "link", label: "Link", Icone: Link2 },
];

const VAZIO: ConteudoInput = {
    tipo: "video",
    titulo: "",
    descricao: "",
    url: "",
    procedimento: "",
    ativo: true,
    ordem: 0,
};

export function ConteudosTab({ erro }: { erro: (err: unknown) => void }) {
    const [itens, setItens] = useState<ConteudoCirurgia[]>([]);
    const [loading, setLoading] = useState(true);
    const [modalAberto, setModalAberto] = useState(false);
    const [editandoId, setEditandoId] = useState<string | null>(null);
    const [form, setForm] = useState<ConteudoInput>(VAZIO);
    const [salvando, setSalvando] = useState(false);

    const carregar = useCallback(async () => {
        setLoading(true);
        try {
            setItens(await conteudosCirurgiaService.list());
        } catch (err) {
            erro(err);
        } finally {
            setLoading(false);
        }
    }, [erro]);

    useEffect(() => {
        carregar();
    }, [carregar]);

    function abrir(c?: ConteudoCirurgia) {
        setEditandoId(c?.id ?? null);
        setForm(c ? { ...c } : { ...VAZIO, ordem: itens.length + 1 });
        setModalAberto(true);
    }

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (salvando) return;
        const url = form.url.trim();
        if (!form.titulo.trim() || !url) {
            toast({ title: "Informe o título e o link", variant: "destructive" });
            return;
        }
        setSalvando(true);
        try {
            const dados: ConteudoInput = {
                ...form,
                titulo: form.titulo.trim(),
                descricao: form.descricao.trim(),
                url: /^https?:\/\//i.test(url) ? url : `https://${url}`,
                procedimento: form.procedimento.trim(),
            };
            if (editandoId) await conteudosCirurgiaService.update(editandoId, dados);
            else await conteudosCirurgiaService.create(dados);
            toast({ title: "Conteúdo salvo" });
            setModalAberto(false);
            carregar();
        } catch (err) {
            erro(err);
        } finally {
            setSalvando(false);
        }
    }

    async function alternar(c: ConteudoCirurgia) {
        try {
            await conteudosCirurgiaService.update(c.id, { ativo: !c.ativo });
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    async function excluir(c: ConteudoCirurgia) {
        const ok = await confirmDialog({
            title: "Excluir este conteúdo?",
            description: `"${c.titulo}" deixa de aparecer para os pacientes.`,
            confirmLabel: "Excluir",
            variant: "destructive",
        });
        if (!ok) return;
        try {
            await conteudosCirurgiaService.remove(c.id);
            carregar();
        } catch (err) {
            erro(err);
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-sm text-[#6b8c7d] max-w-2xl">
                    Vídeos, PDFs e links que aparecem na tela “Minha cirurgia”. Use links do YouTube/Vimeo
                    (pode ser “não listado”) ou de arquivos já publicados.
                </p>
                <Button onClick={() => abrir()} className="bg-[#5ba58c] text-white shrink-0">
                    <Plus className="mr-2 h-4 w-4" /> Novo conteúdo
                </Button>
            </div>

            {loading ? (
                <div className="py-12 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[#5ba58c]" />
                </div>
            ) : itens.length === 0 ? (
                <Card>
                    <CardContent className="py-12 text-center text-sm text-[#6b8c7d]">
                        Nenhum conteúdo cadastrado.
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-2">
                    {itens.map((c) => {
                        const tipo = TIPOS.find((t) => t.id === c.tipo) ?? TIPOS[0];
                        return (
                            <Card key={c.id} className={c.ativo ? "" : "opacity-60"}>
                                <CardContent className="p-4 flex items-start gap-3">
                                    <tipo.Icone className="h-5 w-5 text-[#5ba58c] shrink-0 mt-0.5" />
                                    <div className="flex-1 min-w-0">
                                        <p className="font-semibold text-[#255f4f]">{c.titulo}</p>
                                        {c.descricao && <p className="text-xs text-[#6b8c7d]">{c.descricao}</p>}
                                        <p className="text-[11px] text-[#9db4aa] mt-1">
                                            {tipo.label} ·{" "}
                                            {c.procedimento ? `Só para “${c.procedimento}”` : "Todas as cirurgias"}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <a
                                            href={c.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="p-2 text-[#5ba58c]"
                                            title="Abrir"
                                        >
                                            <ExternalLink className="h-4 w-4" />
                                        </a>
                                        <Switch checked={c.ativo} onCheckedChange={() => alternar(c)} />
                                        <Button variant="ghost" size="sm" onClick={() => abrir(c)}>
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
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}

            <Dialog open={modalAberto} onOpenChange={setModalAberto}>
                <DialogContent className="sm:max-w-[520px]">
                    <DialogHeader>
                        <DialogTitle className="text-[#255f4f]">
                            {editandoId ? "Editar conteúdo" : "Novo conteúdo"}
                        </DialogTitle>
                        <DialogDescription>Aparece para o paciente na tela da cirurgia.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={salvar} className="space-y-4">
                        <div className="grid grid-cols-3 gap-2">
                            {TIPOS.map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setForm((f) => ({ ...f, tipo: t.id }))}
                                    className={`h-10 rounded-md border text-sm font-semibold flex items-center justify-center gap-2 ${
                                        form.tipo === t.id
                                            ? "bg-[#5ba58c] text-white border-[#5ba58c]"
                                            : "bg-white text-[#4f665a]"
                                    }`}
                                >
                                    <t.Icone className="h-4 w-4" />
                                    {t.label}
                                </button>
                            ))}
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Título</label>
                            <Input
                                value={form.titulo}
                                onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
                                placeholder="Como é a cirurgia de vesícula"
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Descrição (opcional)</label>
                            <Input
                                value={form.descricao}
                                onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">Link</label>
                            <Input
                                value={form.url}
                                onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                                placeholder="https://youtu.be/..."
                                required
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-[#4f665a]">
                                Só para o procedimento (opcional)
                            </label>
                            <Input
                                value={form.procedimento}
                                onChange={(e) => setForm((f) => ({ ...f, procedimento: e.target.value }))}
                                placeholder="Em branco = todas as cirurgias. Ex.: colecistectomia"
                            />
                        </div>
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
