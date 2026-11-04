import { describe, expect, it } from "vitest";
import { comLimite, ehErroDeRede, FalhaDeRede, usuarioAtual } from "./sessao";

const usuario = { id: "u1" } as never;
const sessao = { user: usuario } as never;

function auth(getSession: () => Promise<unknown>, getUser: () => Promise<unknown>) {
    return { getSession, getUser } as never;
}

describe("ehErroDeRede", () => {
    it("reconhece falhas de conexão", () => {
        expect(ehErroDeRede({ name: "AuthRetryableFetchError", status: 0 })).toBe(true);
        expect(ehErroDeRede({ message: "TypeError: Load failed" })).toBe(true); // iPhone
        expect(ehErroDeRede({ message: "TypeError: Failed to fetch" })).toBe(true);
        expect(ehErroDeRede({ status: 503 })).toBe(true);
        expect(ehErroDeRede(new FalhaDeRede("tempo esgotado"))).toBe(true);
    });

    it("não confunde sessão inválida com rede", () => {
        expect(ehErroDeRede({ name: "AuthSessionMissingError", status: 400 })).toBe(false);
        expect(ehErroDeRede({ status: 403, message: "invalid JWT" })).toBe(false);
        expect(ehErroDeRede(null)).toBe(false);
    });
});

describe("comLimite", () => {
    it("desiste de chamada que nunca responde", async () => {
        await expect(comLimite(new Promise(() => undefined), 10)).rejects.toBeInstanceOf(FalhaDeRede);
    });
});

describe("usuarioAtual", () => {
    it("sem sessão no aparelho → null (vai ao login)", async () => {
        const a = auth(async () => ({ data: { session: null } }), async () => ({ data: { user: null } }));
        expect(await usuarioAtual(a)).toBeNull();
    });

    it("servidor confirma → usuário", async () => {
        const a = auth(async () => ({ data: { session: sessao } }), async () => ({ data: { user: usuario }, error: null }));
        expect(await usuarioAtual(a)).toBe(usuario);
    });

    it("servidor recusa a sessão (403) → null", async () => {
        const a = auth(
            async () => ({ data: { session: sessao } }),
            async () => ({ data: { user: null }, error: { status: 403, message: "invalid JWT" } })
        );
        expect(await usuarioAtual(a)).toBeNull();
    });

    it("sem internet → mantém logado com a sessão do aparelho", async () => {
        const a = auth(
            async () => ({ data: { session: sessao } }),
            async () => ({ data: { user: null }, error: { name: "AuthRetryableFetchError", status: 0, message: "Load failed" } })
        );
        expect(await usuarioAtual(a)).toBe(usuario);
    });

    it("servidor travado → mantém logado em vez de carregar para sempre", async () => {
        const a = auth(async () => ({ data: { session: sessao } }), () => new Promise(() => undefined));
        expect(await usuarioAtual(a, 10)).toBe(usuario);
    });
});
