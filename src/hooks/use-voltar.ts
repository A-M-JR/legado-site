import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/**
 * navigate(-1) não faz nada quando não há tela anterior — comum no app instalado no iPhone
 * (aberto pelo ícone ou por uma notificação), que nem tem botão de voltar do navegador.
 * Aí vai para `destino` em vez de deixar a pessoa presa.
 */
export function useVoltar(destino = "/legado-app/menu") {
    const navigate = useNavigate();
    return useCallback(() => {
        // O React Router guarda a posição no histórico em history.state.idx (0 = primeira tela).
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (idx > 0) navigate(-1);
        else navigate(destino, { replace: true });
    }, [navigate, destino]);
}
