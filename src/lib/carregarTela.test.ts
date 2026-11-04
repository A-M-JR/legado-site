import { describe, expect, it } from "vitest";
import { ehFalhaDeVersao, inicioDaArea } from "./carregarTela";

describe("inicioDaArea", () => {
    it("páginas públicas voltam para o site", () => {
        expect(inicioDaArea("/")).toBe("/");
        expect(inicioDaArea("/nota/abc")).toBe("/");
        expect(inicioDaArea("/medicina-preventiva/mensagem/t1/p1")).toBe("/");
        expect(inicioDaArea("/melhor-idade/memoria/t1/p1")).toBe("/");
        expect(inicioDaArea("/legado-app/login")).toBe("/");
    });

    it("áreas logadas voltam para o início da própria área", () => {
        expect(inicioDaArea("/medicina-preventiva/exames-laudos")).toBe("/medicina-preventiva");
        expect(inicioDaArea("/melhor-idade/perfil")).toBe("/melhor-idade");
        expect(inicioDaArea("/admin-parceiro/agenda")).toBe("/admin-parceiro");
        expect(inicioDaArea("/admin/titulares")).toBe("/admin");
        expect(inicioDaArea("/legado-app/menu")).toBe("/legado-app/selecao-modulos");
    });
});

describe("ehFalhaDeVersao", () => {
    it("reconhece arquivo de tela que não existe mais (Safari e Chrome)", () => {
        expect(ehFalhaDeVersao(new TypeError("Importing a module script failed."))).toBe(true);
        expect(ehFalhaDeVersao(new TypeError("Failed to fetch dynamically imported module: /assets/x.js"))).toBe(true);
        expect(ehFalhaDeVersao(new Error("Cannot read properties of undefined"))).toBe(false);
    });
});
