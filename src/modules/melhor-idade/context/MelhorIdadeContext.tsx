import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { HumorTipo, MiProfile, PessoaRede } from "../types";
import { profileService } from "../services/profileService";

const DEFAULT_PROFILE: MiProfile = {
    onboardingComplete: false,
    nome: "",
    rede: [],
};

interface MelhorIdadeContextValue {
    profile: MiProfile;
    loading: boolean;
    /** Falhou ao carregar o perfil: o layout mostra "tentar de novo" (nunca o cadastro inicial). */
    erro: boolean;
    tentarDeNovo: () => void;
    refreshProfile: () => Promise<void>;
    updateHumor: (humor: HumorTipo) => Promise<void>;
    updateProfile: (data: { nome?: string; fotoUrl?: string; rede?: PessoaRede[] }) => Promise<void>;
}

const MelhorIdadeContext = createContext<MelhorIdadeContextValue | null>(null);

export function MelhorIdadeProvider({ children }: { children: ReactNode }) {
    const [profile, setProfile] = useState<MiProfile>(DEFAULT_PROFILE);
    const [loading, setLoading] = useState(true);
    const [erro, setErro] = useState(false);

    const refreshProfile = useCallback(async () => {
        const data = await profileService.get();
        setProfile(data);
    }, []);

    const carregar = useCallback(() => {
        setLoading(true);
        setErro(false);
        refreshProfile()
            .catch((e) => {
                console.error("Perfil Melhor Idade:", e);
                setErro(true);
            })
            .finally(() => setLoading(false));
    }, [refreshProfile]);

    useEffect(() => {
        carregar();
    }, [carregar]);

    const updateHumor = useCallback(async (humor: HumorTipo) => {
        const updated = await profileService.updateHumor(humor);
        setProfile(updated);
    }, []);

    const updateProfile = useCallback(
        async (data: { nome?: string; fotoUrl?: string; rede?: PessoaRede[] }) => {
            const updated = await profileService.updateProfile(data);
            setProfile(updated);
        },
        []
    );

    const value = useMemo(
        () => ({ profile, loading, erro, tentarDeNovo: carregar, refreshProfile, updateHumor, updateProfile }),
        [profile, loading, erro, carregar, refreshProfile, updateHumor, updateProfile]
    );

    return (
        <MelhorIdadeContext.Provider value={value}>
            {children}
        </MelhorIdadeContext.Provider>
    );
}

export function useMelhorIdade() {
    const ctx = useContext(MelhorIdadeContext);
    if (!ctx) throw new Error("useMelhorIdade deve ser usado dentro de MelhorIdadeProvider");
    return ctx;
}
