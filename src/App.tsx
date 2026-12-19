import { Suspense, useLayoutEffect } from 'react'
import { lazyComRecarga } from './lib/carregarTela'
import { ErroTela } from './components/ErroTela'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { ThemeProvider } from "./components/ThemeProvider"
import PrivateRoute from './components/PrivateRoute'
import { Toaster } from "@/components/ui/toaster";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen">
    <div className="h-10 w-10 border-4 border-legado-primary/30 border-t-legado-primary rounded-full animate-spin" />
  </div>
);

const Home = lazyComRecarga(() => import('./pages/recordacoes-publicas/Home'))
const RecordacaoPublica = lazyComRecarga(() => import('./pages/recordacoes-publicas/[id]'))
const Sucesso = lazyComRecarga(() => import('./pages/recordacoes-publicas/sucesso'))
const NotaFalecimentoPage = lazyComRecarga(() => import('./pages/nota/[id]'))
const EditarNotaFalecimentoPage = lazyComRecarga(() => import('./pages/legado-app/nota/editar'))
const ConsultaRecordacao = lazyComRecarga(() => import('./pages/consulta-recordacao'))
const Privacidade = lazyComRecarga(() => import('./pages/privacidade'))
const Login = lazyComRecarga(() => import('./pages/legado-app/login'))
const RedefinirSenha = lazyComRecarga(() => import('./pages/legado-app/redefinir-senha'))
const MenuPage = lazyComRecarga(() => import('./pages/legado-app/menu/page'))
const CadastroTitular = lazyComRecarga(() => import('./pages/legado-app/titulares/novo'))
const EditarTitularPage = lazyComRecarga(() => import("./pages/legado-app/titulares/editar"))
const EditarDependentePage = lazyComRecarga(() => import('./pages/legado-app/dependentes/editar'))
const NovaRecordacaoPage = lazyComRecarga(() => import('./pages/legado-app/recordacoes/novo'))
const RecordacoesListPage = lazyComRecarga(() => import('./pages/legado-app/recordacoes/list'))
const NovoDependentePage = lazyComRecarga(() => import('./pages/legado-app/dependentes/novo'))
const AcolhimentoPage = lazyComRecarga(() => import('./pages/legado-app/parcerias/acalme-coracao'))
const DiarioListPage = lazyComRecarga(() => import('./pages/legado-app/diario/DiarioListPage'))
const DiarioFormPage = lazyComRecarga(() => import('./pages/legado-app/diario/DiarioFormPage'))
const ExercicioDetailPage = lazyComRecarga(() => import('./pages/legado-app/exercicios/ExercicioDetailPage'))
const ExerciciosListPage = lazyComRecarga(() => import('./pages/legado-app/exercicios/ExerciciosListPage'))
const ExerciciosHistoricoPage = lazyComRecarga(() => import('./pages/legado-app/exercicios/ExerciciosHistoricoPage'))
const SelecaoModulosPage = lazyComRecarga(() => import('./pages/legado-app/selecao-modulos/page'))
const AdminLayout = lazyComRecarga(() => import('./admin/AdminLayout'))
const ParceirosPage = lazyComRecarga(() => import('./admin/parceiro/ParceirosPage'))
const TitularesPage = lazyComRecarga(() => import('./admin/titulares/TitularesPage'))
const BloqueadoPage = lazyComRecarga(() => import('./BloqueadoPage'))
const AdminDashboard = lazyComRecarga(() => import('./admin/AdminDashboard'))
const ConfiguracoesPage = lazyComRecarga(() => import('./admin/configuracoes/page'))
const AdminParceiroDashboard = lazyComRecarga(() => import('./admin-parceiro/dashboard'))
const ParceiroLayout = lazyComRecarga(() => import('./admin-parceiro/ParceiroLayout'))
const MelhorIdadeLayout = lazyComRecarga(() => import('./modules/melhor-idade/components/MelhorIdadeLayout'))
const MiHomePage = lazyComRecarga(() => import('./modules/melhor-idade/pages/HomePage'))
const SaudePage = lazyComRecarga(() => import('./modules/melhor-idade/pages/SaudePage'))
const CuidadoPage = lazyComRecarga(() => import('./modules/melhor-idade/pages/CuidadoPage'))
const ReceitasPage = lazyComRecarga(() => import('./modules/melhor-idade/pages/ReceitasPage'))
const MiFamiliaPage = lazyComRecarga(() => import('./modules/melhor-idade/pages/FamiliaPage'))
const MiHistoriasPage = lazyComRecarga(() => import('./modules/melhor-idade/pages/HistoriasPage'))
const MiFamiliaMemoriasPage = lazyComRecarga(() => import('./modules/melhor-idade/pages/FamiliaMemoriasPage'))
const MiPerfilPage = lazyComRecarga(() => import('./modules/melhor-idade/pages/PerfilPage'))
const MiRecordacaoPublicaPage = lazyComRecarga(() => import('./pages/mi-recordacao-publica'))
const MpLayout = lazyComRecarga(() => import('./modules/medicina-preventiva/components/MpLayout'))
const MpHomePage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/HomePage'))
const MpRotinaPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/RotinaPage'))
const MpReceitasConsultasPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/ReceitasConsultasPage'))
const MpExamesPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/ExamesPage'))
const MpSintomasPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/SintomasPage'))
const MpFamiliaPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/FamiliaPage'))
const MpFamiliaMensagensPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/FamiliaMensagensPage'))
const MpMensagemPublicaPage = lazyComRecarga(() => import('./pages/mp-mensagem-publica'))
const ParceiroAgendaPage = lazyComRecarga(() => import('./admin-parceiro/pages/AgendaPage'))
const ParceiroSintomasPage = lazyComRecarga(() => import('./admin-parceiro/pages/SintomasRecebidosPage'))
const ParceiroCatalogoSintomasPage = lazyComRecarga(() => import('./admin-parceiro/pages/CatalogoSintomasPage'))
const ParceiroExamesPage = lazyComRecarga(() => import('./admin-parceiro/pages/ExamesParceiroPage'))
const ParceiroLembretesPage = lazyComRecarga(() => import('./admin-parceiro/pages/LembretesPage'))
const ParceiroReceitasPage = lazyComRecarga(() => import('./admin-parceiro/pages/ReceitasParceiroPage'))
const ParceiroCampanhasPage = lazyComRecarga(() => import('./admin-parceiro/pages/CampanhasPage'))
const ParceiroUnidadesPage = lazyComRecarga(() => import('./admin-parceiro/pages/UnidadesPage'))
const ParceiroEquipePage = lazyComRecarga(() => import('./admin-parceiro/pages/EquipePage'))
const ParceiroCirurgiasPage = lazyComRecarga(() => import('./admin-parceiro/pages/CirurgiasPage'))
const MpCirurgiaPage = lazyComRecarga(() => import('./modules/medicina-preventiva/pages/CirurgiaPage'))

// Erro numa tela mostra "Tentar de novo" em vez de tela branca; trocar de rota limpa o erro.
function TelaComProtecao({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()
  return <ErroTela chave={pathname}>{children}</ErroTela>
}

// Trocar de tela volta ao topo. Sem isto a tela nova abria no ponto em que a anterior estava rolada
// (ex.: Home lá embaixo → login), e no iPhone isso aparecia como tela branca até rolar.
// Desliga o scroll suave (html { scroll-behavior: smooth }) só para este salto.
function VoltarAoTopo() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    const html = document.documentElement
    const anterior = html.style.scrollBehavior
    html.style.scrollBehavior = 'auto'
    window.scrollTo(0, 0)
    html.style.scrollBehavior = anterior
  }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider />
      <VoltarAoTopo />
      <TelaComProtecao>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/recordacoes-publicas/:id" element={<RecordacaoPublica />} />
          <Route path="/recordacoes-publicas/sucesso/:id" element={<Sucesso />} />
          <Route path="/nota/:id" element={<NotaFalecimentoPage />} />
          <Route path="/melhor-idade/memoria/:titularId/:pessoaId" element={<MiRecordacaoPublicaPage />} />
          <Route path="/medicina-preventiva/mensagem/:titularId/:pessoaId" element={<MpMensagemPublicaPage />} />
          <Route path="/consulta-recordacao" element={<ConsultaRecordacao />} />
          <Route path="/privacidade" element={<Privacidade />} />
          <Route path="/legado-app/login" element={<Login />} />
          <Route path="/legado-app/redefinir-senha" element={<RedefinirSenha />} />
          <Route path="/legado-app/titulares/novo" element={<CadastroTitular />} />
          <Route path="/bloqueado" element={<BloqueadoPage />} />

          <Route element={<PrivateRoute />}>
            <Route path="/legado-app/selecao-modulos" element={<SelecaoModulosPage />} />

            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="/admin/parceiros" replace />} />
              <Route path="dashboard" element={<AdminDashboard />} />
              <Route path="parceiros" element={<ParceirosPage />} />
              <Route path="titulares" element={<TitularesPage />} />
              <Route path="configuracoes" element={<ConfiguracoesPage />} />
            </Route>

            <Route path="/admin-parceiro" element={<ParceiroLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<AdminParceiroDashboard />} />
              <Route path="agenda" element={<ParceiroAgendaPage />} />
              <Route path="cirurgias" element={<ParceiroCirurgiasPage />} />
              <Route path="sintomas" element={<ParceiroSintomasPage />} />
              <Route path="sintomas/catalogo" element={<ParceiroCatalogoSintomasPage />} />
              <Route path="exames" element={<ParceiroExamesPage />} />
              <Route path="receitas" element={<ParceiroReceitasPage />} />
              <Route path="lembretes" element={<ParceiroLembretesPage />} />
              <Route path="campanhas" element={<ParceiroCampanhasPage />} />
              <Route path="unidades" element={<ParceiroUnidadesPage />} />
              <Route path="equipe" element={<ParceiroEquipePage />} />
            </Route>

            <Route path="/medicina-preventiva" element={<MpLayout />}>
              <Route index element={<MpHomePage />} />
              <Route path="cirurgia" element={<MpCirurgiaPage />} />
              <Route path="minha-rotina" element={<MpRotinaPage />} />
              <Route path="receitas-consultas" element={<MpReceitasConsultasPage />} />
              <Route path="exames-laudos" element={<MpExamesPage />} />
              <Route path="sintomas" element={<MpSintomasPage />} />
              <Route path="familia" element={<MpFamiliaPage />} />
              <Route path="familia/:id" element={<MpFamiliaMensagensPage />} />
              <Route path="consultas" element={<Navigate to="/medicina-preventiva/receitas-consultas" replace />} />
              <Route path="exames" element={<Navigate to="/medicina-preventiva/exames-laudos" replace />} />
            </Route>

            <Route path="/legado-app/menu" element={<MenuPage />} />
            <Route path="/legado-app/titulares/editar/:id" element={<EditarTitularPage />} />
            <Route path="/legado-app/dependentes/editar/:id" element={<EditarDependentePage />} />
            <Route path="/legado-app/dependentes/novo" element={<NovoDependentePage />} />
            <Route path="/legado-app/recordacoes/list/:id" element={<RecordacoesListPage />} />
            <Route path="/legado-app/recordacoes/nova/:id" element={<NovaRecordacaoPage />} />
            <Route path="/legado-app/nota/editar/:id" element={<EditarNotaFalecimentoPage />} />
            <Route path="/legado-app/parcerias/acalme-coracao" element={<AcolhimentoPage />} />
            <Route path="/legado-app/diario" element={<DiarioListPage />} />
            <Route path="/legado-app/diario/novo" element={<DiarioFormPage />} />
            <Route path="/legado-app/diario/editar/:id" element={<DiarioFormPage />} />
            <Route path="/legado-app/exercicios/:id" element={<ExercicioDetailPage />} />
            <Route path="/legado-app/exercicios" element={<ExerciciosListPage />} />
            <Route path="/legado-app/exercicios/historico" element={<ExerciciosHistoricoPage />} />

            <Route path="/melhor-idade" element={<MelhorIdadeLayout />}>
              <Route index element={<MiHomePage />} />
              <Route path="minha-rotina" element={<CuidadoPage />} />
              <Route path="meu-cuidado" element={<ReceitasPage />} />
              <Route path="historias" element={<MiHistoriasPage />} />
              <Route path="historias/novo" element={<Navigate to="/melhor-idade/historias" replace />} />
              <Route path="historias/editar/:id" element={<Navigate to="/melhor-idade/historias" replace />} />
              <Route path="familia" element={<MiFamiliaPage />} />
              <Route path="familia/:id" element={<MiFamiliaMemoriasPage />} />
              <Route path="perfil" element={<MiPerfilPage />} />
              <Route path="familia/nova/:id" element={<Navigate to="/melhor-idade/familia" replace />} />
              <Route
                path="apoio-orientacao"
                element={
                  <AcolhimentoPage
                    embedded
                    pageTitle="Conteúdo de apoio e orientação"
                    pageSubtitle={
                      <>
                        <strong className="text-[#007080]">Você não está sozinho</strong>
                        <span className="block text-sm text-[#4f665a]">
                          Vídeos e orientações para cuidar de si com carinho.
                        </span>
                      </>
                    }
                  />
                }
              />
              <Route path="meu-dia" element={<Navigate to="/melhor-idade/minha-rotina" replace />} />
              <Route path="mensagens" element={<Navigate to="/melhor-idade/familia" replace />} />
              <Route path="momentos" element={<Navigate to="/melhor-idade/historias" replace />} />
              <Route path="apoio" element={<Navigate to="/melhor-idade/apoio-orientacao" replace />} />
              <Route path="agenda" element={<Navigate to="/melhor-idade/minha-rotina" replace />} />
              <Route path="receitas" element={<Navigate to="/melhor-idade/meu-cuidado" replace />} />
              <Route path="saude" element={<SaudePage />} />
              <Route path="onboarding" element={<Navigate to="/melhor-idade" replace />} />
              <Route path="diario" element={<Navigate to="/melhor-idade/historias" replace />} />
              <Route path="equipe" element={<Navigate to="/melhor-idade/apoio-orientacao" replace />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
      </TelaComProtecao>
      <Toaster />
      <ConfirmDialogHost />
    </BrowserRouter>
  )
}
