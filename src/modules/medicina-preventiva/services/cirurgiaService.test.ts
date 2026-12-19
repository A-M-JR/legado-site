import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));

import { etapasPendentes, mapEtapa, preencherBoasVindas } from "./cirurgiaService";

describe("preencherBoasVindas", () => {
    it("troca as variáveis como o banco faz", () => {
        expect(
            preencherBoasVindas("Olá {paciente}! Equipe da {clinica}, cirurgia{procedimento}.", {
                paciente: "Maria",
                clinica: "Clínica X",
                procedimento: "Colecistectomia",
            })
        ).toBe("Olá Maria! Equipe da Clínica X, cirurgia (Colecistectomia).");
    });

    it("sem procedimento e sem clínica não deixa sobra", () => {
        expect(
            preencherBoasVindas("Cirurgia{procedimento} na {clinica}", {
                paciente: "",
                clinica: "",
                procedimento: "",
            })
        ).toBe("Cirurgia na clínica");
    });
});

describe("mapEtapa", () => {
    it("ignora opções malformadas e calcula pendentes", () => {
        const etapa = mapEtapa({
            id: "1",
            cirurgia_id: "c",
            titular_id: "t",
            tipo: "guia",
            titulo: "Guia",
            opcoes: [
                { id: "liberado", label: "Liberado", concluida: true },
                { id: "", label: "sem id" },
                null,
                "texto",
            ],
            concluida: false,
        });
        expect(etapa.opcoes).toEqual([{ id: "liberado", label: "Liberado", concluida: true }]);
        expect(etapasPendentes([etapa, { ...etapa, id: "2", concluida: true }])).toHaveLength(1);
    });
});
