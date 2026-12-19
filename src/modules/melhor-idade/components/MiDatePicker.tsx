import { DatePicker } from "@/components/ui/date-picker";

type MiDatePickerProps = {
    value: string;
    onChange: (iso: string) => void;
    min?: string;
    max?: string;
    className?: string;
    id?: string;
    disabled?: boolean;
};

/** Data grande, com o dia por extenso embaixo, para as telas do paciente/idoso. */
export function MiDatePicker(props: MiDatePickerProps) {
    return <DatePicker {...props} tamanho="lg" extenso />;
}
