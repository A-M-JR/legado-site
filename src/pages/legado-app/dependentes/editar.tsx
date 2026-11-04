// src/pages/legado-app/dependentes/editar.tsx

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "../../../lib/supabaseClient";
import { validarCPF } from "../../../utils/validarCPF";
import { dataISOParaBR, isTelefoneValido, limparNome, maskCPF, maskDataBR, maskTelefone } from "@/lib/masks";
import { isValidDateBR } from '../../../utils/formatDateToBR';
import { ArrowLeft, CheckCircle, Camera, Image as ImageIcon } from "lucide-react";
import LegadoNav, { LEGADO_NAV_ESPACO } from "@/components/legado/LegadoNav";
import "@/styles/legado-app.css";
import { mensagemErro } from "@/lib/erros";
import { useVoltar } from "@/hooks/use-voltar";
import { uploadImagem } from "@/lib/uploadImage";
import { validateImageType } from "@/lib/validation";

export default function EditarDependentePage() {
    const { id } = useParams();
    const voltarSeguro = useVoltar();

    // Estados dos campos
    const [nome, setNome] = useState("");
    const [telefone, setTelefone] = useState("");
    const [cpf, setCpf] = useState("");
    const [dataNascimento, setDataNascimento] = useState("");
    const [imagem, setImagem] = useState<File | null>(null);
    const [imagemAtual, setImagemAtual] = useState<string | null>(null);
    const [imagemPreview, setImagemPreview] = useState<string | null>(null);

    // Usuário mestre (admin dependente)
    const [isMaster, setIsMaster] = useState(false);
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);

    // Alerta
    const [alerta, setAlerta] = useState("");

    // Carregar dependente
    useEffect(() => {
        (async () => {
            if (!id) return;
            const { data, error } = await supabase
                .from("dependentes")
                .select("*")
                .eq("id", id)
                .single();

            if (error || !data) {
                setAlerta("Erro ao carregar dados.");
                return;
            }
            setNome(data.nome);
            setTelefone(maskTelefone(data.telefone ?? ""));
            
            // Formatar data de nascimento para DD/MM/AAAA
            // Cadastros antigos guardam dd/MM/aaaa; os novos, ISO.
            if (data.data_nascimento) setDataNascimento(dataISOParaBR(data.data_nascimento));
            
            setImagemAtual(data.imagem_url || null);
            setCpf(maskCPF(data.cpf || ""));
            setIsMaster(data.usuario_mestre || false);
            setEmail(data.email || "");
        })();
    }, [id]);

    // Upload imagem
    function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (file) {
            // Só o formato aqui: o tamanho é reduzido no envio (antes recusava foto de celular acima de 1MB).
            const erroTipo = validateImageType(file);
            if (erroTipo) {
                setAlerta(erroTipo);
                return;
            }
            setAlerta("");
            setImagem(file);
            setImagemPreview(URL.createObjectURL(file));
        }
    }

    // Salvar
    async function handleSalvar(e: React.FormEvent) {
        e.preventDefault();

        if (!limparNome(nome) || !telefone || !dataNascimento) {
            setAlerta("Preencha todos os campos obrigatórios.");
            return;
        }

        if (!isTelefoneValido(telefone)) {
            setAlerta("Telefone inválido. Informe DDD + número.");
            return;
        }

        if (!isValidDateBR(dataNascimento)) {
            setAlerta('Data de nascimento inválida!');
            return;
        }

        if (cpf && !validarCPF(cpf)) {
            setAlerta("CPF inválido.");
            return;
        }

        setLoading(true);

        try {
            let imagemUrl = imagemAtual;

            if (imagem && id) {
                // Comprime (HEIC vira JPEG) e envia.
                let motivo = "";
                const url = await uploadImagem({
                    file: imagem,
                    bucket: "dependentes",
                    folder: "perfil",
                    filename: `dependente_${id}_${Date.now()}.jpg`,
                    onErro: (m) => (motivo = m),
                });
                if (!url) throw new Error(motivo || "Não foi possível enviar a foto.");
                imagemUrl = url;
            }

            // Converte data para formato ISO
            const [d, m, y] = dataNascimento.split("/");
            const dataISO = `${y}-${m}-${d}`;

            // Atualiza dados no banco
            const { data: atualizados, error: updateError } = await supabase
                .from("dependentes")
                .update({
                    nome: limparNome(nome),
                    telefone,
                    cpf: cpf || null,
                    data_nascimento: dataISO,
                    usuario_mestre: isMaster,
                    email: isMaster ? email : null,
                    imagem_url: imagemUrl,
                })
                .eq("id", id)
                .select("id");

            if (updateError) throw updateError;
            // 0 linhas = nada foi gravado (sem permissão ou cadastro removido).
            if (!atualizados?.length) throw new Error("Não foi possível salvar. Você não tem permissão ou o cadastro foi removido.");

            setAlerta("Dados salvos com sucesso!");
            setTimeout(() => voltarSeguro(), 1600);

        } catch (error: any) {
            setAlerta("Erro ao salvar alterações: " + mensagemErro(error));
        } finally {
            setLoading(false);
        }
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
                        <CheckCircle size={20} className="text-tema-titulo" />
                    </div>
                </div>
                
                {/* Título */}
                <div className="text-center space-y-1 animate-in fade-in duration-700">
                    <h2 className="text-2xl font-bold tracking-tight text-tema-titulo">Editar Dependente</h2>
                    <p className="text-base text-tema-texto opacity-80">Atualize as informações da pessoa</p>
                </div>

                {/* Form Card */}
                <form
                    className="bg-white rounded-2xl p-6 shadow-lg border border-tema-borda animate-in zoom-in-95 duration-300 space-y-5"
                    onSubmit={handleSalvar}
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
                                ) : imagemAtual ? (
                                    <img
                                        src={imagemAtual}
                                        alt="Dependente"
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
                            Alterar foto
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
                                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" />
                                Salvando...
                            </>
                        ) : (
                            <>
                                <CheckCircle size={20} /> Salvar Alterações
                            </>
                        )}
                    </button>

                    {/* Alerta */}
                    {alerta && (
                        <div
                            className={`p-4 rounded-xl font-semibold text-sm text-center animate-in slide-in-from-top duration-300 ${
                                alerta.toLowerCase().includes("sucesso") || alerta.toLowerCase().includes("salvos")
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