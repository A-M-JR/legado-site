import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { configJornadaService, type ConfigJornada } from "../../services/cirurgiasParceiroService";
import { ALARME_MENSAGEM_PADRAO } from "@/modules/medicina-preventiva/services/mpScope";
import type { ContatoCanal } from "@/modules/medicina-preventiva/types";

const CANAIS: { id: ContatoCanal; label: string; desc: string }[] = [
    { id: "telefone", label: "Telefone", desc: "Botão “Ligar para a clínica”. O WhatsApp some do app." },
    { id: "whatsapp", label: "WhatsApp", desc: "Como é hoje: envio dos sintomas pelo WhatsApp da unidade." },
    { id: "ambos", label: "Telefone e WhatsApp", desc: "O paciente escolhe." },
];

export function ConfigJornadaTab({ erro }: { erro: (err: unknown) => void }) {
    const [cfg, setCfg] = useState<ConfigJornada | null>(null);
    const [salvando, setSalvando] = useState(false);

    useEffect(() => {
        configJornadaService.get().then(setCfg).catch(erro);
    }, [erro]);

    async function salvar() {
        if (!cfg || salvando) return;
        setSalvando(true);
        try {
            await configJornadaService.save({
                boasVindas: cfg.boasVindas.trim(),
                contatoCanal: cfg.contatoCanal,
                siteUrl: cfg.siteUrl.trim(),
                alarmeMensagem: cfg.alarmeMensagem.trim(),
            });
            toast({ title: "Configurações salvas" });
        } catch (err) {
            erro(err);
        } finally {
            setSalvando(false);
        }
    }

    if (!cfg) {
        return (
            <div className="py-12 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-[#5ba58c]" />
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="text-base text-[#255f4f]">Mensagem de boas-vindas</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                    <p className="text-xs text-[#6b8c7d]">
                        Enviada no app do paciente assim que a cirurgia é cadastrada. Use{" "}
                        <code>{"{paciente}"}</code>, <code>{"{clinica}"}</code> e <code>{"{procedimento}"}</code>.
                    </p>
                    <Textarea
                        rows={4}
                        value={cfg.boasVindas}
                        onChange={(e) => setCfg({ ...cfg, boasVindas: e.target.value })}
                    />
                </CardContent>
            </Card>

            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="text-base text-[#255f4f]">Como o paciente fala com a clínica</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                    <p className="text-xs text-[#6b8c7d]">
                        Vale para todo o app (tela de sintomas e cirurgia). Os números vêm do cadastro de Unidades.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {CANAIS.map((c) => (
                            <button
                                key={c.id}
                                type="button"
                                onClick={() => setCfg({ ...cfg, contatoCanal: c.id })}
                                className={`text-left rounded-lg border p-3 transition ${
                                    cfg.contatoCanal === c.id
                                        ? "border-[#5ba58c] bg-[#f4fbf8] ring-1 ring-[#5ba58c]"
                                        : "border-slate-200 bg-white"
                                }`}
                            >
                                <p className="text-sm font-semibold text-[#255f4f]">{c.label}</p>
                                <p className="text-xs text-[#6b8c7d] mt-0.5">{c.desc}</p>
                            </button>
                        ))}
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#4f665a]">
                            Site da clínica (botão com o nome da clínica no app, opcional)
                        </label>
                        <Input
                            value={cfg.siteUrl}
                            onChange={(e) => setCfg({ ...cfg, siteUrl: e.target.value })}
                            placeholder="https://www.suaclinica.com.br"
                        />
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="text-base text-[#255f4f]">Orientação para sinal de alarme</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                    <p className="text-xs text-[#6b8c7d]">
                        Mostrada ao paciente quando ele marca um sintoma de alarme (em Cadastro de sintomas). O texto
                        deve ser validado pelo médico responsável.
                    </p>
                    <Textarea
                        rows={3}
                        value={cfg.alarmeMensagem}
                        placeholder={ALARME_MENSAGEM_PADRAO}
                        onChange={(e) => setCfg({ ...cfg, alarmeMensagem: e.target.value })}
                    />
                </CardContent>
            </Card>

            <Button onClick={salvar} disabled={salvando} className="bg-[#5ba58c] text-white">
                {salvando ? "Salvando..." : "Salvar configurações"}
            </Button>
        </div>
    );
}
