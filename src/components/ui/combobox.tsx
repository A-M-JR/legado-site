import * as React from "react";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { filtrarPorBusca } from "@/lib/busca";

export type ComboboxOption = {
    value: string;
    label: string;
    /** Texto menor abaixo do nome (ex.: CPF, cidade). Também entra na busca. */
    descricao?: string;
    /** Palavras extras que acham a opção na busca, sem aparecer na tela. */
    busca?: string;
    /** Aparece mesmo quando a busca não bate (ex.: "Outra…" no fim da lista). */
    sempreVisivel?: boolean;
};

type ComboboxProps = {
    options: readonly ComboboxOption[];
    value: string;
    onChange: (value: string) => void;
    /** Texto quando nada foi escolhido. */
    placeholder?: string;
    /** Texto quando a busca não acha nada. */
    emptyText?: string;
    disabled?: boolean;
    /** Bloqueia o envio do formulário enquanto nada for escolhido. */
    required?: boolean;
    id?: string;
    "aria-label"?: string;
    /** Classe do contêiner (largura, margens). */
    className?: string;
    /** Classe do campo (altura, borda, cores). */
    inputClassName?: string;
};

/** Quantas opções desenhar de uma vez; o resto aparece refinando a busca. */
const LIMITE = 200;

/**
 * Select em que se digita para filtrar: clique ou foco abre a lista, o texto digitado filtra
 * (sem acentos e sem diferenciar maiúsculas), setas navegam, Enter escolhe e Esc fecha.
 */
export function Combobox({
    options,
    value,
    onChange,
    placeholder = "Selecione",
    emptyText = "Nada encontrado",
    disabled = false,
    required = false,
    id,
    "aria-label": ariaLabel,
    className,
    inputClassName,
}: ComboboxProps) {
    const geradoId = React.useId();
    const inputId = id ?? `combobox-${geradoId}`;
    const listaId = `${inputId}-lista`;

    const inputRef = React.useRef<HTMLInputElement>(null);
    const listaRef = React.useRef<HTMLUListElement>(null);
    const [aberto, setAberto] = React.useState(false);
    const [busca, setBusca] = React.useState("");
    const [ativo, setAtivo] = React.useState(0);
    const [paraCima, setParaCima] = React.useState(false);

    const selecionada = options.find((o) => o.value === value);

    const filtradas = React.useMemo(() => {
        const achadas = filtrarPorBusca(options, busca, (o) => `${o.label} ${o.descricao ?? ""} ${o.busca ?? ""}`);
        const fixas = options.filter((o) => o.sempreVisivel && !achadas.includes(o));
        return fixas.length ? [...achadas, ...fixas] : achadas;
    }, [options, busca]);
    const visiveis = filtradas.length > LIMITE ? filtradas.slice(0, LIMITE) : filtradas;

    function abrir() {
        if (disabled || aberto) return;
        const r = inputRef.current?.getBoundingClientRect();
        // Abre para cima quando falta espaço embaixo (campo no fim da tela ou do diálogo).
        setParaCima(!!r && window.innerHeight - r.bottom < 280 && r.top > window.innerHeight - r.bottom);
        setBusca("");
        setAtivo(Math.max(0, options.findIndex((o) => o.value === value)));
        setAberto(true);
    }

    function fechar() {
        setAberto(false);
        setBusca("");
    }

    function escolher(opcao: ComboboxOption) {
        if (opcao.value !== value) onChange(opcao.value);
        fechar();
    }

    React.useEffect(() => {
        if (!aberto) return;
        listaRef.current
            ?.querySelector<HTMLElement>(`[data-indice="${ativo}"]`)
            ?.scrollIntoView({ block: "nearest" });
    }, [ativo, aberto]);

    function aoTeclar(e: React.KeyboardEvent<HTMLInputElement>) {
        switch (e.key) {
            case "ArrowDown":
                e.preventDefault();
                if (!aberto) abrir();
                else setAtivo((i) => Math.min(i + 1, visiveis.length - 1));
                break;
            case "ArrowUp":
                e.preventDefault();
                if (!aberto) abrir();
                else setAtivo((i) => Math.max(i - 1, 0));
                break;
            case "Home":
                if (aberto) {
                    e.preventDefault();
                    setAtivo(0);
                }
                break;
            case "End":
                if (aberto) {
                    e.preventDefault();
                    setAtivo(Math.max(visiveis.length - 1, 0));
                }
                break;
            case "Enter":
                if (aberto) {
                    // Não envia o formulário: Enter aqui só escolhe a opção.
                    e.preventDefault();
                    const opcao = visiveis[ativo];
                    if (opcao) escolher(opcao);
                }
                break;
            case "Escape":
                if (aberto) {
                    // Fecha só a lista, não o diálogo em volta.
                    e.preventDefault();
                    e.stopPropagation();
                    fechar();
                }
                break;
            case "Tab":
                fechar();
                break;
        }
    }

    const ativoId = aberto && visiveis[ativo] ? `${listaId}-${ativo}` : undefined;

    return (
        <div className={cn("relative w-full", className)}>
            <input
                ref={inputRef}
                id={inputId}
                type="text"
                role="combobox"
                aria-label={ariaLabel}
                aria-expanded={aberto}
                aria-controls={listaId}
                aria-autocomplete="list"
                aria-activedescendant={ativoId}
                autoComplete="off"
                spellCheck={false}
                disabled={disabled}
                value={aberto ? busca : selecionada?.label ?? ""}
                placeholder={aberto ? selecionada?.label || placeholder : placeholder}
                onFocus={abrir}
                onMouseDown={() => {
                    if (document.activeElement === inputRef.current) abrir();
                }}
                onBlur={fechar}
                onChange={(e) => {
                    if (!aberto) abrir();
                    setBusca(e.target.value);
                    setAtivo(0);
                }}
                onKeyDown={aoTeclar}
                className={cn(
                    "flex h-10 w-full truncate rounded-md border border-input bg-background px-3 pr-9 text-sm text-foreground",
                    "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                    "disabled:cursor-not-allowed disabled:opacity-60",
                    aberto && selecionada && "placeholder:text-foreground/70",
                    inputClassName
                )}
            />
            <ChevronDown
                aria-hidden
                className={cn(
                    "pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50 transition-transform",
                    aberto && "rotate-180",
                    disabled && "opacity-30"
                )}
            />

            {required && (
                // O navegador só valida campos visíveis ao formulário: este segura o envio sem escolha.
                <input
                    tabIndex={-1}
                    aria-hidden
                    required
                    value={value}
                    onChange={() => undefined}
                    onFocus={() => inputRef.current?.focus()}
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0"
                />
            )}

            {aberto && (
                <ul
                    ref={listaRef}
                    id={listaId}
                    role="listbox"
                    // Clique na lista não tira o foco do campo (senão ela fecha antes do clique).
                    onMouseDown={(e) => e.preventDefault()}
                    className={cn(
                        "absolute left-0 right-0 z-50 max-h-64 overflow-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md",
                        paraCima ? "bottom-full mb-1" : "top-full mt-1"
                    )}
                >
                    {visiveis.length === 0 ? (
                        <li className="px-2 py-2 text-muted-foreground">{emptyText}</li>
                    ) : (
                        visiveis.map((o, i) => {
                            const marcada = o.value === value;
                            return (
                                <li
                                    key={o.value || "__vazio__"}
                                    id={`${listaId}-${i}`}
                                    data-indice={i}
                                    role="option"
                                    aria-selected={marcada}
                                    onMouseEnter={() => setAtivo(i)}
                                    onClick={() => escolher(o)}
                                    className={cn(
                                        "flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5",
                                        i === ativo && "bg-accent text-accent-foreground"
                                    )}
                                >
                                    <Check className={cn("mt-0.5 h-4 w-4 shrink-0", marcada ? "opacity-100" : "opacity-0")} />
                                    <span className="min-w-0">
                                        <span className="block truncate">{o.label}</span>
                                        {o.descricao && (
                                            <span className="block truncate text-xs text-muted-foreground">{o.descricao}</span>
                                        )}
                                    </span>
                                </li>
                            );
                        })
                    )}
                    {filtradas.length > LIMITE && (
                        <li className="px-2 py-1.5 text-xs text-muted-foreground">
                            Mostrando {LIMITE} de {filtradas.length}. Digite para refinar.
                        </li>
                    )}
                </ul>
            )}
        </div>
    );
}
