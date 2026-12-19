# Demanda — Jornada Cirúrgica (GastroClínica)

> Origem: alinhamento de 01/12/26 com Francisco e Gabriel (processos da Gastro).
> Base técnica: módulo **Medicina Preventiva** (`src/modules/medicina-preventiva`, painel `src/admin-parceiro`, tabelas `mp_*`).

---

## 1. Resumo em uma frase

A Gastro quer acompanhar o paciente cirúrgico **do cadastro da indicação até 30 dias depois da cirurgia**, com mensagens automáticas em datas certas (régua), pendências que o paciente responde por botão, e alertas para a clínica quando algo sai do normal.

O que falta de verdade no sistema é **uma coisa só**: o conceito de **"cirurgia" com data**, e uma **régua de mensagens/tarefas relativa a essa data** (D-1, D0, D+1, D+4, D+7, D+12, D+30). Quase todo o resto já existe e só precisa ser ligado a ela.

---

## 2. O que já temos (e serve)

| Recurso existente | Onde | Atende |
|---|---|---|
| Agenda da clínica + consultas do paciente (com status) | `mp_consultas`, `AgendaPage`, migration 015 | itens 3, 5, 15, 17 |
| Paciente pode lançar a própria consulta | migration 015 (`auth_id = auth.uid()`) | item 3 (anestesista) |
| Exames com campo `laboratorio`, anexo de laudo, lançados pela clínica ou paciente | `mp_exames`, `ExamesPage`, `ExamesParceiroPage` | item 4 |
| Lembrete automático de consulta (pg_cron de hora em hora, dias/hora configuráveis) | migration 014, `LembretesPage` | modelo técnico para a régua (itens 2, 6, 7, 9, 14, 16) |
| Sino in-app + **push no celular** (PWA) | `mp_notificacoes`, migration 029, `api/push.ts` | canal de entrega de todas as mensagens |
| Mensagem da clínica para o paciente com anexo (foto/vídeo/pdf) | `mp_enviar_mensagem_clinica` (016) | item 9 (orientações) |
| Campanhas com vídeo/pdf/link | `mp_campanhas` (017) | base para item 8 (vídeos) |
| Registro de sintomas com catálogo por clínica, `gravidade_padrao` (baixa/média/alta), foto, notificação à clínica | `mp_sintomas_catalogo`, `mp_registros_sintomas`, `SintomasRecebidosPage` | itens 11, 12 |
| Unidades com WhatsApp/telefone | `mp_unidades` | item 12.1 |
| Logo do parceiro cadastrada | `parceiros.logo_url` (`EditarParceiro`) | item 18 |
| Termo de consentimento (LGPD) | `mp_consentimentos` | pré-requisito |

**Limitação importante:** "mensagem disparada" hoje = **sino + push do app**. WhatsApp é só **link `wa.me`** que a pessoa toca para enviar manualmente. Não há envio automático por WhatsApp.

---

## 3. Solicitações → demandas

Legenda: ✅ já existe · 🟡 existe, precisa ajuste · 🔴 novo · ❓ precisa decisão da Gastro

### Fase 1 — Pré-operatório (ainda volta à Gastro)

| # | Pedido | Situação | Demanda |
|---|---|---|---|
| 0 | "Encaminhar a primeira mensagem" | 🔴 | **D1. Mensagem de boas-vindas** ao cadastrar a cirurgia (texto configurável pela clínica). ❓ Qual o texto? |
| — | "Aba específica de cirurgia" | 🔴 | **D2. Aba "Minha cirurgia"** no app do paciente — só aparece se houver cirurgia ativa. Mostra data, hospital, etapas (checklist) e linha do tempo. |
| 1 | Indicação cadastrada pela equipe | 🔴 | **D3. Cadastro de cirurgia no painel** (`mp_cirurgias`): paciente, procedimento, cirurgião, hospital, data prevista (pode ficar em branco até a liberação), horário de jejum, status (`indicada → guia_liberada → agendada → realizada → alta → concluída / cancelada`). |
| 2 | Lembrete da guia no dia seguinte + botões "encaminhei / aguardando liberação / liberado / não fiz" | 🔴 | **D4. Pendências com resposta por botão** (`mp_cirurgia_etapas`): cada etapa tem opções de resposta, data da resposta e "relembrar em X dias se não resolvido". Painel mostra quem está travado. |
| 3 | Avaliação cardiológica e anestésica, lembrada na aba consultas; anestesista o próprio paciente agenda; botões feito/não feito | 🟡 | Mesmo mecanismo do D4 (etapas "avaliação cardiológica" e "avaliação anestésica") + atalho "já agendei → informar data" que cria a consulta (já permitido pela 015). |
| 4 | Exames — só informar a clínica | ✅/🟡 | Já existe. Ajuste: rótulo "Clínica/laboratório onde fez" e etapa "exames pré-op" no checklist apontando para a aba Exames. |
| 5 | Lembrete de voltar à Gastro | ✅ | Consulta lançada pela equipe + lembrete automático (014). Nada novo. |

### Fase 2 — Hospital (não volta mais à Gastro)

| # | Pedido | Situação | Demanda |
|---|---|---|---|
| 6 | Véspera: "sua cirurgia é amanhã, coma até tal hora", programado tipo planner | 🔴 | **D5. Régua de mensagens da cirurgia** — modelos por clínica com `dias_relativos` (‑1, 0, +1, +4…), hora de envio e texto com variáveis (`{paciente}`, `{hora_jejum}`, `{hospital}`). Mesmo motor cron da 014. |
| 7 | No dia: reforçar + desejar boa cirurgia + **confirmação de leitura** | 🟡 | `lida` já existe, mas só marca ao abrir o sino. **D6. Botão "Li e entendi"** em mensagens que exigem confirmação, com data/hora gravada e lista no painel de quem **não** confirmou. |
| 8 | Lugar para vídeos que acalmam e explicam a cirurgia | 🟡 | **D7. Conteúdos da cirurgia** — biblioteca por clínica (vídeo/pdf/link) exibida na aba "Minha cirurgia", opcionalmente filtrada por procedimento. Reaproveita upload/estrutura das campanhas. ❓ Vídeos hospedados no app ou link YouTube/Vimeo não listado? (recomendado: link, por custo de storage). |

### Fase 3 — Pós-operatório

| # | Pedido | Situação | Demanda |
|---|---|---|---|
| 9 | D+1: mensagem com orientações anexadas; "se quiser impresso pode pedir" | 🟡 | Régua D5 com anexo (PDF de orientações por procedimento) + **botão "Quero impresso"** que notifica a clínica. |
| 10 | Atendimento pós-op e alta — "Você já está em casa?" | 🔴 | **D8. Pergunta de alta** via etapa com botão (Sim / Ainda no hospital). "Sim" marca a cirurgia como `alta` e **inicia a contagem do pós-alta**. Equipe também pode marcar alta no painel. ❓ A régua pós-op conta a partir da cirurgia ou da alta? |
| 11 | Sintomas específicos → mensagem automática "Vá para o hospital" + clínica notificada | 🟡 | `gravidade_padrao` existe, mas não dispara nada. **D9. Sinal de alarme**: sintoma marcado como alarme → tela imediata "Procure o pronto-atendimento / ligue 192" + notificação **urgente** (push) para a equipe. ⚠️ Lista de sintomas e texto **validados pelo médico responsável**. |
| 12 | Mensagem lembrando de usar o registro de sintomas | 🟡 | Régua D5 (ex.: D+2) com link direto para a tela de sintomas. |
| 12.1 | Tirar WhatsApp; mostrar "entre em contato pelo fone xxxx" | 🟡 | **D10. Canal de contato configurável** por clínica/unidade: WhatsApp ou telefone (botão "Ligar", `tel:`). Hoje a `SintomasPage` sempre oferece WhatsApp. |
| 13 | — | — | (item pulado na ata) |
| 14 | Pesquisa de sintomas no D+4 (alimentando, água, diarreia, estufado, banheiro) | 🔴 | **D11. Questionário simples** (sim/não + observação) disparado pela régua. Respostas ficam no prontuário do app; respostas críticas viram alerta para a equipe (mesma lógica do D9). ❓ "Eles vão enviar a pesquisa": formulário próprio deles (link) ou perguntas dentro do app? |
| 15 | Retorno D+7 agendado pela equipe | ✅ | Agenda existente. Opcional: ao registrar a cirurgia, sugerir a data do retorno. |
| 16 | Pesquisa de satisfação (atendimento + app) no D+12 | 🔴 | Usa o mesmo D11 (NPS 0–10 + comentário) ou link externo. |
| 17 | D+30 consulta para resultado anatomopatológico | ✅ | Agenda existente. Opcional: etapa "agendar retorno do anatomopatológico" criada automaticamente. |
| 18 | Botão "Centro Médico GastroClínica" + logo | 🟡 | **D12. Marca da clínica no app** do paciente (logo no cabeçalho do módulo, já cadastrada). ❓ O botão leva para onde (site, telefone, endereço)? |

---

## 4. O que realmente é pertinente (e o que não)

**Pertinente e de alto valor**
- Cirurgia + régua de mensagens (D3, D5): é o coração do pedido; sem isso nada é "automático".
- Pendências com botão (D4): resolve o principal gargalo (guia, cardiologista, anestesista) e dá à equipe uma visão de quem está travado.
- Sinal de alarme (D9): maior impacto em segurança do paciente.

**Pertinente, mas pode ser simples**
- Confirmação de leitura (D6), "Quero impresso", "Você já está em casa?" — são variações do mesmo botão de resposta do D4.
- Vídeos (D7) — começar com links.

**Cuidado / repensar**
- **WhatsApp automático**: se a Gastro espera que as mensagens cheguem pelo WhatsApp sozinhas, isso é **WhatsApp Business API** (custo por conversa, modelos aprovados pela Meta, fornecedor). Fora do escopo atual. Hoje entregamos por **push + sino**, que exige o paciente ter instalado o app e ativado avisos (iPhone só com o app na Tela de Início). Precisa ficar claro na reunião.
- **"Vá para o hospital" automático** tem responsabilidade clínica: o texto e a lista de sintomas devem vir assinados pelo médico; o app não substitui atendimento de urgência.
- **Pesquisas** (14 e 16): se eles já têm formulário, um link resolve no curto prazo; formulário nativo só vale se quiserem os dados e alertas dentro do painel.
- Itens 5, 15 e 17 **já funcionam hoje** — dá para demonstrar sem desenvolvimento.

---

## 5. Proposta de entrega

| Entrega | Conteúdo | Tamanho |
|---|---|---|
| **E1 — Base da cirurgia** | D3 cadastro no painel, D2 aba "Minha cirurgia", D4 etapas com botões (guia, cardio, anestesia, exames), D1 boas-vindas, D12 logo | G |
| **E2 — Régua automática** | D5 modelos D‑1/D0/D+1/… com cron, D6 "Li e entendi", anexo de orientações + "Quero impresso", painel de quem não confirmou | M |
| **E3 — Pós-alta e segurança** | D8 "Já está em casa?", D9 sinais de alarme, D10 telefone em vez de WhatsApp, lembrete de registrar sintomas | M |
| **E4 — Pesquisas e conteúdo** | D11 questionário D+4 e satisfação D+12, D7 biblioteca de vídeos | M |

Tamanho: P ≈ até 2 dias · M ≈ 3–5 dias · G ≈ 1–2 semanas (estimativa inicial, antes do refinamento).

### Modelo de dados previsto (novo)

```
mp_cirurgias           titular_id, parceiro_id, unidade_id, procedimento, cirurgiao, hospital,
                       data_cirurgia TIMESTAMPTZ, jejum_ate TIME, data_alta, status, observacoes
mp_cirurgia_etapas     cirurgia_id, tipo (guia|cardio|anestesia|exames|alta|...), titulo,
                       opcoes JSONB, resposta, respondido_em, relembrar_dias, ordem
mp_regua_modelos       parceiro_id, procedimento (opcional), dias_relativos INT, base (cirurgia|alta),
                       hora TIME, titulo, texto, anexo_url, exige_confirmacao BOOL, acao (link|questionario)
mp_regua_envios        cirurgia_id, modelo_id, enviado_em, confirmado_em   (UNIQUE cirurgia+modelo)
mp_questionarios / mp_questionario_respostas   (E4)
mp_conteudos           parceiro_id, procedimento, tipo (video|pdf|link), titulo, url, ordem   (E4)
mp_sintomas_catalogo   + alarme BOOLEAN, mensagem_alarme TEXT   (E3)
mp_unidades/config     + canal_contato (whatsapp|telefone)       (E3)
```

Tudo com RLS no padrão atual (`mp_can_access` / `mp_parceiro_pode_acessar`) e push pelo gatilho da 029, sem mudança na infraestrutura.

---

## 6. Perguntas para Francisco e Gabriel

1. As mensagens precisam chegar **pelo WhatsApp** ou o **app (push + sino)** atende? (define custo e prazo)
2. A régua pós-operatória conta a partir da **data da cirurgia** ou da **alta**?
3. Quais sintomas são **sinal de alarme** e qual o texto exato da orientação? (validação médica)
4. A pesquisa do D+4 e a de satisfação: **link deles** ou **perguntas no app**?
5. Os vídeos: eles já têm (YouTube/arquivo)? São por tipo de cirurgia?
6. Botão "Centro Médico GastroClínica": abre o quê?
7. Textos de cada mensagem (boas-vindas, véspera, dia, D+1, lembrete de sintomas) e orientações em PDF por procedimento.
8. Quem da equipe cadastra a cirurgia e quem recebe os alertas (todos da equipe ou só alguns)?
9. "Lembre de comer até tal hora": o horário de jejum é fixo por procedimento ou definido por paciente?

---

## 7. Status da implementação

| Entrega | Situação | Onde |
|---|---|---|
| E1 — Base da cirurgia | ✅ feito (migration 039 aplicada) | Painel → Cirurgias · App → Minha cirurgia |
| E2 — Régua automática | ✅ feito (migration 040) | Painel → Cirurgias → Mensagens automáticas |
| E3 — Pós-alta e segurança | ✅ feito (migration 040) | “Já está em casa?”, Cadastro de sintomas → Sinal de alarme, Cirurgias → Configurações |
| E4 — Pesquisas e conteúdo | ✅ feito (migration 040) | Pesquisas D+4 e D+12 na régua · Cirurgias → Vídeos e links |

**Como ficou (decisões provisórias, todas editáveis pela clínica no painel):**
- Cada mensagem da régua escolhe se conta da **cirurgia** ou da **alta** (responde a pergunta 2 sem travar).
- Régua padrão: D-1 18h (véspera + jejum, “Li e entendi”), D0 6h (boa cirurgia, “Li e entendi”), D+1 10h (orientações + “Quero impresso”), D+1 16h (“Você já está em casa?”), D+1 da alta 10h (lembrete de registrar sintomas), D+4 10h (pesquisa de recuperação com alertas), D+12 10h (satisfação 0–10).
- “Sim, já estou em casa” marca a cirurgia como **alta** e inicia as mensagens contadas da alta.
- Cirurgia com data passada há 12h sai de “Data marcada” para “Realizada” sozinha (param os lembretes do pré-operatório).
- Sinal de alarme: a clínica marca quais sintomas são alarme; o paciente vê a orientação + botões “Ligar 192” e “Ligar para a clínica”; a equipe recebe aviso **URGENTE** (push). Nenhum sintoma vem marcado de fábrica — **precisa da lista validada pelo médico**.
- Canal de contato: WhatsApp, telefone ou ambos (vale para todo o app). Site da clínica vira botão com o nome dela em “Minha cirurgia”.
- Pesquisa também pode ser **link externo** (ação “Abrir um link”), se a Gastro preferir o formulário dela.

**Ainda depende da Gastro:** textos finais de cada mensagem e PDFs de orientação por procedimento; lista de sintomas de alarme e texto validados pelo médico; vídeos; canal de contato (telefone?); link do botão “Centro Médico GastroClínica”. WhatsApp automático continua fora do escopo (push + sino no app).
