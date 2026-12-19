import { dataBRParaISO, isDataBRValida } from "./masks";

/** Horas "00".."23" para o seletor de hora. */
export const HORAS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
/** Minutos de 5 em 5. */
export const MINUTOS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/** Minutos de 5 em 5, mantendo um valor antigo fora da grade (ex.: 14:18 de um registro já salvo). */
export function minutosCom(atual: string): string[] {
    return atual && !MINUTOS.includes(atual) ? [...MINUTOS, atual].sort() : MINUTOS;
}

/**
 * Lê o texto digitado "dd/mm/aaaa" e diz se é uma data aceitável.
 * Devolve a data em ISO ("aaaa-mm-dd") ou o motivo do erro. Texto vazio é válido (campo limpo).
 * min/max em ISO; como ISO ordena como texto, a comparação é direta e não passa por fuso.
 */
export function lerDataDigitada(
    texto: string,
    min?: string,
    max?: string
): { iso: string; erro: string | null } {
    if (!texto) return { iso: "", erro: null };
    if (texto.length < 10 || !isDataBRValida(texto)) return { iso: "", erro: "Data inválida. Use dd/mm/aaaa." };
    const iso = dataBRParaISO(texto);
    if (min && iso < min) return { iso: "", erro: `A data não pode ser antes de ${isoParaBR(min)}.` };
    if (max && iso > max) return { iso: "", erro: `A data não pode ser depois de ${isoParaBR(max)}.` };
    return { iso, erro: null };
}

function isoParaBR(iso: string): string {
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
}

/** Separa "aaaa-mm-ddTHH:mm" em data, hora e minuto (vazios quando faltam). */
export function partesDataHora(valor: string): { data: string; hora: string; minuto: string } {
    return { data: valor.slice(0, 10), hora: valor.slice(11, 13), minuto: valor.slice(14, 16) };
}

/** Junta data ISO e "HH:mm" em "aaaa-mm-ddTHH:mm" (o formato do antigo datetime-local). Sem data, vazio. */
export function juntarDataHora(data: string, hora: string, minuto: string): string {
    if (!data) return "";
    return `${data}T${hora || "00"}:${minuto || "00"}`;
}
