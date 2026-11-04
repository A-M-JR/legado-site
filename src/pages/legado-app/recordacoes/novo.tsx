import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle, Loader2 } from "lucide-react";
import { supabase } from "../../../lib/supabaseClient";
import "@/styles/legado-app.css";
import LegadoLayout from "@/components/legado/LegadoLayout";
import { temaMemorial } from "@/lib/legadoTema";
import RecordacaoForm, { type HomenageadoInfo } from "@/components/recordacoes/RecordacaoForm";
import { useVoltar } from "@/hooks/use-voltar";
import { comLimite, FalhaDeRede } from "@/lib/sessao";
import { mensagemErro } from "@/lib/erros";

// Vídeo de até 15 MB em 4G fraco leva mais que os 12 s padrão.
const LIMITE_VIDEO_MS = 120_000;
const LIMITE_FOTO_MS = 60_000;

export default function NovaRecordacaoPage({ embedded = false }: { embedded?: boolean }) {
  const { id } = useParams();
  const voltarSeguro = useVoltar();

  const [loading, setLoading] = useState(false);
  const [loadingPerson, setLoadingPerson] = useState(true);
  const [successVisible, setSuccessVisible] = useState(false);
  const [homenageado, setHomenageado] = useState<HomenageadoInfo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!id) return;
      setLoadingPerson(true);
      let { data } = await supabase.from("dependentes").select("*").eq("id", id).maybeSingle();
      if (!data) {
        const result = await supabase.from("titulares").select("*").eq("id", id).maybeSingle();
        data = result.data;
      }
      if (!data) {
        setErro("Não foi possível carregar o perfil.");
      } else {
        setHomenageado(data);
      }
      setLoadingPerson(false);
    })();
  }, [id]);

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
    setLoading(true);
    setErro(null);

    // Arquivo já enviado: se a recordação não for gravada, é apagado (não fica órfão no armazenamento).
    let pathEnviado: string | null = null;
    let gravou = false;
    // Insert que estourou o tempo pode ter gravado mesmo assim: aí o arquivo não é apagado.
    let talvezGravou = false;

    try {
      let imagemUrl: string | null = null;

      if (file) {
        // Foto chega já reduzida pelo RecordacaoForm (HEIC vira JPEG).
        const ext = file.name.split(".").pop() || "bin";
        const fileName = `recordacao_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const path = `recordacoes/${fileName}`;

        const { error: uploadError } = await comLimite(
          supabase.storage.from("recordacoes").upload(path, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type || undefined,
          }),
          file.type.startsWith("video/") ? LIMITE_VIDEO_MS : LIMITE_FOTO_MS
        );
        if (uploadError) throw uploadError;
        pathEnviado = path;

        const { data: urlData } = supabase.storage.from("recordacoes").getPublicUrl(path);
        imagemUrl = urlData?.publicUrl || null;
      }

      const remetente = anonimo ? "Anônimo" : nome.trim();
      const { error } = await comLimite(
        supabase.from("recordacoes").insert({
          dependente_id: id,
          mensagem: `${mensagem}\n\n– ${remetente}`,
          imagem_url: imagemUrl,
        })
      );
      if (error) throw error;
      gravou = true;

      setSuccessVisible(true);
      setTimeout(() => {
        setSuccessVisible(false);
        voltarSeguro();
      }, 1400);
    } catch (e) {
      console.error("Erro ao salvar recordação:", e);
      if (pathEnviado && e instanceof FalhaDeRede) talvezGravou = true;
      // O banco devolve avisos em português (ex.: mensagem longa demais): mostra esses; erro técnico vira genérico.
      setErro(
        e instanceof FalhaDeRede
          ? "A internet está lenta e o envio não terminou. Tente de novo."
          : mensagemErro(e, "Não foi possível salvar sua recordação.")
      );
    } finally {
      if (pathEnviado && !gravou && !talvezGravou) {
        supabase.storage
          .from("recordacoes")
          .remove([pathEnviado])
          .then(
            () => undefined,
            () => undefined
          );
      }
      setLoading(false);
    }
  }

  return (
    <LegadoLayout
      embedded={embedded}
      showBack={!embedded}
      title="Nova recordação"
      subtitle={homenageado ? `Para ${homenageado.nome}` : "Compartilhe uma mensagem especial"}
    >
      {loadingPerson ? (
        <div className="flex justify-center py-12 text-tema-primaria">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : erro && !homenageado ? (
        <p className="text-center text-red-600 py-8">{erro}</p>
      ) : homenageado ? (
        <>
          <RecordacaoForm person={homenageado} loading={loading} tema={temaMemorial ? "memorial" : "padrao"} onSubmit={handleSubmit} />
          {erro && (
            <p className="mt-4 text-sm text-red-600 text-center">{erro}</p>
          )}
        </>
      ) : null}

      {successVisible && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-8 max-w-xs w-full shadow-2xl flex flex-col items-center gap-3">
            <CheckCircle size={48} className="text-emerald-600" />
            <p className="text-emerald-700 font-bold text-lg">Recordação enviada 💙</p>
          </div>
        </div>
      )}
    </LegadoLayout>
  );
}
