# Nômax · Formulário de aplicação

Porta de entrada da fase de Qualificação do funil. HTML, CSS e JavaScript puro, sem build.
As respostas vão para uma planilha Google Sheets via Google Apps Script e, opcionalmente, para um webhook.

## Arquivos

| Arquivo | Para quê |
|---|---|
| `index.html` | Formulário. Tem o comentário indicando onde entra o snippet do GTM. |
| `obrigado.html` + `obrigado.js` | Página de obrigado depois do envio. Mostra o primeiro nome, o código da aplicação e, quando existir, o botão para a carta ou a VSL. |
| `politica-de-privacidade.html` | Política de privacidade (LGPD). **Preencher razão social, CNPJ e e-mail** (marcados com borda tracejada). |
| `styles.css` | Identidade visual da Nômax. |
| `app.js` | Motor: navegação, validação, progresso salvo, origem, `lead_id`, envio, `dataLayer`. |
| `questions.js` | Perguntas, opções e etapas. **Editar aqui** para mudar o texto ou desligar uma pergunta (`ativo: false`). |
| `config.js` | URLs da carta, da VSL e do Apps Script. Chaves `PAGINA_OBRIGADO`, `PECA_OBRIGATORIA`, `MOSTRAR_FATURAMENTO`, `ENVIO_PARCIAL`. |
| `apps-script/Code.gs` | Recebe o envio e grava na aba Leads. Repassa ao webhook. |
| `apps-script/Painel.gs` | Versão original do painel (aba Geral). A planilha em uso tem uma versão ajustada no próprio Apps Script: se for atualizar, copie a de lá para cá. |

## Rodar localmente

```bash
python3 -m http.server 5173
```
Abrir `http://localhost:5173/?utm_source=instagram&utm_medium=organico&utm_campaign=teste&ref=ig_gabriel`.

Com `SHEETS_ENDPOINT` vazio, nada é enviado: os dados aparecem no console do navegador.

## Como as respostas ficam guardadas

1. **No aparelho do lead (localStorage):** o progresso é salvo a cada resposta. Se recarregar, retoma de onde parou.
2. **Na planilha, durante o preenchimento** (`ENVIO_PARCIAL: true`): logo depois do WhatsApp e no fim de cada etapa (Contato, Quem decide, O negócio...), a linha do lead é atualizada com `Preenchimento = Parcial`. Quem abandona no meio não se perde. São cerca de 7 envios por lead, para não sobrecarregar o Apps Script.
3. **Na planilha, no envio:** a escolha final ("Quero ler" / "Quero assistir") marca `Preenchimento = Completo`.
4. **Fila de reenvio:** o formulário guarda uma cópia das respostas até a planilha confirmar o recebimento. Se a conexão falhar, reenvia na próxima visita. Uma linha por `lead_id`, então reenviar não duplica.
5. **Webhook (opcional):** o Apps Script repassa a ficha completa para a URL configurada (veja abaixo).

## 1. Planilha e Apps Script

Planilha: **[NÔMAX] PLANILHAMENTO | Aplicações** (no Drive do José).

1. Abra a planilha → **Extensões → Apps Script**.
2. No editor, apague o conteúdo do `Code.gs` e cole o de `apps-script/Code.gs`.
3. Clique em **+ → Script**, chame de `Painel` e cole o conteúdo de `apps-script/Painel.gs`. Salve (Cmd+S).
4. **Configurações do projeto** (engrenagem): fuso horário `(GMT-03:00) São Paulo`.
5. No topo do editor, escolha a função **`montarPainel`** e clique em **Executar**. Autorize o acesso na primeira vez (Avançado → Acessar). Isso cria as abas **Geral**, **Leads** e **Aux** (oculta).
6. (Opcional) Rode **`testar`** para criar um lead de teste e ver o painel com dados. Depois apague a linha na aba Leads.
7. **Implantar → Nova implantação** → tipo **App da Web**:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
8. Copie a URL que termina em `/exec` e cole em `config.js`:
   ```js
   SHEETS_ENDPOINT: "https://script.google.com/macros/s/XXXX/exec",
   ```
9. Abra a URL `/exec` no navegador: deve mostrar `{"ok":true,...}`.

> **Atualizou o Code.gs?** Use **Implantar → Gerenciar implantações → editar (lápis) → Versão: Nova versão**. Assim a URL continua a mesma. "Nova implantação" gera outra URL.
>
> **Atualizou o Painel.gs?** Rode `montarPainel` de novo. Ele recria Geral e Aux e reformata a Leads sem apagar nenhum lead.

### Abas

- **Geral**: painel. Período (Hoje, Últimos 7 dias, Últimos 30 dias, Este mês, Mês passado, Tudo, Personalizado com De/Até), indicadores (aplicações, hoje, 7 dias, taxa de conclusão, sem origem), gráfico de leads por dia, rankings de origem (canal, campanha, perfil/ref, mídia, peça, termo), perfil dos leads (respostas do formulário), status e últimos leads. Tudo em fórmula: atualiza sozinho.
- **Leads**: uma linha por lead. As colunas **Status** (lista: Novo, Em contato, Qualificado, Ganho, Perdido) e **Observações** são do time: o formulário nunca escreve nelas. Lead novo entra como **Novo**.
- **Aux**: cálculos do painel. Oculta. Não editar.

### Colunas da aba Leads

Data, Status, Nome, WhatsApp, E-mail, Empresa, Site / Instagram, Papel, Quem decide, O que vende e para quem, Faturamento, Canais de aquisição, Investimento em mídia, Quem executa o marketing, Quem atende os leads, Peça, Preferência, Observações, utm_source, utm_medium, utm_campaign, utm_content, utm_term, ref, gclid, fbclid, last_utm_source, last_utm_medium, last_utm_campaign, Página de entrada, Referrer, Navegador, Possível duplicado, Preenchimento, Última etapa, Atualizado em, lead_id.

- **Preenchimento**: `Parcial` (parou no meio) ou `Completo`. **Última etapa** mostra onde o lead parou.
- **Possível duplicado = SIM**: o e-mail ou o WhatsApp já existe em outra linha. Não bloqueia o envio.
- O código acha cada coluna pelo nome do cabeçalho: dá para reordenar colunas sem quebrar nada (não renomeie os cabeçalhos).
- Perguntas novas no `questions.js` viram colunas novas no fim, sem mexer no Apps Script.

## 2. Webhook (quando for usar)

No editor do Apps Script: **Configurações do projeto → Propriedades do script → Adicionar propriedade**:

| Propriedade | Valor |
|---|---|
| `WEBHOOK_URL` | URL do webhook (n8n, Make, Zapier, CRM) |
| `WEBHOOK_PARCIAL` | `true` para receber também as parciais (opcional) |

Não precisa reimplantar. O webhook recebe um POST `application/json` com todas as colunas da linha e o campo `evento` (`aplicacao_completa` ou `aplicacao_parcial`). A ficha completa é enviada uma vez só por lead.

## 3. Publicar (GitHub → Vercel)

Repositório: `josesobrinho-code/nomax_form`.

1. Na Vercel: **Add New → Project**, importe o repositório.
2. Framework Preset: **Other**. Build Command: vazio. Output Directory: vazio (raiz).
3. Cada push na branch `main` publica de novo.

O `.vercelignore` impede que `apps-script/` e este README fiquem públicos no site.

### Antes de mandar tráfego real

- As faixas de faturamento e de investimento ainda são `[Faixa 1]`…`[Faixa 4]` (o lead vê isso). Para esconder: `MOSTRAR_FATURAMENTO: false` no `config.js` e `ativo: false` na pergunta `investimento_midia` do `questions.js`.
- Preencher razão social, CNPJ e e-mail na `politica-de-privacidade.html` (e revisar com o jurídico).
- A URL do Apps Script fica visível no `config.js` (é assim que formulários estáticos funcionam). O honeypot descarta bots simples.

## Depois do envio

- Com `PAGINA_OBRIGADO: true` (padrão), o lead vai para `obrigado.html?lead_id=...&pref=ler|assistir&utm_...`.
- Se `CARTA_URL` / `VSL_URL` estiverem preenchidas, a página de obrigado mostra o botão "Ler a carta" ou "Assistir ao vídeo", com `lead_id` e UTMs.
- Com `PAGINA_OBRIGADO: false` e as URLs preenchidas, o lead vai direto para a carta ou a VSL.
- Nome e e-mail nunca vão na URL. O primeiro nome passa para a página de obrigado só pela aba do navegador (sessionStorage).

## Origem do lead

Capturada na primeira visita e guardada no navegador: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `gclid`, `fbclid`, `ref`, `landing_url`, `referrer`.

- A primeira origem vence. Se o lead voltar com outra UTM, ela vai para `last_utm_*`.
- Se a primeira visita veio sem nenhum parâmetro, a primeira visita com parâmetros vira a origem principal.
- No redirecionamento: `CARTA_URL?lead_id=...&utm_source=...&utm_medium=...&utm_campaign=...&utm_content=...&utm_term=...&ref=...`

Sugestão de `ref` por entrada: `ig_gabriel`, `ig_matheus`, `yt_ep12`, `meta_<campanha>`, `google_<grupo>`.

## Eventos no dataLayer

| Evento | Quando | Dados |
|---|---|---|
| `form_start` | Clicou em Começar | `lead_id` |
| `form_step` | Cada pergunta vista | `step_id`, `step_number`, `lead_id` |
| `form_submit` | Escolheu ler/assistir | `preferencia`, `lead_id` |
| `generate_lead` | Envio concluído | `preferencia`, `lead_id` |
| `thank_you_view` | Página de obrigado aberta | `preferencia`, `lead_id` |

Para medir conversão no Meta e no Google Ads, use o evento `thank_you_view` ou a URL `/obrigado.html`.

## Checklist de teste

- [ ] Celular (360px, 390px) e desktop.
- [ ] Envio com `?utm_source=instagram&utm_medium=organico&utm_campaign=teste&ref=ig_gabriel` chega na planilha com a origem.
- [ ] Um envio por entrada: YouTube, Instagram, Meta Ads, Google Ads.
- [ ] "Quero ler" → `CARTA_URL`, "Quero assistir" → `VSL_URL`, ambos com `lead_id` e UTMs.
- [ ] Recarregar no meio retoma de onde parou.
- [ ] Abandonar no meio deixa a linha com `Preenchimento = Parcial`.
- [ ] Painel (aba Geral) mostra o lead de teste no período e na origem certa.
- [ ] Dois envios com o mesmo e-mail marcam `possivel_duplicado`.
- [ ] Mesmo `lead_id` atualiza a linha.
- [ ] Validações de e-mail, WhatsApp e URL.
- [ ] Navegação por teclado (Enter, A/B/C, Tab).
- [ ] `prefers-reduced-motion`.
- [ ] `dataLayer` com os 4 eventos.

## Pendências

1. Gabriel aprovar as perguntas (principalmente 8, 10 e 13).
2. Faixas de faturamento e de investimento em mídia (hoje `[Faixa 1]`…`[Faixa 4]`).
3. URLs definitivas da carta e da VSL.
4. Link da política de privacidade (`POLITICA_URL` no `config.js`).
5. Domínio final.
