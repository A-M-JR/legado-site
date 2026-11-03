import { useState } from "react";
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

type Props = { value: string; onChange: (valor: string) => void; className?: string };

/** Escolha da lista; "Outra" abre um campo livre. Valores antigos digitados à mão aparecem como "Outra". */
export function CampoEspecialidade({ value, onChange, className = "" }: Props) {
    const naLista = (ESPECIALIDADES as readonly string[]).includes(value);
    const [livre, setLivre] = useState(!!value && !naLista);

    return (
        <div className={`space-y-2 ${className}`}>
            <select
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
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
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
                <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Qual especialidade?" autoFocus />
            )}
        </div>
    );
}
