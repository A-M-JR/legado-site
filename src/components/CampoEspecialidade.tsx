import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";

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
const OPCOES = [
    ...ESPECIALIDADES.map((esp) => ({ value: esp, label: esp })),
    // Fica sempre no fim da lista, mesmo quando a busca não acha a especialidade.
    { value: OUTRA, label: "Outra…", sempreVisivel: true },
];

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
            <Combobox
                aria-label="Especialidade"
                disabled={disabled}
                value={livre ? OUTRA : value}
                onChange={(v) => {
                    if (v === OUTRA) {
                        setLivre(true);
                        onChange("");
                    } else {
                        setLivre(false);
                        onChange(v);
                    }
                }}
                placeholder="Selecione ou digite para buscar"
                options={OPCOES}
            />
            {livre && (
                <Input disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Qual especialidade?" autoFocus={!disabled} />
            )}
        </div>
    );
}
