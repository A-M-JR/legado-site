// src/components/ThemeProvider.tsx
import { useEffect } from "react";
import { supabase } from "@/lib/supabaseClient";

/**
 * Função auxiliar para escurecer uma cor hexadecimal
 * Útil para criar variações de hover/active
 */
function darkenColor(hex: string, percent: number): string {
    const num = parseInt(hex.replace("#", ""), 16);
    const r = Math.max(0, (num >> 16) - Math.round(255 * percent));
    const g = Math.max(0, ((num >> 8) & 0x00FF) - Math.round(255 * percent));
    const b = Math.max(0, (num & 0x0000FF) - Math.round(255 * percent));
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/**
 * Função auxiliar para clarear uma cor hexadecimal
 * Útil para fundos suaves
 */
function lightenColor(hex: string, percent: number): string {
    const num = parseInt(hex.replace("#", ""), 16);
    const r = Math.min(255, (num >> 16) + Math.round(255 * percent));
    const g = Math.min(255, ((num >> 8) & 0x00FF) + Math.round(255 * percent));
    const b = Math.min(255, (num & 0x0000FF) + Math.round(255 * percent));
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** "#5ba58c" ou "#5a8" → "#5ba58c"; qualquer outra coisa → null (cor inválida não é aplicada). */
function normalizarHex(cor: unknown): string | null {
    if (typeof cor !== "string") return null;
    const m = cor.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return null;
    const hex = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
    return `#${hex.toLowerCase()}`;
}

/** "#5ba58c" → "91 165 140" (formato que o Tailwind usa para aplicar transparência). */
function canaisRgb(hex: string): string {
    const num = parseInt(hex.slice(1), 16);
    return `${num >> 16} ${(num >> 8) & 0xff} ${num & 0xff}`;
}

function aplicarCor(cor: unknown) {
    const hex = normalizarHex(cor);
    if (!hex) return;
    const variacoes = {
        "--primary-color": hex,
        "--primary-color-light": lightenColor(hex, 0.4),
        "--primary-color-dark": darkenColor(hex, 0.15),
    };
    const estilo = document.documentElement.style;
    for (const [nome, valor] of Object.entries(variacoes)) {
        estilo.setProperty(nome, valor);
        estilo.setProperty(`${nome}-rgb`, canaisRgb(valor));
    }
}

export function ThemeProvider() {
    useEffect(() => {
        async function applyTheme() {
            try {
                const { data } = await supabase
                    .from("config_sistema")
                    .select("cor_primaria")
                    .limit(1)
                    .maybeSingle();
                aplicarCor(data?.cor_primaria);
            } catch {
                // sem conexão: fica a cor padrão
            }
        }
        applyTheme();

        // Listener para mudanças em tempo real (opcional, mas muito útil)
        const channel = supabase
            .channel('config-changes')
            .on('postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'config_sistema' },
                (payload) => aplicarCor(payload.new?.cor_primaria)
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, []);

    return null;
}