import { beforeEach, describe, expect, it, vi } from "vitest";

const assinar = vi.fn();
vi.mock("./uploadArquivo", () => ({
    MP_BUCKET: "mp-arquivos",
    assinarArquivo: (...args: unknown[]) => assinar(...args),
}));
vi.mock("./supabaseClient", () => ({ supabase: {} }));

import { CONTRATOS_BUCKET, ehUrlDireta, urlParaExibir } from "./arquivoPrivado";

describe("arquivoPrivado", () => {
    beforeEach(() => assinar.mockReset());

    it("reconhece URL antiga, prévia local e caminho de bucket", () => {
        expect(ehUrlDireta("https://x.supabase.co/storage/v1/object/public/titulares/mi/receitas/a.jpg")).toBe(true);
        expect(ehUrlDireta("blob:http://localhost/123")).toBe(true);
        expect(ehUrlDireta("1b2c/receitas-mi/a.jpg")).toBe(false);
        expect(ehUrlDireta(undefined)).toBe(false);
    });

    it("URL antiga abre direto, sem assinar", async () => {
        const url = "https://x.supabase.co/storage/v1/object/public/titulares/a.jpg";
        expect(await urlParaExibir(url)).toBe(url);
        expect(assinar).not.toHaveBeenCalled();
    });

    it("caminho é assinado no bucket certo e fica em cache", async () => {
        assinar.mockResolvedValue("https://assinada/1");
        expect(await urlParaExibir("p1/contrato.pdf", CONTRATOS_BUCKET)).toBe("https://assinada/1");
        expect(await urlParaExibir("p1/contrato.pdf", CONTRATOS_BUCKET)).toBe("https://assinada/1");
        expect(assinar).toHaveBeenCalledTimes(1);
        expect(assinar).toHaveBeenCalledWith("p1/contrato.pdf", 3600, undefined, CONTRATOS_BUCKET);
    });

    it("falha ao assinar devolve null e não guarda em cache", async () => {
        assinar.mockResolvedValueOnce(null).mockResolvedValueOnce("https://assinada/2");
        expect(await urlParaExibir("t1/receitas-mp/b.jpg")).toBeNull();
        expect(await urlParaExibir("t1/receitas-mp/b.jpg")).toBe("https://assinada/2");
    });
});
