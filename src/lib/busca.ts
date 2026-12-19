/** Texto para comparar em buscas: sem acentos, minúsculo e com espaços simples. */
export function normalizarBusca(texto: string): string {
    return texto
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Filtra itens pelo texto digitado. Cada palavra digitada precisa aparecer em algum lugar
 * do texto do item ("ana silva" acha "Ana Maria da Silva"). Ignora acentos e maiúsculas.
 */
export function filtrarPorBusca<T>(itens: readonly T[], busca: string, texto: (item: T) => string): T[] {
    const termos = normalizarBusca(busca).split(" ").filter(Boolean);
    if (termos.length === 0) return [...itens];
    return itens.filter((item) => {
        const alvo = normalizarBusca(texto(item));
        return termos.every((t) => alvo.includes(t));
    });
}
