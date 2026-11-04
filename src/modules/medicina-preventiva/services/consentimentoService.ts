import { supabase } from "@/lib/supabaseClient";
import { getMpScope, scopePayload } from "./mpScope";

/**
 * Consentimento LGPD do módulo Medicina Preventiva. Um aceite por versão do
 * termo; ao mudar MP_TERMO_VERSAO, o paciente precisa aceitar de novo.
 */
export const consentimentoService = {
    /**
     * Lança erro se não der para saber (rede, sessão): antes, qualquer falha virava "não aceitou",
     * o termo reaparecia para quem já tinha aceitado e podia travar a tela.
     */
    async jaAceitou(versao: string): Promise<boolean> {
        const scope = await getMpScope();
        if (!scope) throw new Error("Sessão não identificada.");

        let query = supabase
            .from("mp_consentimentos")
            .select("id", { count: "exact", head: true })
            .eq("versao", versao);

        query = scope.titularId
            ? query.eq("titular_id", scope.titularId)
            : query.eq("auth_id", scope.authId);

        const { count, error } = await query;
        if (error) throw new Error(error.message);
        return (count ?? 0) > 0;
    },

    async registrarAceite(versao: string): Promise<void> {
        const scope = await getMpScope();
        if (!scope) throw new Error("Sessão não identificada.");

        // Já aceito (ex.: o termo reapareceu por uma falha de rede): não grava de novo.
        if (await this.jaAceitou(versao).catch(() => false)) return;

        const { error } = await supabase.from("mp_consentimentos").insert({
            ...scopePayload(scope),
            versao,
        });
        if (error) throw new Error(error.message);
    },
};
