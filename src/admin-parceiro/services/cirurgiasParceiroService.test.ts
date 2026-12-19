import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));

import { mapModelo, ordenarRegua, resumoMensagens, rotuloQuando } from "./cirurgiasParceiroService";
import { mapMensagem } from "@/modules/medicina-preventiva/services/cirurgiaService";

describe("régua de mensagens", () => {
    it("rótulo do momento de envio", () => {
        expect(rotuloQuando({ base: "cirurgia", dias: -1, hora: 18 })).toBe("D-1 às 18h");
        expect(rotuloQuando({ base: "cirurgia", dias: 0, hora: 6 })).toBe("D0 às 6h");
        expect(rotuloQuando({ base: "alta", dias: 1 })).toBe("D+1 da alta");
    });

    it("ordena do pré-operatório ao pós, alta depois do mesmo dia da cirurgia", () => {
        const m = (id: string, base: string, dias: number, hora: number) =>
            mapModelo({ id, base, dias, hora, titulo: id, acao: "confirmar" });
        const ordem = ordenarRegua([
            m("d4", "cirurgia", 4, 10),
            m("alta1", "alta", 1, 10),
            m("vespera", "cirurgia", -1, 18),
            m("d1tarde", "cirurgia", 1, 16),
            m("d1manha", "cirurgia", 1, 10),
        ]).map((x) => x.id);
        expect(ordem).toEqual(["vespera", "d1manha", "d1tarde", "alta1", "d4"]);
    });
});

describe("resumoMensagens", () => {
    it("conta sem resposta, alertas e pedidos de impresso", () => {
        const base = { id: "x", cirurgia_id: "c", base: "cirurgia", dias: 0, titulo: "t", enviada_em: "" };
        const resumo = resumoMensagens([
            mapMensagem({ ...base, acao: "confirmar" }),
            mapMensagem({ ...base, acao: "nenhuma" }),
            mapMensagem({ ...base, acao: "pesquisa", respondida_em: "2026-01-01", alerta: true }),
            mapMensagem({ ...base, acao: "impresso", respondida_em: "2026-01-01", pediu_impresso: true }),
        ]);
        expect(resumo).toEqual({ semResposta: 1, alertas: 1, impressos: 1 });
    });
});
