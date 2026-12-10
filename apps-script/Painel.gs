/**
 * Nômax · Painel de leads (aba Geral) + formatação da aba Leads
 *
 * Rode UMA VEZ a função montarPainel (Executar no editor do Apps Script).
 * Pode rodar de novo quando quiser: ela recria as abas Geral e Aux e reformata a Leads,
 * sem apagar nenhum lead.
 *
 * Tudo no painel é fórmula: ele se atualiza sozinho quando chega lead novo.
 * Depende do Code.gs (mesmo projeto): ABA, FUSO, COLUNAS, STATUS_LEAD, garantirCabecalho_, obterAba_.
 */

// Paleta da Nômax (só estas)
const COR = {
  night: '#000051', white: '#FFFFFF', coral: '#FF714D',
  field: '#F4F4F7', hair: '#DCDCE4', muted: '#56566B'
};
const FONTE = 'DM Sans';

const PERIODOS = ['Hoje', 'Últimos 7 dias', 'Últimos 30 dias', 'Este mês', 'Mês passado', 'Tudo', 'Personalizado'];
const LINHAS_POR_TABELA = 6;

// Tabelas de ranking. tipo: 'grupo' (agrupa valores), 'multi' (separa por vírgula),
// 'lista' (contagem de uma lista fixa). base: % sobre aplicações completas ou sobre a soma da tabela.
// É função (e não constante) porque usa STATUS_LEAD do Code.gs, e a ordem de carga dos arquivos não é garantida.
function secoes_() { return [
  {
    titulo: 'De onde vêm os leads', legenda: 'Aplicações completas no período, por origem.',
    pares: [
      [{ id: 'utm_source', titulo: 'Canal', sub: 'utm_source' }, { id: 'utm_campaign', titulo: 'Campanha', sub: 'utm_campaign' }],
      [{ id: 'ref', titulo: 'Perfil ou episódio', sub: 'ref' }, { id: 'utm_medium', titulo: 'Mídia', sub: 'utm_medium' }],
      [{ id: 'utm_content', titulo: 'Peça ou anúncio', sub: 'utm_content' }, { id: 'utm_term', titulo: 'Termo ou grupo de busca', sub: 'utm_term' }]
    ]
  },
  {
    titulo: 'Quem são os leads', legenda: 'Respostas das aplicações completas no período.',
    pares: [
      [{ id: 'papel', titulo: 'Papel na empresa' }, { id: 'decisor', titulo: 'Quem decide' }],
      [{ id: 'faturamento', titulo: 'Faturamento mensal' }, { id: 'investimento_midia', titulo: 'Investimento em mídia' }],
      [{ id: 'canais', titulo: 'Como atrai clientes', sub: 'pode marcar mais de um', tipo: 'multi' }, { id: 'executa_marketing', titulo: 'Quem executa o marketing' }],
      [{ id: 'atende_leads', titulo: 'Quem atende os leads' }, { id: 'preferencia', titulo: 'Como prefere conhecer' }]
    ]
  },
  {
    titulo: 'Andamento', legenda: 'Status comercial e quem terminou a aplicação.',
    pares: [
      [{ id: 'status_lead', titulo: 'Status do lead', sub: 'aba Leads', tipo: 'lista', lista: STATUS_LEAD },
       { id: 'preenchimento', titulo: 'Preenchimento', sub: 'completas e parciais', tipo: 'lista', lista: ['Completo', 'Parcial'], base: 'soma', todos: true }]
    ]
  }
]; }

/* ================================================================== */

function montarPainel() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(FUSO);
  ss.setSpreadsheetLocale('pt_BR');

  const leads = obterAba_();
  const ids = garantirCabecalho_(leads, {});
  formatarLeads_(leads, ids);

  // Aux e Geral são recriadas do zero (não guardam dados próprios)
  const aux = recriarAba_(ss, 'Aux');
  const geral = recriarAba_(ss, 'Geral');

  criarIntervalos_(ss, leads, ids, aux);
  const mapa = montarAux_(aux);
  montarGeral_(geral, aux, leads, mapa);

  // Ordem das abas: Geral, Leads, Aux (oculta)
  ss.setActiveSheet(geral); ss.moveActiveSheet(1);
  ss.setActiveSheet(leads); ss.moveActiveSheet(2);
  ss.setActiveSheet(aux); ss.moveActiveSheet(3);
  aux.hideSheet();

  // Remove a aba padrão vazia ("Página1" / "Sheet1")
  ss.getSheets().forEach(function (s) {
    const n = s.getName();
    if ([ABA, 'Geral', 'Aux'].indexOf(n) === -1 && s.getLastRow() === 0 && ss.getSheets().length > 3) ss.deleteSheet(s);
  });

  ss.setActiveSheet(geral);
  SpreadsheetApp.flush();
}

function recriarAba_(ss, nome) {
  const antiga = ss.getSheetByName(nome);
  if (antiga) ss.deleteSheet(antiga);
  return ss.insertSheet(nome);
}

/* ------------------------------------------------------------------ */
/* Intervalos nomeados: as fórmulas usam L_<COLUNA> em vez de letras,
   então mover colunas na aba Leads não quebra o painel. */

function nomeIntervalo_(id) {
  return 'L_' + String(id).toUpperCase().replace(/[^A-Z0-9_]/g, '_');
}

function criarIntervalos_(ss, leads, ids, aux) {
  const nossos = ids.map(nomeIntervalo_).concat(['P_INICIO', 'P_FIM']);
  ss.getNamedRanges().forEach(function (nr) {
    if (nossos.indexOf(nr.getName()) > -1 || /^L_/.test(nr.getName())) nr.remove();
  });
  ids.forEach(function (id, i) {
    const letra = colLetra_(i + 1);
    ss.setNamedRange(nomeIntervalo_(id), leads.getRange(letra + '2:' + letra));
  });
  ss.setNamedRange('P_INICIO', aux.getRange('B4'));
  ss.setNamedRange('P_FIM', aux.getRange('B5'));
}

/* ------------------------------------------------------------------ */
/* Aux: período, rankings, leads por dia e últimos leads. */

const PER = 'L_DATA_HORA,">="&P_INICIO,L_DATA_HORA,"<"&(P_FIM+1)';

function montarAux_(aux) {
  aux.getRange('A1:A6').setValues([['periodo'], ['de'], ['ate'], ['inicio'], ['fim'], ['dias']]);
  aux.getRange('B1').setFormula('=Geral!C6');
  aux.getRange('B2').setFormula('=Geral!F6');
  aux.getRange('B3').setFormula('=Geral!H6');
  aux.getRange('B4').setFormula(
    '=IFS(B1="Hoje",TODAY(),B1="Últimos 7 dias",TODAY()-6,B1="Últimos 30 dias",TODAY()-29,' +
    'B1="Este mês",EOMONTH(TODAY(),-1)+1,B1="Mês passado",EOMONTH(TODAY(),-2)+1,' +
    'B1="Personalizado",IF(ISNUMBER(B2),INT(B2),TODAY()-29),' +
    'TRUE,IF(COUNT(L_DATA_HORA),INT(MIN(L_DATA_HORA)),TODAY()))'
  );
  aux.getRange('B5').setFormula(
    '=IFS(B1="Mês passado",EOMONTH(TODAY(),-1),B1="Personalizado",IF(ISNUMBER(B3),INT(B3),TODAY()),TRUE,TODAY())'
  );
  aux.getRange('B6').setFormula('=MAX(1,MIN(366,B5-B4+1))');
  aux.getRange('B4:B5').setNumberFormat('dd/mm/yyyy');

  const mapa = {};
  let col = 4; // começa na coluna D; cada bloco ocupa 2 colunas + 1 de folga

  secoes_().forEach(function (s) {
    s.pares.forEach(function (par) {
      par.forEach(function (t) {
        const L = nomeIntervalo_(t.id);
        const nome = aux.getRange(1, col), qtd = aux.getRange(1, col + 1);
        nome.setValue(t.id); qtd.setValue('leads');

        if (t.tipo === 'lista') {
          const filtroPreench = t.todos ? '' : ',L_PREENCHIMENTO,"Completo"';
          t.lista.forEach(function (v, i) {
            aux.getRange(2 + i, col).setValue(v);
            aux.getRange(2 + i, col + 1).setFormula('=COUNTIFS(' + PER + ',' + L + ',' + rc_(2 + i, col) + filtroPreench + ')');
          });
        } else if (t.tipo === 'multi') {
          aux.getRange(2, col).setFormula(
            '=IFERROR(QUERY(FLATTEN(ARRAYFORMULA(TRIM(SPLIT(FILTER(' + L + ',' + filtroPeriodo_() + ',LEN(' + L + ')),",")))),' +
            '"select Col1, count(Col1) where Col1 <> \'\' group by Col1 order by count(Col1) desc label count(Col1) \'\'",0),"")'
          );
        } else {
          aux.getRange(2, col).setFormula(
            '=IFERROR(QUERY(FILTER(ARRAYFORMULA(IF(LEN(' + L + '),TO_TEXT(' + L + '),"(não informado)")),' + filtroPeriodo_() + '),' +
            '"select Col1, count(Col1) group by Col1 order by count(Col1) desc label count(Col1) \'\'",0),"")'
          );
        }
        mapa[t.id] = { col: col };
        col += 3;
      });
    });
  });

  // Leads por dia (para o gráfico)
  aux.getRange(1, col, 1, 3).setValues([['Dia', 'Aplicações completas', 'Parciais']]);
  aux.getRange(2, col).setFormula('=ARRAYFORMULA(TEXT(SEQUENCE($B$6,1,$B$4),"dd/mm"))');
  aux.getRange(2, col + 1).setFormula('=MAP(SEQUENCE($B$6,1,$B$4),LAMBDA(d,COUNTIFS(L_DATA_HORA,">="&d,L_DATA_HORA,"<"&(d+1),L_PREENCHIMENTO,"Completo")))');
  aux.getRange(2, col + 2).setFormula('=MAP(SEQUENCE($B$6,1,$B$4),LAMBDA(d,COUNTIFS(L_DATA_HORA,">="&d,L_DATA_HORA,"<"&(d+1),L_PREENCHIMENTO,"Parcial")))');
  mapa._dias = { col: col };
  col += 4;

  // Últimos 10 leads completos (qualquer período)
  aux.getRange(1, col, 1, 8).setValues([['data', 'nome', 'whatsapp', 'empresa', 'papel', 'origem', 'status', 'preferencia']]);
  aux.getRange(2, col).setFormula(
    // TO_TEXT: o QUERY descarta texto quando a coluna mistura números (ex.: empresa "138838")
    '=IFERROR(QUERY({L_DATA_HORA,ARRAYFORMULA(TO_TEXT(L_NOME)),ARRAYFORMULA(TO_TEXT(L_WHATSAPP)),ARRAYFORMULA(TO_TEXT(L_EMPRESA)),' +
    'ARRAYFORMULA(TO_TEXT(L_PAPEL)),ARRAYFORMULA(TO_TEXT(L_UTM_SOURCE)),ARRAYFORMULA(TO_TEXT(L_STATUS_LEAD)),ARRAYFORMULA(TO_TEXT(L_PREFERENCIA)),L_PREENCHIMENTO},' +
    '"select Col1, Col2, Col3, Col4, Col5, Col6, Col7, Col8 where Col1 is not null and Col9 = \'Completo\' order by Col1 desc limit 10",0),"")'
  );
  mapa._recentes = { col: col };

  return mapa;
}

function filtroPeriodo_() {
  return 'L_DATA_HORA>=P_INICIO,L_DATA_HORA<P_FIM+1,L_PREENCHIMENTO="Completo"';
}

/* ------------------------------------------------------------------ */
/* Geral: o painel. Grade de 10 colunas (B a K), como no painel do cliente. */

function montarGeral_(g, aux, leads, mapa) {
  // Grade
  if (g.getMaxColumns() < 12) g.insertColumnsAfter(g.getMaxColumns(), 12 - g.getMaxColumns());
  if (g.getMaxColumns() > 12) g.deleteColumns(13, g.getMaxColumns() - 12);
  g.setColumnWidth(1, 28);
  for (let c = 2; c <= 11; c++) g.setColumnWidth(c, 104);
  g.setColumnWidth(12, 28);
  if (g.getMaxRows() < 140) g.insertRowsAfter(g.getMaxRows(), 140 - g.getMaxRows());

  g.setHiddenGridlines(true);
  g.setTabColor(COR.night);
  g.getRange(1, 1, g.getMaxRows(), 12)
    .setFontFamily(FONTE).setFontSize(10).setFontColor(COR.night)
    .setVerticalAlignment('middle').setBackground(COR.white);

  let r = 1;
  g.setRowHeight(r++, 20);

  // Cabeçalho
  texto_(g, r, 2, 6, 'Nômax  /  Aplicações', { cor: COR.muted, tam: 10 }); g.setRowHeight(r++, 22);
  texto_(g, r, 2, 10, 'Painel de leads.', { tam: 26, negrito: true }); g.setRowHeight(r++, 46);
  texto_(g, r, 2, 10, 'Acompanhe as aplicações do formulário e de onde vêm os leads.', { cor: COR.muted, tam: 11 }); g.setRowHeight(r++, 24);
  g.setRowHeight(r++, 18);

  // Controles de período (linha 6: as fórmulas da Aux leem C6, F6 e H6)
  const rCtrl = r; // = 6
  texto_(g, r, 2, 1, 'Período', { cor: COR.muted });
  const sel = texto_(g, r, 3, 2, 'Últimos 30 dias', { negrito: true, bg: COR.field, alinha: 'center' });
  sel.setBorder(true, true, true, true, false, false, COR.hair, SpreadsheetApp.BorderStyle.SOLID);
  g.getRange(r, 3).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PERIODOS, true).setAllowInvalid(false).build());

  texto_(g, r, 5, 1, 'De', { cor: COR.muted, alinha: 'right' });
  texto_(g, r, 7, 1, 'Até', { cor: COR.muted, alinha: 'right' });
  const hoje = new Date();
  const de = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 29);
  [[6, de], [8, new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())]].forEach(function (p) {
    const c = g.getRange(r, p[0]);
    c.setValue(p[1]).setNumberFormat('dd/mm/yyyy').setHorizontalAlignment('center').setBackground(COR.field)
      .setBorder(true, true, true, true, false, false, COR.hair, SpreadsheetApp.BorderStyle.SOLID)
      .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build());
  });

  // Único ponto coral da tela: o atalho para a lista de leads
  const link = g.getRange(r, 10, 1, 2).merge();
  g.getRange(r, 10).setFormula('=HYPERLINK("#gid=' + leads.getSheetId() + '","Abrir aba Leads ↗")');
  link.setBackground(COR.coral).setFontColor(COR.night).setFontWeight('bold').setHorizontalAlignment('center');
  g.setRowHeight(r++, 32);

  formula_(g, r, 2, 5, '="Mostrando de "&TEXT(P_INICIO,"dd/mm/yyyy")&" a "&TEXT(P_FIM,"dd/mm/yyyy")&". Para datas livres, escolha Personalizado."', { cor: COR.muted, tam: 9 });
  formula_(g, r, 7, 5, '=IF(COUNT(L_DATA_HORA)=0,"Nenhum lead recebido ainda.","Último lead recebido em "&TEXT(MAX(L_DATA_HORA),"dd/mm/yyyy hh:mm")&".")', { cor: COR.muted, tam: 9, alinha: 'right' });
  g.setRowHeight(r++, 24);
  g.setRowHeight(r++, 16);

  // Cartões de indicadores
  const rL = r, rV = r + 1, rS = r + 2;
  const vCompletas = 'B' + rV;
  const parciais = 'COUNTIFS(' + PER + ',L_PREENCHIMENTO,"Parcial")';
  const cartoes = [
    ['Aplicações no período', '=COUNTIFS(' + PER + ',L_PREENCHIMENTO,"Completo")', '=Aux!B1', '0'],
    ['Hoje', '=COUNTIFS(L_DATA_HORA,">="&TODAY(),L_PREENCHIMENTO,"Completo")',
      '="Ontem: "&COUNTIFS(L_DATA_HORA,">="&(TODAY()-1),L_DATA_HORA,"<"&TODAY(),L_PREENCHIMENTO,"Completo")', '0'],
    ['Últimos 7 dias', '=COUNTIFS(L_DATA_HORA,">="&(TODAY()-6),L_PREENCHIMENTO,"Completo")',
      '="7 dias antes: "&COUNTIFS(L_DATA_HORA,">="&(TODAY()-13),L_DATA_HORA,"<"&(TODAY()-6),L_PREENCHIMENTO,"Completo")', '0'],
    ['Taxa de conclusão', '=IFERROR(' + vCompletas + '/(' + vCompletas + '+' + parciais + '),0)',
      '=' + parciais + '&" pararam no meio"', '0%'],
    ['Sem origem', '=IFERROR(COUNTIFS(' + PER + ',L_PREENCHIMENTO,"Completo",L_UTM_SOURCE,"")/' + vCompletas + ',0)',
      '=COUNTIFS(' + PER + ',L_PREENCHIMENTO,"Completo",L_UTM_SOURCE,"")&" sem utm_source"', '0%']
  ];
  cartoes.forEach(function (k, i) {
    const c = 2 + i * 2;
    texto_(g, rL, c, 2, k[0], { cor: COR.muted, bg: COR.field, vert: 'bottom' });
    formula_(g, rV, c, 2, k[1], { tam: 24, negrito: true, bg: COR.field, fmt: k[3] });
    formula_(g, rS, c, 2, k[2], { cor: COR.muted, tam: 9, bg: COR.field, vert: 'top' });
    // fios brancos grossos entre os cartões simulam o respiro
    g.getRange(rL, c, 3, 2).setBorder(null, true, null, true, false, false, COR.white, SpreadsheetApp.BorderStyle.SOLID_THICK);
    g.getRange(rL, c, 3, 1).setHorizontalAlignment('left');
  });
  g.setRowHeight(rL, 34); g.setRowHeight(rV, 42); g.setRowHeight(rS, 30);
  r = rS + 1;
  g.setRowHeight(r++, 30);

  // Gráfico: leads por dia
  r = titulo_(g, r, 'Leads por dia', 'Aplicações completas e parciais em cada dia do período.');
  const rGraf = r;
  for (let i = 0; i < 14; i++) g.setRowHeight(r++, 21);
  const dc = mapa._dias.col;
  const grafico = g.newChart()
    .setChartType(Charts.ChartType.COLUMN)
    .addRange(aux.getRange(colLetra_(dc) + '1:' + colLetra_(dc + 2)))
    .setNumHeaders(1)
    .setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH) // a Aux fica oculta
    .setPosition(rGraf, 2, 0, 4)
    .setOption('width', 1040)
    .setOption('height', 286)
    .setOption('isStacked', true)
    .setOption('colors', [COR.night, COR.hair])
    .setOption('backgroundColor', COR.white)
    .setOption('fontName', FONTE)
    .setOption('legend', { position: 'top', alignment: 'end', textStyle: { color: COR.muted, fontSize: 10 } })
    .setOption('hAxis', { textStyle: { color: COR.muted, fontSize: 9 }, gridlines: { color: COR.white } })
    .setOption('vAxis', { textStyle: { color: COR.muted, fontSize: 9 }, gridlines: { color: COR.field }, baselineColor: COR.hair, minValue: 0, format: '0' })
    .setOption('chartArea', { left: 36, top: 36, width: '94%', height: '72%' })
    .setOption('bar', { groupWidth: '62%' })
    .build();
  g.insertChart(grafico);
  g.setRowHeight(r++, 24);

  // Rankings
  secoes_().forEach(function (s) {
    r = titulo_(g, r, s.titulo, s.legenda);
    s.pares.forEach(function (par) {
      tabela_(g, r, 2, par[0], mapa[par[0].id].col, vCompletas);
      if (par[1]) tabela_(g, r, 7, par[1], mapa[par[1].id].col, vCompletas);
      r += 2 + LINHAS_POR_TABELA;
      g.setRowHeight(r++, 22);
    });
    g.setRowHeight(r++, 12);
  });

  // Últimos leads
  r = titulo_(g, r, 'Últimos leads', 'Os 10 mais recentes que completaram a aplicação, de qualquer período.');
  const colunas = [ // [coluna inicial, largura em colunas, rótulo, índice na Aux, formato]
    [2, 1, 'Data', 0, 'dd/mm hh:mm'], [3, 2, 'Nome', 1], [5, 1, 'WhatsApp', 2], [6, 2, 'Empresa', 3],
    [8, 1, 'Papel', 4], [9, 1, 'Origem', 5], [10, 1, 'Status', 6], [11, 1, 'Preferência', 7]
  ];
  colunas.forEach(function (c) { texto_(g, r, c[0], c[1], c[2], { cor: COR.muted, tam: 9 }); });
  g.getRange(r, 2, 1, 10).setBorder(null, null, true, null, null, null, COR.hair, SpreadsheetApp.BorderStyle.SOLID);
  g.setRowHeight(r++, 26);
  const rc = mapa._recentes.col;
  for (let i = 0; i < 10; i++) {
    colunas.forEach(function (c) {
      const ref = 'Aux!' + rc_(2 + i, rc + c[3]);
      const f = (i === 0 && c[3] === 1)
        ? '=IF(' + ref + '="","Nenhuma aplicação completa ainda.",' + ref + ')'
        : '=IF(' + ref + '="","",' + ref + ')';
      formula_(g, r, c[0], c[1], f, { fmt: c[4] || '@', cor: c[3] === 0 ? COR.muted : COR.night });
    });
    g.getRange(r, 2, 1, 10).setBorder(null, null, true, null, null, null, COR.field, SpreadsheetApp.BorderStyle.SOLID);
    g.setRowHeight(r++, 26);
  }
  g.setRowHeight(r++, 30);

  // Corta as linhas que sobraram
  if (g.getMaxRows() > r) g.deleteRows(r + 1, g.getMaxRows() - r);
}

// Título de seção com fio embaixo. Devolve a próxima linha livre.
function titulo_(g, r, titulo, legenda) {
  texto_(g, r, 2, 5, titulo, { tam: 13, negrito: true, vert: 'bottom' });
  texto_(g, r, 7, 5, legenda, { cor: COR.muted, tam: 9, alinha: 'right', vert: 'bottom' });
  g.getRange(r, 2, 1, 10).setBorder(null, null, true, null, null, null, COR.hair, SpreadsheetApp.BorderStyle.SOLID);
  g.setRowHeight(r, 34);
  g.setRowHeight(r + 1, 12);
  return r + 2;
}

// Tabela de ranking: título, cabeçalho e LINHAS_POR_TABELA linhas (nome | leads | % | barra)
function tabela_(g, r, c, t, auxCol, vCompletas) {
  texto_(g, r, c, 2, t.titulo, { negrito: true, tam: 11 });
  texto_(g, r, c + 2, 3, t.sub || '', { cor: COR.muted, tam: 9, alinha: 'right' });
  g.setRowHeight(r, 26);

  const h = r + 1;
  texto_(g, h, c, 2, 'Resposta', { cor: COR.muted, tam: 9 });
  texto_(g, h, c + 2, 1, 'Leads', { cor: COR.muted, tam: 9, alinha: 'right' });
  texto_(g, h, c + 3, 1, '%', { cor: COR.muted, tam: 9, alinha: 'right' });
  g.getRange(h, c, 1, 5).setBorder(null, null, true, null, null, null, COR.hair, SpreadsheetApp.BorderStyle.SOLID);
  g.setRowHeight(h, 22);

  const colNome = colLetra_(auxCol), colQtd = colLetra_(auxCol + 1);
  const faixa = 'Aux!$' + colQtd + '$2:$' + colQtd + '$200';
  const base = t.base === 'soma' ? 'SUM(' + faixa + ')' : vCompletas;

  for (let i = 0; i < LINHAS_POR_TABELA; i++) {
    const lr = h + 1 + i;
    const nome = 'Aux!' + colNome + (2 + i), qtd = 'Aux!' + colQtd + (2 + i);
    formula_(g, lr, c, 2, i === 0
      ? '=IF(' + nome + '="","Sem dados no período.",' + nome + ')'
      : '=IF(' + nome + '="","",' + nome + ')', { cor: i === 0 ? COR.night : COR.night });
    formula_(g, lr, c + 2, 1, '=IF(' + nome + '="","",N(' + qtd + '))', { alinha: 'right', negrito: true, fmt: '0' });
    formula_(g, lr, c + 3, 1, '=IF(' + nome + '="","",IFERROR(N(' + qtd + ')/' + base + ',0))', { alinha: 'right', cor: COR.muted, fmt: '0%' });
    formula_(g, lr, c + 4, 1,
      '=IFERROR(IF(N(' + qtd + ')=0,"",REPT("█",MAX(1,ROUND(N(' + qtd + ')/MAX(' + faixa + ')*10)))),"")',
      { tam: 8, cor: COR.night });
    g.getRange(lr, c, 1, 5).setBorder(null, null, true, null, null, null, COR.field, SpreadsheetApp.BorderStyle.SOLID);
    g.setRowHeight(lr, 24);
  }
}

/* ------------------------------------------------------------------ */
/* Aba Leads: cabeçalho Night, lista suspensa de Status, formatos e destaques. */

function formatarLeads_(leads, ids) {
  if (leads.getMaxRows() < 3000) leads.insertRowsAfter(leads.getMaxRows(), 3000 - leads.getMaxRows());
  const nCols = ids.length;
  if (leads.getMaxColumns() > nCols) leads.deleteColumns(nCols + 1, leads.getMaxColumns() - nCols);
  const linhas = leads.getMaxRows();
  const col = {};
  ids.forEach(function (id, i) { col[id] = i + 1; });

  leads.getRange(1, 1, linhas, nCols)
    .setFontFamily(FONTE).setFontSize(10).setFontColor(COR.night).setVerticalAlignment('middle')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  leads.getRange(1, 1, 1, nCols)
    .setBackground(COR.night).setFontColor(COR.white).setFontWeight('bold');
  leads.setRowHeight(1, 34);
  leads.setFrozenRows(1);
  leads.setFrozenColumns(3);

  const larguras = {
    data_hora: 128, status_lead: 116, nome: 180, whatsapp: 132, email: 210, empresa: 170, site_instagram: 170,
    papel: 190, decisor: 150, oferta: 280, faturamento: 130, canais: 220, investimento_midia: 150,
    executa_marketing: 170, atende_leads: 160, peca_url: 220, preferencia: 120, observacoes: 260,
    landing_url: 260, referrer: 180, user_agent: 180, possivel_duplicado: 130, preenchimento: 116,
    ultima_etapa: 130, atualizado_em: 128, lead_id: 120
  };
  ids.forEach(function (id, i) { leads.setColumnWidth(i + 1, larguras[id] || 130); });

  ['data_hora', 'atualizado_em'].forEach(function (id) {
    if (col[id]) leads.getRange(2, col[id], linhas - 1, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  });
  if (col.whatsapp) leads.getRange(2, col.whatsapp, linhas - 1, 1).setNumberFormat('@');

  // Colunas do time em destaque leve
  COLUNAS_DO_TIME.forEach(function (id) {
    if (col[id]) leads.getRange(2, col[id], linhas - 1, 1).setBackground(COR.field);
  });
  if (col.status_lead) {
    leads.getRange(2, col.status_lead, linhas - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(STATUS_LEAD, true).setAllowInvalid(false).build()
    );
  }

  // Destaques (só cores da marca)
  const regras = [];
  const intervalo = function (id) { return leads.getRange(2, col[id], linhas - 1, 1); };
  if (col.status_lead) {
    regras.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Ganho')
      .setBackground(COR.night).setFontColor(COR.white).setBold(true).setRanges([intervalo('status_lead')]).build());
    regras.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Qualificado')
      .setBackground(COR.hair).setBold(true).setRanges([intervalo('status_lead')]).build());
    regras.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Perdido')
      .setFontColor(COR.muted).setStrikethrough(true).setRanges([intervalo('status_lead')]).build());
  }
  if (col.possivel_duplicado) {
    regras.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('SIM')
      .setBackground(COR.coral).setFontColor(COR.night).setBold(true).setRanges([intervalo('possivel_duplicado')]).build());
  }
  if (col.preenchimento) {
    regras.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Parcial')
      .setFontColor(COR.muted).setRanges([intervalo('preenchimento')]).build());
  }
  leads.setConditionalFormatRules(regras);
}

/* ------------------------------------------------------------------ */
/* Utilidades */

function texto_(g, r, c, largura, valor, o) {
  const faixa = g.getRange(r, c, 1, largura);
  if (largura > 1) faixa.merge();
  g.getRange(r, c).setValue(valor);
  return estilo_(faixa, o || {});
}

function formula_(g, r, c, largura, f, o) {
  const faixa = g.getRange(r, c, 1, largura);
  if (largura > 1) faixa.merge();
  g.getRange(r, c).setFormula(f);
  return estilo_(faixa, o || {});
}

function estilo_(faixa, o) {
  if (o.bg) faixa.setBackground(o.bg);
  if (o.cor) faixa.setFontColor(o.cor);
  if (o.tam) faixa.setFontSize(o.tam);
  if (o.negrito) faixa.setFontWeight('bold');
  if (o.alinha) faixa.setHorizontalAlignment(o.alinha);
  if (o.vert) faixa.setVerticalAlignment(o.vert);
  if (o.fmt) faixa.setNumberFormat(o.fmt);
  return faixa;
}

function colLetra_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function rc_(r, c) { return colLetra_(c) + r; }
