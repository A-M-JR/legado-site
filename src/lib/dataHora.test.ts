import { describe, expect, it } from "vitest";
import { juntarDataHora, lerDataDigitada, minutosCom, partesDataHora } from "./dataHora";

describe("lerDataDigitada", () => {
    it("aceita vazio e converte dd/mm/aaaa para ISO sem mexer no dia", () => {
        expect(lerDataDigitada("")).toEqual({ iso: "", erro: null });
        expect(lerDataDigitada("01/01/2026")).toEqual({ iso: "2026-01-01", erro: null });
        expect(lerDataDigitada("31/12/1950")).toEqual({ iso: "1950-12-31", erro: null });
    });

    it("recusa data incompleta ou inexistente", () => {
        expect(lerDataDigitada("12/03").erro).toMatch(/inválida/);
        expect(lerDataDigitada("31/02/2026").erro).toMatch(/inválida/);
    });

    it("respeita min e max", () => {
        expect(lerDataDigitada("10/05/2026", "2026-05-11").erro).toMatch(/antes de 11\/05\/2026/);
        expect(lerDataDigitada("10/05/2026", undefined, "2026-05-09").erro).toMatch(/depois de 09\/05\/2026/);
        expect(lerDataDigitada("10/05/2026", "2026-05-10", "2026-05-10").iso).toBe("2026-05-10");
    });
});

describe("data e hora", () => {
    it("separa e junta no formato do datetime-local", () => {
        expect(partesDataHora("2026-08-20T14:30")).toEqual({ data: "2026-08-20", hora: "14", minuto: "30" });
        expect(partesDataHora("")).toEqual({ data: "", hora: "", minuto: "" });
        expect(juntarDataHora("2026-08-20", "09", "05")).toBe("2026-08-20T09:05");
        expect(juntarDataHora("", "09", "05")).toBe("");
    });

    it("mantém minuto antigo fora da grade de 5 em 5", () => {
        expect(minutosCom("18")).toContain("18");
        expect(minutosCom("15")).toHaveLength(12);
    });
});
