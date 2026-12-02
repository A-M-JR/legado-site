import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { CalendarPlus, Check, Flower2, Link2, Loader2, MessageCircleHeart, Navigation, Share2, User } from "lucide-react";
import logoVerde from "@/assets/Legado - Verde.png";
import { COR, Coroa, Divisor, Raminho } from "@/components/recordacoes/Ornamentos";
import {
    FRASES_SUGERIDAS,
    buscarHomenageado,
    buscarNota,
    dataBR,
    linkAgenda,
    linkCompartilhamento,
    linkCoroaFlores,
    linkMaps,
    localSemViuva,
    mensagemWhatsApp,
    type Homenageado,
    type NotaFalecimento,
} from "@/lib/notaFalecimento";

// Mesmo visual do PDF do memorial (MemorialPdfTemplate): fundo creme, moldura,
// coroa de folhas na foto, divisor e cartões das cerimônias.

const FOTO = 168;
const COROA = FOTO + 64;

// Sem resposta nesse tempo (rede móvel ruim, navegador interno do WhatsApp travado), mostra
// "Tentar de novo" em vez de deixar o visitante olhando a rodinha para sempre.
const TEMPO_LIMITE_MS = 15_000;

function comTempoLimite<T>(promessa: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Tempo esgotado ao carregar a homenagem")), TEMPO_LIMITE_MS);
        promessa.then(
            (valor) => {
                clearTimeout(timer);
                resolve(valor);
            },
            (erro) => {
                clearTimeout(timer);
                reject(erro);
            }
        );
    });
}

// Impressão / "Salvar como PDF": cabe numa folha A4. Some o que só serve na tela (botões, compartilhar)
// e a foto/espaçamentos encolhem um pouco. As classes nota-* ficam só aqui.
const CSS_IMPRESSAO = `
@media print {
    @page { size: A4 portrait; margin: 10mm; }
    html, body { background: #fff !important; }
    .nota-pagina { min-height: 0 !important; padding: 0 !important; background: #fff !important; }
    .nota-artigo { box-shadow: none !important; max-width: none !important; padding: 18px 28px 22px !important;
        break-inside: avoid; page-break-inside: avoid; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .nota-foto { zoom: 0.8; margin-top: 8px !important; }
    .nota-divisor { margin: 14px 0 !important; }
    .nota-convite { margin-top: 14px !important; padding: 16px 20px !important; box-shadow: none !important; }
    .nota-tela { display: none !important; }
    .nota-impressao { display: block !important; }
}
`;

export default function NotaFalecimentoPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [pessoa, setPessoa] = useState<Homenageado | null>(null);
    const [nota, setNota] = useState<NotaFalecimento | null>(null);
    const [carregando, setCarregando] = useState(true);
    const [copiado, setCopiado] = useState(false);
    // Falha de conexão não é "homenagem não encontrada": mostra aviso com "Tentar de novo".
    const [semConexao, setSemConexao] = useState(false);
    const [tentativa, setTentativa] = useState(0);

    useEffect(() => {
        if (!id) return;
        let ignorar = false;
        (async () => {
            setCarregando(true);
            setSemConexao(false);
            const cleanId = id.trim();
            try {
                const [p, n] = await comTempoLimite(Promise.all([buscarHomenageado(cleanId), buscarNota(cleanId)]));
                if (ignorar) return;
                setPessoa(p);
                setNota(n);
            } catch (erro) {
                console.error("Erro ao carregar a homenagem:", erro);
                if (!ignorar) setSemConexao(true);
            } finally {
                if (!ignorar) setCarregando(false);
            }
        })();
        return () => {
            ignorar = true;
        };
    }, [id, tentativa]);

    useEffect(() => {
        if (pessoa) document.title = `Nota de Falecimento - ${pessoa.nome}`;
    }, [pessoa]);

    async function compartilhar() {
        if (!pessoa) return;
        const url = linkCompartilhamento(pessoa.id, pessoa.nome);
        // Chrome/Edge no Windows também têm navigator.share, mas abrem o painel do Windows (sem WhatsApp):
        // só usamos o share nativo em telas de toque; no notebook vai direto para o WhatsApp.
        if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
            // Se o usuário cancelar, não fazemos nada.
            await navigator.share({ title: `Nota de Falecimento - ${pessoa.nome}`, url }).catch(() => undefined);
            return;
        }
        window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(mensagemWhatsApp(pessoa))}`, "_blank");
    }

    async function copiarLink() {
        if (!pessoa) return;
        const url = linkCompartilhamento(pessoa.id, pessoa.nome);
        try {
            await navigator.clipboard.writeText(url);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2500);
        } catch {
            // Sem permissão de área de transferência (navegador antigo / http): deixa a pessoa copiar à mão.
            window.prompt("Copie o link da homenagem:", url);
        }
    }

    if (carregando) {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{ background: "#f6f1e8", color: COR.folhaEscura }}>
                <Loader2 className="h-8 w-8 animate-spin" />
            </div>
        );
    }

    if (semConexao) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center font-serif" style={{ background: "#f6f1e8" }}>
                <p className="text-xl font-bold" style={{ color: COR.titulo }}>Sem conexão</p>
                <p className="max-w-sm" style={{ color: COR.texto }}>
                    Não conseguimos abrir a homenagem agora. Confira sua internet e tente de novo.
                </p>
                <button
                    type="button"
                    onClick={() => setTentativa((t) => t + 1)}
                    className="mt-2 rounded-xl px-5 py-3 font-sans font-bold text-white active:scale-[0.98]"
                    style={{ background: COR.titulo }}
                >
                    Tentar de novo
                </button>
            </div>
        );
    }

    if (!pessoa) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center font-serif" style={{ background: "#f6f1e8" }}>
                <p className="text-xl font-bold" style={{ color: COR.titulo }}>Homenagem não encontrada</p>
                <p className="max-w-sm" style={{ color: COR.texto }}>
                    O link pode estar incompleto ou a homenagem foi removida. Confira com quem enviou o link.
                </p>
                <a href="/" className="mt-2 font-sans font-semibold underline" style={{ color: COR.titulo }}>
                    Ir para o Instituto Legado e Conforto
                </a>
            </div>
        );
    }

    if (!pessoa.falecido) return <Navigate to={`/recordacoes-publicas/${pessoa.id}`} replace />;

    const nascimento = dataBR(pessoa.data_nascimento);
    const falecimento = dataBR(pessoa.data_falecimento);
    const frase = nota?.frase || FRASES_SUGERIDAS[2];
    const cerimonias = nota?.cerimonias ?? [];
    const coroaLink = nota ? linkCoroaFlores(nota, pessoa.nome) : null;

    const pill =
        "inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-3 py-1.5 border bg-white transition hover:brightness-95";

    return (
        <div className="nota-pagina min-h-screen px-3 pt-6 pb-24 sm:px-4 sm:pt-10" style={{ background: "#f6f1e8" }}>
            <style>{CSS_IMPRESSAO}</style>
            <article
                className="nota-artigo relative w-full max-w-2xl mx-auto overflow-hidden font-serif rounded-[28px] px-5 pt-6 pb-8 sm:px-10 sm:pt-8 shadow-[0_10px_40px_rgba(140,110,60,0.12)]"
                style={{ background: COR.fundo, border: `1.5px solid ${COR.moldura}`, color: COR.texto }}
            >
                <Raminho style={{ bottom: "6px", left: "2px", transform: "rotate(185deg) scaleX(-1)" }} />
                <Raminho style={{ bottom: "6px", right: "2px", transform: "rotate(185deg)" }} />

                {/* Cabeçalho */}
                <header className="flex items-start justify-between gap-4">
                    <img src={logoVerde} alt="Legado" className="h-9 sm:h-11" />
                    <p className="italic text-xs sm:text-sm text-right leading-snug max-w-[200px]" style={{ color: COR.suave }}>
                        Porque toda vida merece ser lembrada com carinho!
                    </p>
                </header>

                {/* Foto com coroa */}
                <div className="nota-foto relative mx-auto mt-6" style={{ width: COROA, height: COROA }}>
                    <Coroa size={COROA} />
                    <div
                        className="absolute rounded-full overflow-hidden"
                        style={{
                            top: (COROA - FOTO) / 2,
                            left: (COROA - FOTO) / 2,
                            width: FOTO,
                            height: FOTO,
                            border: "5px solid #ffffff",
                            boxShadow: "0 6px 18px rgba(47,107,92,0.18)",
                            background: "#eef3f1",
                        }}
                    >
                        {pessoa.imagem_url ? (
                            <img src={pessoa.imagem_url} alt={pessoa.nome} className="w-full h-full object-cover" />
                        ) : (
                            <div className="w-full h-full flex items-center justify-center" style={{ color: "#c2d3cc" }}>
                                <User className="h-14 w-14" />
                            </div>
                        )}
                    </div>
                </div>

                {/* Nome, datas, frase */}
                <div className="text-center mt-3">
                    <h1 className="text-3xl sm:text-4xl font-bold leading-tight break-words" style={{ color: COR.titulo }}>
                        {pessoa.nome}
                    </h1>
                    {(nascimento || falecimento) && (
                        <p className="mt-2 flex justify-center gap-5 text-base" style={{ color: COR.suave }}>
                            {nascimento && <span aria-label={`Nascimento ${nascimento}`}>★ {nascimento}</span>}
                            {falecimento && <span aria-label={`Falecimento ${falecimento}`}>✝ {falecimento}</span>}
                        </p>
                    )}
                    <p className="mt-4 mx-auto max-w-md text-lg sm:text-xl italic leading-relaxed">“{frase}”</p>
                </div>

                <div className="nota-divisor my-6">
                    <Divisor />
                </div>

                {/* Cerimônias */}
                {cerimonias.length > 0 ? (
                    <section className={`grid gap-3.5 ${cerimonias.length > 1 ? "sm:grid-cols-2" : ""}`}>
                        {cerimonias.map((c, i) => {
                            const agenda = linkAgenda(c, pessoa.nome);
                            const data = dataBR(c.data);
                            return (
                                <div
                                    key={i}
                                    className="bg-white rounded-[18px] px-4 py-4 text-center flex flex-col"
                                    style={{ border: `1px solid ${COR.moldura}` }}
                                >
                                    <p className="text-xs font-bold uppercase tracking-[0.12em]" style={{ color: COR.dourado }}>
                                        {c.tipo}
                                    </p>
                                    <p className="mt-1 text-lg font-bold leading-snug" style={{ color: COR.titulo }}>{localSemViuva(c.local)}</p>
                                    {(data || c.hora) && (
                                        <p className="mt-1 text-[15px]">{[data, c.hora && `${c.hora}h`].filter(Boolean).join(" · ")}</p>
                                    )}
                                    {c.endereco && (
                                        <p className="mt-1 text-[13px] leading-snug" style={{ color: COR.suave }}>{c.endereco}</p>
                                    )}
                                    <div className="nota-tela mt-auto pt-3 flex flex-wrap justify-center gap-2 font-sans">
                                        <a
                                            href={linkMaps(c)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={pill}
                                            style={{ borderColor: COR.moldura, color: COR.titulo }}
                                        >
                                            <Navigation className="h-3.5 w-3.5" /> Como chegar
                                        </a>
                                        {agenda && (
                                            <a
                                                href={agenda}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={pill}
                                                style={{ borderColor: COR.moldura, color: COR.titulo }}
                                            >
                                                <CalendarPlus className="h-3.5 w-3.5" /> Agenda
                                            </a>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </section>
                ) : (
                    <p className="text-center text-sm italic" style={{ color: COR.suave }}>
                        As informações sobre a cerimônia serão divulgadas em breve.
                    </p>
                )}

                {/* Convite de conforto */}
                <section
                    className="nota-convite mt-6 bg-white rounded-3xl px-5 py-6 sm:px-8 text-center"
                    style={{ border: `1px solid ${COR.moldura}`, boxShadow: "0 4px 14px rgba(201,169,110,0.12)" }}
                >
                    <h2 className="text-xl sm:text-2xl font-bold" style={{ color: COR.titulo }}>Deixe sua recordação 💙</h2>
                    <p className="mt-2 mx-auto max-w-md leading-relaxed">
                        Uma mensagem de carinho certamente levará conforto e alegria aos corações entristecidos da família.
                    </p>
                    <p className="nota-impressao hidden mt-3 font-sans text-sm font-semibold" style={{ color: COR.titulo }}>
                        {linkCompartilhamento(pessoa.id, pessoa.nome).replace(/^https:\/\//, "")}
                    </p>
                    <div className={`nota-tela mt-5 grid gap-3 font-sans ${coroaLink ? "sm:grid-cols-2" : ""}`}>
                        <button
                            type="button"
                            onClick={() => navigate(`/recordacoes-publicas/${pessoa.id}`)}
                            className="flex items-center justify-center gap-2 text-white font-bold py-3.5 rounded-2xl shadow-md transition hover:brightness-110 active:scale-[0.99]"
                            style={{ background: COR.titulo }}
                        >
                            <MessageCircleHeart className="h-5 w-5" /> Enviar condolência
                        </button>
                        {coroaLink && (
                            <a
                                href={coroaLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-center gap-2 bg-white font-bold py-3.5 rounded-2xl border-2 transition hover:brightness-95 active:scale-[0.99]"
                                style={{ borderColor: COR.titulo, color: COR.titulo }}
                            >
                                <Flower2 className="h-5 w-5" /> Enviar coroa de flores
                            </a>
                        )}
                    </div>
                </section>

                <div className="nota-tela mt-5 flex justify-center font-sans">
                    <button
                        type="button"
                        onClick={copiarLink}
                        className={pill}
                        style={{ borderColor: COR.moldura, color: COR.titulo }}
                        aria-live="polite"
                    >
                        {copiado ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                        {copiado ? "Link copiado!" : "Copiar link da homenagem"}
                    </button>
                </div>

                <p className="mt-6 text-center text-xs tracking-wide" style={{ color: COR.suave }}>
                    Instituto Legado e Conforto · legadoeconforto.com.br
                </p>
            </article>

            <button
                type="button"
                onClick={compartilhar}
                className="nota-tela fixed bottom-5 right-5 w-14 h-14 rounded-full text-white shadow-xl flex items-center justify-center transition hover:brightness-110 active:scale-95"
                style={{ background: COR.titulo }}
                aria-label="Compartilhar nota de falecimento"
            >
                <Share2 className="h-6 w-6" />
            </button>
        </div>
    );
}
