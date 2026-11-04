import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

// Lista fixa para todos os usuários (consultas, exames e receitas). Para incluir/renomear, edite aqui.
export const ESPECIALIDADES = [
    "Alergologia",
    "Angiologia",
    "Cardiologia",
    "Cirurgia geral",
    "Clínica geral",
    "Dermatologia",
    "Endocrinologia",
    "Fisioterapia",
    "Fonoaudiologia",
    "Gastroenterologia",
    "Geriatria",
    "Ginecologia e obstetrícia",
    "Hematologia",
    "Infectologia",
    "Mastologia",
    "Medicina do trabalho",
    "Nefrologia",
    "Neurologia",
    "Nutrição",
    "Nutrologia",
    "Odontologia",
    "Oftalmologia",
    "Oncologia",
    "Ortopedia",
    "Otorrinolaringologia",
    "Pediatria",
    "Pneumologia",
    "Proctologia",
    "Psicologia",
    "Psiquiatria",
    "Reumatologia",
    "Urologia",
] as const;

const OUTRA = "__outra__";

type Props = { value: string; onChange: (valor: string) => void; className?: string; disabled?: boolean };

/** Escolha da lista; "Outra" abre um campo livre. Valores antigos digitados à mão aparecem como "Outra". */
export function CampoEspecialidade({ value, onChange, className = "", disabled = false }: Props) {
    const naLista = (ESPECIALIDADES as readonly string[]).includes(value);
    const [livre, setLivre] = useState(!!value && !naLista);

    // Acompanha o valor vindo de fora (formulário resetado ou aberto com outro registro).
    // Vazio não muda nada: é o estado logo depois de escolher "Outra…".
    useEffect(() => {
        if (naLista) setLivre(false);
        else if (value) setLivre(true);
    }, [value, naLista]);

    return (
        <div className={`space-y-2 ${className}`}>
            <select
                disabled={disabled}
                value={livre ? OUTRA : value}
                onChange={(e) => {
                    if (e.target.value === OUTRA) {
                        setLivre(true);
                        onChange("");
                    } else {
                        setLivre(false);
                        onChange(e.target.value);
                    }
                }}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
            >
                <option value="">Selecione</option>
                {ESPECIALIDADES.map((esp) => (
                    <option key={esp} value={esp}>
                        {esp}
                    </option>
                ))}
                <option value={OUTRA}>Outra…</option>
            </select>
            {livre && (
                <Input disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Qual especialidade?" autoFocus={!disabled} />
            )}
        </div>
    );
}
