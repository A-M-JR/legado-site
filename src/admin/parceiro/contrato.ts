import { toast } from "@/hooks/use-toast";
import { abrirArquivo, CONTRATOS_BUCKET } from "@/lib/arquivoPrivado";

/** Contrato fica em bucket privado: abre por URL assinada (links antigos http abrem direto). */
export async function abrirContrato(valor: string) {
    const abriu = await abrirArquivo(valor, CONTRATOS_BUCKET);
    if (!abriu) {
        toast({
            title: "Não foi possível abrir o contrato",
            description: "Tente de novo. Se continuar, envie o contrato outra vez.",
            variant: "destructive",
        });
    }
}
