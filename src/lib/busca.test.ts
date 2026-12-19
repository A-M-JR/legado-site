import { describe, expect, it } from "vitest";
import { filtrarPorBusca, normalizarBusca } from "./busca";

describe("normalizarBusca", () => {
    it("tira acentos, caixa e espaços extras", () => {
        expect(normalizarBusca("  JOÃO   Conceição ")).toBe("joao conceicao");
    });
});

describe("filtrarPorBusca", () => {
    const nomes = ["Ana Maria da Silva", "José Antônio", "Clínica São Lucas", "Márcia"];

    it("devolve tudo com busca vazia", () => {
        expect(filtrarPorBusca(nomes, "  ", (n) => n)).toEqual(nomes);
    });

    it("ignora acentos e maiúsculas", () => {
        expect(filtrarPorBusca(nomes, "jose antonio", (n) => n)).toEqual(["José Antônio"]);
        expect(filtrarPorBusca(nomes, "CLINICA sao", (n) => n)).toEqual(["Clínica São Lucas"]);
    });

    it("aceita palavras fora de ordem e no meio do nome", () => {
        expect(filtrarPorBusca(nomes, "silva ana", (n) => n)).toEqual(["Ana Maria da Silva"]);
        expect(filtrarPorBusca(nomes, "arc", (n) => n)).toEqual(["Márcia"]);
    });
});
