import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));

import {
    conteudoServePara,
    etapasPendentes,
    mapConteudo,
    mapEtapa,
    mapMensagem,
    mapPerguntas,
    mensagemPendente,
    perguntasParaBanco,
    preencherBoasVindas,
} from "./cirurgiaService";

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

describe("perguntas da pesquisa", () => {
    it("lê do banco, descarta lixo e só guarda alerta em sim/não", () => {
        const perguntas = mapPerguntas([
            { id: "a", texto: "Comendo?", tipo: "sim_nao", alerta_se: "nao" },
            { id: "b", texto: "Nota", tipo: "nota", alerta_se: "sim" },
            { id: "c", texto: "Algo mais?", tipo: "qualquer" },
            { id: "", texto: "sem id" },
            null,
        ]);
        expect(perguntas).toEqual([
            { id: "a", texto: "Comendo?", tipo: "sim_nao", alertaSe: "nao" },
            { id: "b", texto: "Nota", tipo: "nota" },
            { id: "c", texto: "Algo mais?", tipo: "sim_nao" },
        ]);
        expect(perguntasParaBanco(perguntas)[0]).toEqual({
            id: "a",
            texto: "Comendo?",
            tipo: "sim_nao",
            alerta_se: "nao",
        });
    });
});

describe("mensagens da régua", () => {
    const base = {
        id: "m1",
        cirurgia_id: "c1",
        base: "cirurgia",
        dias: -1,
        titulo: "Amanhã",
        acao: "confirmar",
        enviada_em: "2026-12-10T21:00:00Z",
    };

    it("pendente até ser respondida; informativa nunca fica pendente", () => {
        expect(mensagemPendente(mapMensagem(base))).toBe(true);
        expect(mensagemPendente(mapMensagem({ ...base, respondida_em: "2026-12-10T22:00:00Z" }))).toBe(false);
        expect(mensagemPendente(mapMensagem({ ...base, acao: "nenhuma" }))).toBe(false);
    });

    it("respostas que não são objeto viram null", () => {
        expect(mapMensagem({ ...base, respostas: [1, 2] }).respostas).toBeNull();
        expect(mapMensagem({ ...base, respostas: { a: "sim" } }).respostas).toEqual({ a: "sim" });
    });
});

describe("conteudoServePara", () => {
    it("sem procedimento vale para todas; com procedimento filtra sem diferenciar maiúsculas", () => {
        const geral = mapConteudo({ id: "1", titulo: "Geral", url: "x" });
        const vesicula = mapConteudo({ id: "2", titulo: "V", url: "x", procedimento: "colecistectomia" });
        expect(conteudoServePara(geral, "Hérnia")).toBe(true);
        expect(conteudoServePara(vesicula, "Colecistectomia videolaparoscópica")).toBe(true);
        expect(conteudoServePara(vesicula, "Hérnia inguinal")).toBe(false);
    });
});
