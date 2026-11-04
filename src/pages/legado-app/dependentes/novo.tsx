// src/pages/legado-app/dependentes/novo.tsx
import { useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { Plus, Image as ImageIcon, ArrowLeft, Loader2, Camera } from "lucide-react";
import "@/styles/legado-app.css";
import { validarCPF } from "../../../utils/validarCPF";
import { isTelefoneValido, limparNome, maskCPF, maskDataBR, maskTelefone } from "@/lib/masks";
import LegadoNav, { LEGADO_NAV_ESPACO } from "@/components/legado/LegadoNav";
import { isValidDateBR } from '../../../utils/formatDateToBR';
import { mensagemErro } from "@/lib/erros";
import { useVoltar } from "@/hooks/use-voltar";
import { toast } from "@/hooks/use-toast";
import { uploadImagem } from "@/lib/uploadImage";
import { validateImageType } from "@/lib/validation";

export default function NovoDependentePage() {
    const voltarSeguro = useVoltar();
    const [nome, setNome] = useState("");
    const [telefone, setTelefone] = useState("");
    const [cpf, setCpf] = useState("");
    const [dataNascimento, setDataNascimento] = useState("");
    const [imagem, setImagem] = useState<File | null>(null);
    const [imagemPreview, setImagemPreview] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [alerta, setAlerta] = useState<string | null>(null);

    // Comprime (foto de celular tem 3–8 MB; HEIC vira JPEG) e envia; devolve a URL pública.
    async function enviarFoto(file: File, dependenteId: string, onErro: (m: string) => void) {
        return uploadImagem({
            file,
            bucket: "dependentes",
            folder: "perfil",
            filename: `dependente_${dependenteId}_${Date.now()}.jpg`,
            onErro,
        });
    }

    function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (file) {
            // Só o formato aqui: o tamanho é reduzido no envio (antes recusava foto de celular acima de 1MB).
            const erroTipo = validateImageType(file);
            if (erroTipo) {
                setAlerta(erroTipo);
                return;
            }
            setAlerta(null);
            setImagem(file);
            setImagemPreview(URL.createObjectURL(file));
        }
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        setAlerta(null);

        if (!limparNome(nome) || !telefone || !dataNascimento) {
            setAlerta("Preencha todos os campos obrigatórios.");
            setLoading(false);
            return;
        }

        if (!isTelefoneValido(telefone)) {
            setAlerta("Telefone inválido. Informe DDD + número.");
            setLoading(false);
            return;
        }

        if (!isValidDateBR(dataNascimento)) {
            setAlerta("Data de nascimento inválida.");
            setLoading(false);
            return;
        }

        if (cpf && !validarCPF(cpf)) {
            setAlerta("CPF inválido.");
            setLoading(false);
            return;
        }

        // Busca o titular logado
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            setAlerta("Usuário não autenticado.");
            setLoading(false);
            return;
        }
        // Mesmo critério do menu: familiar usa o titular_id do usuarios_app; titular usa o próprio cadastro.
        const { data: perfil, error: perfilError } = await supabase
            .from("usuarios_app")
            .select("titular_id")
            .eq("auth_id", user.id)
            .maybeSingle();
        const { data: titularData, error: titularError } = perfilError
            ? { data: null, error: perfilError }
            : perfil?.titular_id
                ? await supabase.from("titulares").select("id").eq("id", perfil.titular_id).maybeSingle()
                : await supabase.from("titulares").select("id").eq("auth_id", user.id).maybeSingle();

        if (titularError) {
            setAlerta(mensagemErro(titularError, "Não foi possível carregar seu cadastro. Tente de novo."));
            setLoading(false);
            return;
        }
        if (!titularData) {
            setAlerta("Titular não encontrado.");
            setLoading(false);
            return;
        }

        // Converte data para formato ISO
        const [d, m, y] = dataNascimento.split("/");
        const dataISO = `${y}-${m}-${d}`;

        // Cadastra o dependente
        const { data: dependenteResult, error: insertError } = await supabase
            .from("dependentes")
            .insert({
                nome: limparNome(nome),
                telefone,
                cpf: cpf || null,
                data_nascimento: dataISO,
                id_titular: titularData.id,
            })
            .select("id")
            .single();

        if (insertError || !dependenteResult) {
            setAlerta(mensagemErro(insertError, "Erro ao cadastrar dependente."));
            setLoading(false);
            return;
        }

        // Upload da imagem, se houver
        // O dependente já foi salvo: se a foto falhar, avisa por toast (o alerta da tela some ao voltar).
        if (imagem) {
            let motivo = "";
            const imagemUrl = await enviarFoto(imagem, dependenteResult.id, (m) => (motivo = m));
            let fotoOk = false;
            if (imagemUrl) {
                const { data: atualizados, error: updateError } = await supabase
                    .from("dependentes")
                    .update({ imagem_url: imagemUrl })
                    .eq("id", dependenteResult.id)
                    .select("id");
                fotoOk = !updateError && !!atualizados?.length;
                if (updateError) motivo = updateError.message;
            }
            if (!fotoOk) {
                toast({
                    title: "Dependente cadastrado, mas a foto não foi salva",
                    description: `${motivo ? mensagemErro(motivo) + " " : ""}Você pode colocar a foto depois, em Editar.`,
                    variant: "destructive",
                });
            }
        }

        setLoading(false);
        voltarSeguro();
    }

    return (
        <div className={`legado-app-wrapper min-h-screen flex flex-col items-center px-4 pt-6 bg-gradient-to-b from-tema-fundo-topo to-tema-fundo-base ${LEGADO_NAV_ESPACO}`}>
            <div className="w-full max-w-md md:max-w-xl space-y-6">

                {/* Top Bar - Botão Voltar */}
                <div className="flex items-center justify-between animate-in fade-in slide-in-from-top duration-500">
                    <button
                        onClick={() => voltarSeguro()}
                        className="flex items-center gap-1.5 text-tema-titulo font-bold text-sm bg-white/50 backdrop-blur-sm px-3 py-2 rounded-xl hover:bg-white transition-all active:scale-95 shadow-sm"
                    >
                        <ArrowLeft size={18} />
                        Voltar
                    </button>
                    <div className="opacity-20">
                        <Plus size={20} className="text-tema-titulo" />
                    </div>
                </div>

                {/* Título */}
                <div className="text-center space-y-1 animate-in fade-in duration-700">
                    <h2 className="text-2xl font-bold tracking-tight text-tema-titulo">Novo Dependente</h2>
                    <p className="text-base text-tema-texto opacity-80">Adicione uma pessoa importante à sua história</p>
                </div>

                {/* Form Card */}
                <form
                    className="bg-white rounded-2xl p-6 shadow-lg border border-tema-borda animate-in zoom-in-95 duration-300 space-y-5"
                    onSubmit={handleSubmit}
                    autoComplete="off"
                >
                    {/* Imagem de perfil */}
                    <div className="flex flex-col items-center pb-4 border-b border-tema-borda">
                        <div className="relative group mb-4">
                            <label htmlFor="fileInput" className="cursor-pointer">
                                {imagemPreview ? (
                                    <img
                                        src={imagemPreview}
                                        alt="Preview"
                                        className="rounded-full w-28 h-28 object-cover border-4 border-tema-primaria shadow-lg group-hover:opacity-90 transition-all"
                                    />
                                ) : (
                                    <div className="bg-gradient-to-br from-tema-claro-2 to-tema-borda rounded-full w-28 h-28 flex items-center justify-center border-4 border-tema-primaria shadow-lg group-hover:scale-105 transition-all">
                                        <Camera size={40} className="text-tema-primaria" />
                                    </div>
                                )}
                                <input
                                    id="fileInput"
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleImageChange}
                                />
                            </label>
                            {/* Badge de edição */}
                            <div className="absolute bottom-1 right-1 bg-tema-primaria p-2 rounded-full border-3 border-white shadow-md group-hover:scale-110 transition-transform">
                                <Camera size={16} className="text-white" />
                            </div>
                        </div>
                        <button
                            type="button"
                            className="flex items-center gap-2 px-5 py-2 rounded-xl text-tema-destaque bg-tema-destaque-claro font-bold text-sm hover:bg-tema-borda-forte transition-all active:scale-95 shadow-sm"
                            onClick={() => document.getElementById("fileInput")?.click()}
                        >
                            <ImageIcon size={18} />
                            Selecionar foto
                        </button>
                    </div>

                    {/* Campos */}
                    <div className="space-y-4">
                        <div>
                            <label className="legado-form-label text-base">Nome completo *</label>
                            <input
                                className="legado-input text-base"
                                value={nome}
                                onChange={(e) => setNome(e.target.value)}
                                placeholder="Digite o nome"
                            />
                        </div>

                        <div>
                            <label className="legado-form-label text-base">Telefone *</label>
                            <input
                                className="legado-input text-base"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel-national"
                                value={telefone}
                                onChange={(e) => setTelefone(maskTelefone(e.target.value))}
                                placeholder="(99) 99999-9999"
                                maxLength={15}
                            />
                        </div>

                        <div>
                            <label className="legado-form-label text-base">CPF (opcional)</label>
                            <input
                                className="legado-input text-base"
                                inputMode="numeric"
                                value={cpf}
                                onChange={(e) => setCpf(maskCPF(e.target.value))}
                                placeholder="999.999.999-99"
                                maxLength={14}
                            />
                        </div>

                        <div>
                            <label className="legado-form-label text-base">Data de nascimento *</label>
                            <input
                                className="legado-input text-base"
                                inputMode="numeric"
                                value={dataNascimento}
                                onChange={(e) => setDataNascimento(maskDataBR(e.target.value))}
                                placeholder="DD/MM/AAAA"
                                maxLength={10}
                            />
                        </div>
                    </div>

                    {/* Botão de submit */}
                    <button
                        type="submit"
                        className="legado-button w-full flex items-center justify-center gap-2 mt-6 text-base py-3.5 shadow-lg hover:shadow-xl transition-all"
                        disabled={loading}
                    >
                        {loading ? (
                            <>
                                <Loader2 size={20} className="animate-spin" />
                                Cadastrando...
                            </>
                        ) : (
                            <>
                                <Plus size={20} /> Cadastrar Dependente
                            </>
                        )}
                    </button>

                    {/* Alerta */}
                    {alerta && (
                        <div
                            className={`p-4 rounded-xl font-semibold text-sm text-center animate-in slide-in-from-top duration-300 ${alerta.toLowerCase().includes("sucesso") || alerta.toLowerCase().includes("cadastrado")
                                    ? "bg-emerald-50 text-emerald-700 border-2 border-emerald-200"
                                    : "bg-red-50 text-red-700 border-2 border-red-200"
                                }`}
                        >
                            {alerta}
                        </div>
                    )}
                </form>
            </div>
            <LegadoNav />
        </div>
    );
}