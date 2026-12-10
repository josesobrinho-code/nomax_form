/**
 * Nômax · Formulário de aplicação → Google Sheets (+ webhook opcional)
 *
 * O que faz:
 * - Recebe o POST do formulário (JSON enviado como text/plain).
 * - Grava na aba "Leads". Cria o cabeçalho se a aba estiver vazia.
 * - Uma linha por lead_id: se já existir, ATUALIZA a linha (upsert).
 *   Respostas parciais vão completando a mesma linha até virar "Completo".
 * - Marca "Possível duplicado" = SIM quando o e-mail ou o WhatsApp já existem em outra linha.
 * - Não mexe nas colunas do time (Status e Observações), só preenche Status = "Novo" em lead novo.
 * - Repassa a ficha para um webhook (opcional), configurado em Propriedades do script:
 *     WEBHOOK_URL      = URL do webhook (n8n, Make, Zapier, CRM...). Vazio = desligado.
 *     WEBHOOK_PARCIAL  = "true" para repassar também as respostas parciais.
 *
 * O painel (aba Geral) é montado pelo Painel.gs (função montarPainel).
 * Passo a passo de publicação: ver README.md.
 */

const ABA = 'Leads';
const FUSO = 'America/Sao_Paulo';
const LIMITE_TEXTO = 5000;

// [id usado no código e no webhook, rótulo mostrado no cabeçalho da planilha]
// A ordem é a da planilha. O código acha cada coluna pelo rótulo, então dá para
// reordenar as colunas na planilha sem quebrar nada. Perguntas novas entram sozinhas no fim.
const COLUNAS = [
  ['data_hora', 'Data'],
  ['status_lead', 'Status'],                 // preenchido pelo time (lista suspensa)
  ['nome', 'Nome'],
  ['whatsapp', 'WhatsApp'],
  ['email', 'E-mail'],
  ['empresa', 'Empresa'],
  ['site_instagram', 'Site / Instagram'],
  ['papel', 'Papel'],
  ['decisor', 'Quem decide'],
  ['oferta', 'O que vende e para quem'],
  ['faturamento', 'Faturamento'],
  ['canais', 'Canais de aquisição'],
  ['investimento_midia', 'Investimento em mídia'],
  ['executa_marketing', 'Quem executa o marketing'],
  ['atende_leads', 'Quem atende os leads'],
  ['peca_url', 'Peça'],
  ['preferencia', 'Preferência'],
  ['observacoes', 'Observações'],            // preenchido pelo time
  ['utm_source', 'utm_source'],
  ['utm_medium', 'utm_medium'],
  ['utm_campaign', 'utm_campaign'],
  ['utm_content', 'utm_content'],
  ['utm_term', 'utm_term'],
  ['ref', 'ref'],
  ['gclid', 'gclid'],
  ['fbclid', 'fbclid'],
  ['last_utm_source', 'last_utm_source'],
  ['last_utm_medium', 'last_utm_medium'],
  ['last_utm_campaign', 'last_utm_campaign'],
  ['landing_url', 'Página de entrada'],
  ['referrer', 'Referrer'],
  ['user_agent', 'Navegador'],
  ['possivel_duplicado', 'Possível duplicado'],
  ['preenchimento', 'Preenchimento'],        // Parcial ou Completo
  ['ultima_etapa', 'Última etapa'],
  ['atualizado_em', 'Atualizado em'],
  ['lead_id', 'lead_id']
];

// Colunas que só o time edita: o formulário nunca escreve nelas.
const COLUNAS_DO_TIME = ['status_lead', 'observacoes'];
const STATUS_LEAD = ['Novo', 'Em contato', 'Qualificado', 'Ganho', 'Perdido'];

// Campos do payload que não viram coluna.
const IGNORAR = ['website', 'data_hora_cliente', 'status'];

const ROTULO_PARA_ID = {};
const ID_PARA_ROTULO = {};
COLUNAS.forEach(function (c) { ROTULO_PARA_ID[c[1]] = c[0]; ROTULO_PARA_ID[c[0]] = c[0]; ID_PARA_ROTULO[c[0]] = c[1]; });

/* ------------------------------------------------------------------ */

function doPost(e) {
  let dados;
  try {
    dados = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, erro: 'json_invalido' });
  }

  // Honeypot: bot preencheu o campo escondido. Responde ok e descarta.
  if (dados.website) return json_({ ok: true });

  const leadId = String(dados.lead_id || '').trim();
  if (!/^[a-z0-9]{6,40}$/i.test(leadId)) return json_({ ok: false, erro: 'lead_id_invalido' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, erro: 'ocupado' });

  let resultado;
  try {
    resultado = gravar_(dados, leadId);
  } finally {
    lock.releaseLock();
  }

  encaminharWebhook_(resultado);
  return json_({ ok: true, lead_id: leadId, preenchimento: resultado.registro.preenchimento });
}

// Teste rápido no navegador: abrir a URL do Web App deve mostrar {"ok":true,...}
function doGet() {
  return json_({ ok: true, servico: 'nomax-formulario-aplicacao' });
}

/* ------------------------------------------------------------------ */

function gravar_(dados, leadId) {
  const aba = obterAba_();
  const ids = garantirCabecalho_(aba, dados);   // ids das colunas, na ordem da planilha
  const col = {};
  ids.forEach(function (c, i) { col[c] = i; });

  const ultimaLinha = aba.getLastRow();
  const valores = ultimaLinha > 1 ? aba.getRange(2, 1, ultimaLinha - 1, ids.length).getValues() : [];

  let idx = -1;
  for (let i = 0; i < valores.length; i++) {
    if (String(valores[i][col.lead_id]) === leadId) { idx = i; break; }
  }

  const agora = new Date();
  const linha = idx >= 0 ? valores[idx].slice() : new Array(ids.length).fill('');
  const preenchAntes = idx >= 0 ? String(linha[col.preenchimento] || '').toLowerCase() : '';
  const etapaAntes = idx >= 0 ? linha[col.ultima_etapa] : '';

  // Mescla: valor novo não vazio substitui; vazio não apaga o que já existe.
  Object.keys(dados).forEach(function (k) {
    if (IGNORAR.indexOf(k) > -1 || COLUNAS_DO_TIME.indexOf(k) > -1 || !(k in col)) return;
    const v = limpar_(dados[k]);
    if (v !== '') linha[col[k]] = v;
  });

  // Preenchimento nunca volta de Completo para Parcial (um parcial atrasado não estraga a ficha).
  const completo = preenchAntes === 'completo' || String(dados.status || '').toLowerCase() === 'completo';
  linha[col.preenchimento] = completo ? 'Completo' : 'Parcial';
  if (preenchAntes === 'completo' && String(dados.status || '').toLowerCase() !== 'completo') {
    linha[col.ultima_etapa] = etapaAntes;
  }

  linha[col.lead_id] = leadId;
  if (idx < 0) {
    linha[col.data_hora] = agora;
    if ('status_lead' in col) linha[col.status_lead] = STATUS_LEAD[0]; // "Novo"
  }
  linha[col.atualizado_em] = agora;

  // Possível duplicado: mesmo e-mail ou mesmo WhatsApp em OUTRA linha. Não bloqueia.
  const email = String(linha[col.email] || '').trim().toLowerCase();
  const tel = digitos_(linha[col.whatsapp]);
  const duplicado = valores.some(function (v, i) {
    if (i === idx) return false;
    const mesmoEmail = email && String(v[col.email] || '').trim().toLowerCase() === email;
    const mesmoTel = tel.length >= 10 && digitos_(v[col.whatsapp]) === tel;
    return mesmoEmail || mesmoTel;
  });
  linha[col.possivel_duplicado] = duplicado ? 'SIM' : '';

  if (idx >= 0) aba.getRange(idx + 2, 1, 1, ids.length).setValues([linha]);
  else aba.appendRow(linha);

  const registro = {};
  ids.forEach(function (c, i) { registro[c] = linha[i]; });

  return {
    registro: registro,
    virouCompleto: preenchAntes !== 'completo' && registro.preenchimento === 'Completo'
  };
}

function obterAba_() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  return planilha.getSheetByName(ABA) || planilha.insertSheet(ABA);
}

// Cria o cabeçalho na aba vazia. Se faltar alguma coluna (pergunta nova), acrescenta no fim.
// Devolve a lista de ids na ordem das colunas da planilha.
function garantirCabecalho_(aba, dados) {
  if (aba.getLastRow() === 0) {
    aba.getRange(1, 1, 1, COLUNAS.length).setValues([COLUNAS.map(function (c) { return c[1]; })]);
    aba.setFrozenRows(1);
  }
  const largura = Math.max(aba.getLastColumn(), 1);
  const rotulos = aba.getRange(1, 1, 1, largura).getValues()[0].map(String).filter(function (c) { return c; });
  const ids = rotulos.map(function (r) { return ROTULO_PARA_ID[r] || r; });

  const candidatos = COLUNAS.map(function (c) { return c[0]; }).concat(Object.keys(dados || {}));
  const faltando = candidatos.filter(function (c, i, arr) {
    return arr.indexOf(c) === i && IGNORAR.indexOf(c) === -1 && ids.indexOf(c) === -1;
  });
  if (faltando.length) {
    aba.getRange(1, ids.length + 1, 1, faltando.length)
      .setValues([faltando.map(function (c) { return ID_PARA_ROTULO[c] || c; })]);
    return ids.concat(faltando);
  }
  return ids;
}

/* ------------------------------------------------------------------ */

function encaminharWebhook_(resultado) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('WEBHOOK_URL');
  if (!url) return;

  const r = resultado.registro;
  const completo = r.preenchimento === 'Completo';
  const parcialLigado = props.getProperty('WEBHOOK_PARCIAL') === 'true';
  // Ficha completa: repassa uma vez só (quando vira Completo). Parciais: só se ligado.
  if (completo && !resultado.virouCompleto) return;
  if (!completo && !parcialLigado) return;

  const corpo = Object.assign({ evento: completo ? 'aplicacao_completa' : 'aplicacao_parcial' }, r);
  try {
    const res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(corpo),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() >= 300) console.error('Webhook respondeu ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  } catch (err) {
    console.error('Falha no webhook: ' + err);
  }
}

/* ------------------------------------------------------------------ */

// Texto limpo e protegido contra fórmula (=, +, -, @ no início viram texto).
function limpar_(v) {
  if (v === null || v === undefined) return '';
  let s = String(v).trim().slice(0, LIMITE_TEXTO);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function digitos_(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length > 11 && d.indexOf('55') === 0) d = d.slice(2);
  return d;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */

// Rode no editor (botão Executar) para criar uma linha de teste e conferir a planilha.
function testar() {
  const id = 'teste' + Math.random().toString(36).slice(2, 8);
  const r1 = gravar_({ lead_id: id, status: 'parcial', ultima_etapa: 'email', nome: 'Teste Nômax (apagar)', whatsapp: '(11) 98765-4321', email: 'teste@nomax.com.br', utm_source: 'instagram', utm_medium: 'organico', utm_campaign: 'teste', ref: 'ig_gabriel' }, id);
  const r2 = gravar_({ lead_id: id, status: 'completo', ultima_etapa: 'preferencia', empresa: 'Empresa Teste', papel: 'Fundador ou sócio', canais: 'Meta Ads, Indicação', preferencia: 'Quero ler' }, id);
  console.log(JSON.stringify(r1.registro));
  console.log(JSON.stringify(r2.registro));
}
