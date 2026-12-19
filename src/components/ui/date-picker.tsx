import * as React from "react";
import { CalendarDays } from "lucide-react";

import { cn } from "@/lib/utils";
import { dataISOParaBR, formatDataLonga, maskDataBR } from "@/lib/masks";
import { HORAS, juntarDataHora, lerDataDigitada, minutosCom, partesDataHora } from "@/lib/dataHora";

/**
 * md: campos do painel (h-10). lg: telas do paciente/idoso (h-14, letra grande).
 * livre: sem estilo próprio, para usar com uma classe da casa (ex.: legado-input).
 */
type Tamanho = "md" | "lg" | "livre";

type DatePickerProps = {
    /** Data em ISO "aaaa-mm-dd" ou vazio. É o formato salvo no banco (migration 028). */
    value: string;
    onChange: (iso: string) => void;
    min?: string;
    max?: string;
    disabled?: boolean;
    required?: boolean;
    id?: string;
    "aria-label"?: string;
    tamanho?: Tamanho;
    /** Mostra a data por extenso embaixo ("20 de agosto de 2026"). */
    extenso?: boolean;
    className?: string;
    inputClassName?: string;
};

const ESTILO_CAMPO: Record<Tamanho, string> = {
    md: "h-10 rounded-md border border-input bg-background px-3 text-sm",
    lg: "h-14 rounded-xl border border-[#d1e5dc] bg-white px-4 text-lg font-semibold text-[#255f4f] focus-visible:ring-2 focus-visible:ring-[#5ba58c]",
    livre: "",
};

/**
 * Campo de data único do sistema: digita-se dd/mm/aaaa (com máscara) ou escolhe-se no calendário
 * do aparelho pelo botão. Trabalha só com o texto "aaaa-mm-dd", sem new Date(): não desloca o dia
 * por fuso.
 */
export function DatePicker({
    value,
    onChange,
    min,
    max,
    disabled = false,
    required = false,
    id,
    "aria-label": ariaLabel,
    tamanho = "md",
    extenso = false,
    className,
    inputClassName,
}: DatePickerProps) {
    const inputRef = React.useRef<HTMLInputElement>(null);
    const nativoRef = React.useRef<HTMLInputElement>(null);
    const [texto, setTexto] = React.useState(() => dataISOParaBR(value));
    const [tocado, setTocado] = React.useState(false);
    // Último valor que este campo mandou para fora: evita apagar o que está sendo digitado
    // quando o pai devolve "" para uma data ainda incompleta.
    const ultimo = React.useRef(value);

    React.useEffect(() => {
        if (value !== ultimo.current) {
            ultimo.current = value;
            setTexto(dataISOParaBR(value));
            setTocado(false);
        }
    }, [value]);

    const { erro } = lerDataDigitada(texto, min, max);

    React.useEffect(() => {
        // Segura o envio do formulário com data inválida, como faria o input nativo.
        inputRef.current?.setCustomValidity(erro ?? "");
    }, [erro]);

    function emitir(iso: string) {
        ultimo.current = iso;
        if (iso !== value) onChange(iso);
    }

    function aoDigitar(bruto: string) {
        const novo = maskDataBR(bruto);
        setTexto(novo);
        emitir(lerDataDigitada(novo, min, max).iso);
        if (novo.length === 10) setTocado(true);
    }

    function aoEscolherNoCalendario(iso: string) {
        setTexto(dataISOParaBR(iso));
        setTocado(true);
        emitir(lerDataDigitada(dataISOParaBR(iso), min, max).iso);
    }

    function abrirCalendario() {
        const nativo = nativoRef.current;
        if (!nativo) return;
        // No Chrome do computador o clique no campo não abre o calendário; showPicker abre.
        // Pode lançar erro (Safari antigo, iframe): aí vale o clique nativo no próprio campo.
        try {
            nativo.showPicker?.();
        } catch {
            /* segue com o comportamento nativo */
        }
    }

    const mostrarErro = tocado && !!erro;
    const grande = tamanho === "lg";

    return (
        <div className={cn(grande && "space-y-2", className)}>
            <div className="relative">
                <input
                    ref={inputRef}
                    id={id}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="dd/mm/aaaa"
                    aria-label={ariaLabel}
                    aria-invalid={mostrarErro || undefined}
                    maxLength={10}
                    disabled={disabled}
                    required={required}
                    value={texto}
                    onChange={(e) => aoDigitar(e.target.value)}
                    onBlur={() => setTocado(true)}
                    className={cn(
                        "flex w-full placeholder:text-muted-foreground placeholder:font-normal focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                        "disabled:cursor-not-allowed disabled:opacity-60",
                        ESTILO_CAMPO[tamanho],
                        grande ? "!pr-14" : "!pr-10",
                        mostrarErro && "border-destructive focus-visible:ring-destructive",
                        inputClassName
                    )}
                />
                {/* Calendário do aparelho: input date invisível em cima do ícone. No celular o toque
                    abre o seletor nativo; no computador o showPicker. */}
                <div
                    className={cn(
                        "absolute top-1/2 -translate-y-1/2 flex items-center justify-center",
                        grande
                            ? "right-2 h-10 w-10 rounded-xl bg-[#e3f1eb] text-[#5ba58c]"
                            : "right-1 h-8 w-8 rounded-md text-muted-foreground",
                        disabled && "opacity-50"
                    )}
                >
                    <CalendarDays className={grande ? "h-6 w-6" : "h-4 w-4"} aria-hidden />
                    <input
                        ref={nativoRef}
                        type="date"
                        tabIndex={-1}
                        aria-label="Abrir calendário"
                        title="Abrir calendário"
                        value={lerDataDigitada(texto).iso || value}
                        min={min}
                        max={max}
                        disabled={disabled}
                        onClick={abrirCalendario}
                        onChange={(e) => aoEscolherNoCalendario(e.target.value)}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed [color-scheme:light]"
                    />
                </div>
            </div>
            {mostrarErro ? (
                <p className="mt-1 text-xs text-destructive">{erro}</p>
            ) : extenso ? (
                value ? (
                    <p className="text-sm font-medium text-[#5ba58c] text-center">{formatDataLonga(value)}</p>
                ) : (
                    <p className="text-xs text-[#9db4aa] text-center">Digite a data ou toque no calendário</p>
                )
            ) : null}
        </div>
    );
}

type DateTimePickerProps = {
    /** "aaaa-mm-ddTHH:mm" no horário local (o mesmo formato do antigo datetime-local) ou vazio. */
    value: string;
    onChange: (valor: string) => void;
    min?: string;
    max?: string;
    disabled?: boolean;
    required?: boolean;
    /** Hora usada ao escolher só a data. */
    horaPadrao?: string;
    tamanho?: Exclude<Tamanho, "livre">;
    className?: string;
};

/**
 * Data + hora em campos separados. Substitui o datetime-local, que no computador não tem botão de
 * confirmar e deixava as pessoas presas no calendário. A hora só libera depois da data.
 */
export function DateTimePicker({
    value,
    onChange,
    min,
    max,
    disabled = false,
    required = false,
    horaPadrao = "09:00",
    tamanho = "md",
    className,
}: DateTimePickerProps) {
    const { data, hora, minuto } = partesDataHora(value);
    const semData = !data;
    const estiloSelect = cn(
        "rounded-md border border-input bg-background px-2 text-sm disabled:cursor-not-allowed disabled:opacity-60",
        tamanho === "lg" ? "h-14 rounded-xl text-lg" : "h-10"
    );

    return (
        <div className={cn("grid grid-cols-[1fr_auto] items-start gap-2", className)}>
            <DatePicker
                aria-label="Data"
                value={data}
                min={min}
                max={max}
                disabled={disabled}
                required={required}
                tamanho={tamanho}
                onChange={(iso) =>
                    onChange(iso ? juntarDataHora(iso, hora || horaPadrao.slice(0, 2), minuto || horaPadrao.slice(3, 5)) : "")
                }
            />
            <div className="flex items-center gap-1">
                <select
                    aria-label="Hora"
                    value={hora}
                    disabled={disabled || semData}
                    onChange={(e) => onChange(juntarDataHora(data, e.target.value, minuto))}
                    className={estiloSelect}
                >
                    {semData && <option value="">--</option>}
                    {HORAS.map((h) => (
                        <option key={h} value={h}>
                            {h}
                        </option>
                    ))}
                </select>
                <span className="font-bold text-muted-foreground">:</span>
                <select
                    aria-label="Minutos"
                    value={minuto}
                    disabled={disabled || semData}
                    onChange={(e) => onChange(juntarDataHora(data, hora, e.target.value))}
                    className={estiloSelect}
                >
                    {semData && <option value="">--</option>}
                    {minutosCom(minuto).map((m) => (
                        <option key={m} value={m}>
                            {m}
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}
