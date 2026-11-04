import { describe, expect, it } from "vitest";
import { linkExterno } from "./abrirLink";
import { hojeSP } from "@/modules/medicina-preventiva/lib/datas";

describe("linkExterno", () => {
    it("acrescenta https quando a clínica digita sem protocolo", () => {
        expect(linkExterno("www.clinica.com.br/vacina")).toBe("https://www.clinica.com.br/vacina");
        expect(linkExterno("  clinica.com.br ")).toBe("https://clinica.com.br");
    });

    it("mantém links completos", () => {
        expect(linkExterno("https://a.com/x")).toBe("https://a.com/x");
        expect(linkExterno("HTTP://a.com")).toBe("HTTP://a.com");
    });
});

describe("hojeSP", () => {
    it("usa o dia de Brasília, não o UTC", () => {
        // 23:30 de 03/11 em Brasília = 02:30 de 04/11 em UTC
        expect(hojeSP(new Date("2026-11-04T02:30:00Z"))).toBe("2026-11-03");
        expect(hojeSP(new Date("2026-11-04T12:00:00Z"))).toBe("2026-11-04");
    });
});
