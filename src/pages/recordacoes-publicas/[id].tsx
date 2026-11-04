import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import logoVerde from '@/assets/Legado - Verde.png';
import { COR } from '@/components/recordacoes/Ornamentos';
import { supabase } from '@/lib/supabaseClient';
import RecordacaoForm, { type HomenageadoInfo } from '@/components/recordacoes/RecordacaoForm';
import { Loader2, ScrollText } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { comLimite, FalhaDeRede } from '@/lib/sessao';
import { mensagemErro } from '@/lib/erros';

// Vídeo de até 15 MB em 4G fraco leva mais que os 12 s padrão.
const LIMITE_VIDEO_MS = 120_000;
const LIMITE_FOTO_MS = 60_000;

export default function RecordacaoPublica() {
    const { id: dependenteId } = useParams();
    const [enviando, setEnviando] = useState(false);
    const [carregandoDependente, setCarregandoDependente] = useState(true);
    const [dependenteNaoEncontrado, setDependenteNaoEncontrado] = useState(false);
    const [semConexao, setSemConexao] = useState(false);
    const [tentativa, setTentativa] = useState(0);
    const [dependente, setDependente] = useState<HomenageadoInfo | null>(null);
    const navigate = useNavigate();

    useEffect(() => {
        let ignorar = false;
        const fetchDependente = async () => {
            if (!dependenteId) return;
            setCarregandoDependente(true);
            setDependenteNaoEncontrado(false);
            setSemConexao(false);
            const cleanId = dependenteId.trim();
            const colunas = 'nome, data_nascimento, data_falecimento, imagem_url, falecido';

            try {
                // maybeSingle: "não existe" volta data null (sem erro); erro aqui é rede/servidor.
                const dep = await comLimite(supabase.from('dependentes').select(colunas).eq('id', cleanId).maybeSingle());
                if (dep.error) throw dep.error;
                let pessoa = dep.data;
                if (!pessoa) {
                    const tit = await comLimite(supabase.from('titulares').select(colunas).eq('id', cleanId).maybeSingle());
                    if (tit.error) throw tit.error;
                    pessoa = tit.data;
                }
                if (ignorar) return;
                setDependente(pessoa);
                setDependenteNaoEncontrado(!pessoa);
            } catch (erro) {
                console.error('Erro ao carregar homenageado:', erro);
                if (!ignorar) setSemConexao(true);
            } finally {
                if (!ignorar) setCarregandoDependente(false);
            }
        };

        fetchDependente();
        return () => {
            ignorar = true;
        };
    }, [dependenteId, tentativa]);

    async function handleSubmit({
        mensagem,
        nome,
        anonimo,
        file,
    }: {
        mensagem: string;
        nome: string;
        anonimo: boolean;
        file: File | null;
    }) {
        if (!dependenteId) return;

        setEnviando(true);
        // Arquivo já enviado: se a recordação não for gravada, é apagado (não fica órfão no armazenamento).
        let pathEnviado: string | null = null;
        let gravou = false;
        // Insert que estourou o tempo pode ter gravado mesmo assim: aí o arquivo não é apagado.
        let talvezGravou = false;

        try {
            let imagem_url: string | null = null;

            if (file) {
                // Foto chega já reduzida pelo RecordacaoForm (HEIC vira JPEG).
                const ext = file.name.split('.').pop() || 'bin';
                const path = `publicas/recordacao-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
                const video = file.type.startsWith('video/');
                const { error: uploadError } = await comLimite(
                    supabase.storage.from('recordacoes').upload(path, file, { contentType: file.type || undefined }),
                    video ? LIMITE_VIDEO_MS : LIMITE_FOTO_MS
                );
                if (uploadError) throw uploadError;
                pathEnviado = path;

                const { data: urlData } = supabase.storage.from('recordacoes').getPublicUrl(path);
                imagem_url = urlData?.publicUrl ?? null;
            }

            const remetente = anonimo ? 'Anônimo' : nome || 'Anônimo';
            const { error: insertError } = await comLimite(
                supabase.from('recordacoes').insert({
                    dependente_id: dependenteId,
                    mensagem: `${mensagem}\n\n– ${remetente}`,
                    imagem_url,
                })
            );
            if (insertError) throw insertError;
            gravou = true;
            navigate(`/recordacoes-publicas/sucesso/${dependenteId}`);
        } catch (erro) {
            console.error('Erro ao enviar recordação:', erro);
            if (pathEnviado && erro instanceof FalhaDeRede) talvezGravou = true;
            toast({
                title: 'Não foi possível enviar a recordação',
                // O banco devolve avisos em português (mensagem longa, muitos envios seguidos...): mostra esses;
                // erro técnico vira mensagem genérica.
                description:
                    erro instanceof FalhaDeRede
                        ? 'A internet está lenta e o envio não terminou. Tente de novo.'
                        : mensagemErro(erro, 'Tente novamente em instantes.'),
                variant: 'destructive',
            });
        } finally {
            if (pathEnviado && !gravou && !talvezGravou) {
                supabase.storage
                    .from('recordacoes')
                    .remove([pathEnviado])
                    .then(
                        () => undefined,
                        () => undefined
                    );
            }
            setEnviando(false);
        }
    }


    return (
        <div className="min-h-screen flex items-center justify-center px-3 py-6 sm:px-4 sm:py-10" style={{ background: "#f6f1e8" }}>
            <div
                className="relative w-full max-w-lg overflow-hidden rounded-[28px] px-5 pt-6 pb-8 sm:px-8 shadow-[0_10px_40px_rgba(140,110,60,0.12)]"
                style={{ background: COR.fundo, border: `1.5px solid ${COR.moldura}` }}
            >
                <header className="flex items-start justify-between gap-4 mb-4">
                    <img src={logoVerde} alt="Legado" className="h-9" />
                    {dependente?.falecido && dependenteId ? (
                        <Link
                            to={`/nota/${dependenteId}`}
                            className="flex items-center gap-1 text-xs sm:text-sm font-semibold pt-1"
                            style={{ color: COR.titulo }}
                        >
                            <ScrollText className="h-4 w-4" /> Ver nota de falecimento
                        </Link>
                    ) : (
                        <p className="font-serif italic text-xs text-right leading-snug max-w-[180px]" style={{ color: COR.suave }}>
                            Porque toda vida merece ser lembrada com carinho!
                        </p>
                    )}
                </header>
                {carregandoDependente ? (
                    <div className="flex flex-col items-center py-16 gap-3" style={{ color: COR.folhaEscura }}>
                        <Loader2 className="h-8 w-8 animate-spin" />
                        <span className="text-sm font-medium">Carregando...</span>
                    </div>
                ) : semConexao ? (
                    <div className="text-center py-16 space-y-3">
                        <p className="font-semibold" style={{ color: COR.titulo }}>Sem conexão</p>
                        <p className="text-sm" style={{ color: COR.texto }}>Confira sua internet e tente de novo.</p>
                        <button
                            type="button"
                            onClick={() => setTentativa((t) => t + 1)}
                            className="rounded-xl px-5 py-3 font-bold text-white active:scale-[0.98]"
                            style={{ background: COR.titulo }}
                        >
                            Tentar de novo
                        </button>
                    </div>
                ) : dependenteNaoEncontrado ? (
                    <div className="text-center py-16">
                        <p className="text-red-600 font-semibold">Homenageado não encontrado.</p>
                    </div>
                ) : dependente ? (
                    <RecordacaoForm
                        person={dependente}
                        loading={enviando}
                        tema="memorial"
                        onSubmit={handleSubmit}
                    />
                ) : null}
                <p className="font-serif mt-6 text-center text-xs tracking-wide" style={{ color: COR.suave }}>
                    Instituto Legado e Conforto · legadoeconforto.com.br
                </p>
            </div>
        </div>
    );
}
