import { AlertTriangle, Globe, Phone } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import clsx from "clsx";
import { linkTelefone, numeroWhatsapp } from "../services/mpScope";
import type { ContatoClinica } from "../types";

const BOTAO =
    "inline-flex items-center justify-center gap-2 min-h-[44px] rounded-xl px-4 text-sm font-bold transition active:scale-[0.98]";

/** Botões de contato com a clínica, conforme o canal que ela escolheu (telefone, WhatsApp ou ambos). */
export function BotoesContato({
    contato,
    mensagemWhatsapp,
    mostrarSite = true,
    className,
}: {
    contato: ContatoClinica;
    mensagemWhatsapp?: string;
    mostrarSite?: boolean;
    className?: string;
}) {
    const tel = contato.canal !== "whatsapp" ? linkTelefone(contato.telefone) : "";
    const wa = contato.canal !== "telefone" ? numeroWhatsapp(contato.whatsapp) : "";
    const site = mostrarSite ? contato.siteUrl.trim() : "";

    if (!tel && !wa && !site) return null;

    return (
        <div className={clsx("flex flex-col sm:flex-row flex-wrap gap-2", className)}>
            {tel && (
                <a href={tel} className={clsx(BOTAO, "bg-[#255f4f] text-white hover:bg-[#1d4c3f]")}>
                    <Phone className="h-4 w-4" />
                    Ligar para a clínica
                </a>
            )}
            {wa && (
                <a
                    href={`https://wa.me/${wa}${mensagemWhatsapp ? `?text=${encodeURIComponent(mensagemWhatsapp)}` : ""}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={clsx(BOTAO, "bg-[#25D366] text-white hover:bg-[#1fb855]")}
                >
                    <FaWhatsapp className="h-4 w-4" />
                    WhatsApp da clínica
                </a>
            )}
            {site && (
                <a
                    href={/^https?:\/\//i.test(site) ? site : `https://${site}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={clsx(BOTAO, "border border-[#d1e5dc] bg-white text-[#255f4f] hover:bg-[#f4fbf8]")}
                >
                    <Globe className="h-4 w-4" />
                    {contato.nomeClinica || "Site da clínica"}
                </a>
            )}
        </div>
    );
}

/** Orientação imediata quando o paciente marca um sinal de alarme ou responde algo preocupante. */
export function AlertaAlarme({
    contato,
    titulo = "Atenção: procure atendimento",
    mensagem,
}: {
    contato: ContatoClinica | null;
    titulo?: string;
    mensagem?: string;
}) {
    const tel = contato ? linkTelefone(contato.telefone) : "";
    return (
        <div role="alert" className="rounded-3xl border-2 border-rose-300 bg-rose-50 p-5 space-y-3">
            <div className="flex items-start gap-3">
                <AlertTriangle className="h-7 w-7 text-rose-600 shrink-0" />
                <div>
                    <p className="text-lg font-bold text-rose-700">{titulo}</p>
                    <p className="text-sm text-rose-900/80 mt-1 whitespace-pre-line">
                        {mensagem || contato?.alarmeMensagem}
                    </p>
                </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
                <a href="tel:192" className={clsx(BOTAO, "bg-rose-600 text-white hover:bg-rose-700")}>
                    <Phone className="h-4 w-4" />
                    Ligar 192 (SAMU)
                </a>
                {tel && (
                    <a
                        href={tel}
                        className={clsx(BOTAO, "border border-rose-200 bg-white text-rose-700 hover:bg-rose-100")}
                    >
                        <Phone className="h-4 w-4" />
                        Ligar para a clínica
                    </a>
                )}
            </div>
        </div>
    );
}
