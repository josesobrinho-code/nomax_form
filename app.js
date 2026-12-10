/*
 * Nômax · Motor do formulário de aplicação
 *
 * Lê as perguntas de questions.js e a configuração de config.js.
 * Faz: navegação uma pergunta por tela, validação, teclado, progresso salvo,
 * captura de origem (UTMs), lead_id, envio para o Apps Script, dataLayer
 * e redirecionamento para a carta ou a VSL.
 */
(function () {
  "use strict";

  /* =========================================================
     1. Configuração e perguntas ativas
     ========================================================= */
  const CFG = window.NOMAX_CONFIG || {};
  const ABERTURA = window.NOMAX_ABERTURA || {};

  // Só entram as perguntas ligadas (ativo !== false) e com a flag do config ligada.
  const PERGUNTAS = (window.NOMAX_PERGUNTAS || [])
    .filter((q) => q.ativo !== false && (!q.flag || CFG[q.flag]))
    .map((q) => (q.id === "peca_url" ? Object.assign({}, q, { obrigatorio: !!CFG.PECA_OBRIGATORIA }) : q));

  // Etapas sem nenhuma pergunta ativa somem da lateral.
  const ETAPAS = (window.NOMAX_ETAPAS || []).filter((e) => PERGUNTAS.some((q) => q.etapa === e.id));
  const TOTAL = PERGUNTAS.length;

  const PARAMS_ORIGEM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "gclid", "fbclid", "ref"];
  const PARAMS_REDIRECT = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref"];

  const CHAVE_ESTADO = "nomax_form_estado_v1";
  const CHAVE_ORIGEM = "nomax_form_origem_v1";
  const CHAVE_LEAD = "nomax_form_lead_id";
  const CHAVE_FILA = "nomax_form_fila_v1"; // cópia das respostas até a planilha confirmar o recebimento
  const FILA_VALIDADE_DIAS = 7;

  const reduzMovimento = window.matchMedia("(prefers-reduced-motion: reduce)");
  const T_SAIDA = () => (reduzMovimento.matches ? 120 : 220); // tempo da pergunta saindo
  const T_AUTO_AVANCO = 300;     // pausa para o lead ver a opção escolhida
  const T_TIMEOUT_ENVIO = 4000;  // segurança: redireciona mesmo se o envio demorar
  const T_TELA_SAIDA = 1300;     // tempo mínimo da mensagem "Abrindo a carta."

  /* =========================================================
     2. Armazenamento (com proteção para modo anônimo / bloqueado)
     ========================================================= */
  const memoria = {};
  const store = {
    ler(chave) {
      try { const v = localStorage.getItem(chave); return v ? JSON.parse(v) : null; }
      catch (e) { return memoria[chave] || null; }
    },
    gravar(chave, valor) {
      try { localStorage.setItem(chave, JSON.stringify(valor)); }
      catch (e) { memoria[chave] = valor; }
    },
    apagar(chave) {
      try { localStorage.removeItem(chave); } catch (e) { /* nada */ }
      delete memoria[chave];
    }
  };

  /* =========================================================
     3. Origem do lead
     Primeira origem vence. Se o lead voltar com outra UTM, ela vai para last_*.
     Exceção: se a primeira visita veio sem nenhum parâmetro, a primeira
     visita COM parâmetros passa a ser a origem principal.
     ========================================================= */
  function capturarOrigem() {
    const q = new URLSearchParams(location.search);
    const atual = {};
    PARAMS_ORIGEM.forEach((k) => {
      const v = q.get(k);
      if (v && v.trim()) atual[k] = v.trim().slice(0, 300);
    });
    const temParams = Object.keys(atual).length > 0;

    let origem = store.ler(CHAVE_ORIGEM);
    if (!origem) {
      origem = {
        first: atual,
        last: {},
        landing_url: location.href,
        referrer: document.referrer || "",
        capturado_em: new Date().toISOString()
      };
    } else if (temParams) {
      const primeiraVazia = Object.keys(origem.first || {}).length === 0;
      if (primeiraVazia) {
        origem.first = atual;
        origem.landing_url = location.href;
        origem.referrer = document.referrer || origem.referrer || "";
      } else if (JSON.stringify(atual) !== JSON.stringify(origem.first)) {
        origem.last = atual;
      }
    }
    store.gravar(CHAVE_ORIGEM, origem);
    return origem;
  }

  /* =========================================================
     4. lead_id (curto, aleatório, sem caracteres ambíguos)
     Um por aplicação. Depois do envio, o próximo preenchimento ganha outro.
     ========================================================= */
  function gerarLeadId() {
    const alfabeto = "23456789abcdefghjkmnpqrstuvwxyz";
    const bytes = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    let id = "";
    bytes.forEach((b) => { id += alfabeto[b % alfabeto.length]; });
    return id;
  }
  function leadId() {
    let id = store.ler(CHAVE_LEAD);
    if (!id) { id = gerarLeadId(); store.gravar(CHAVE_LEAD, id); }
    return id;
  }

  /* =========================================================
     5. Estado do formulário (retoma de onde parou)
     passo: -1 = abertura, 0..TOTAL-1 = pergunta
     ========================================================= */
  let estado = carregarEstado();
  let saida = null;        // texto da tela final ("Abrindo a carta.")
  let travado = false;     // bloqueia cliques/teclas durante transições
  let enviando = false;
  let origem = capturarOrigem();

  function carregarEstado() {
    const e = store.ler(CHAVE_ESTADO) || {};
    const passo = Number.isInteger(e.passo) ? Math.min(Math.max(e.passo, -1), TOTAL - 1) : -1;
    return { passo: passo, respostas: e.respostas || {} };
  }
  function salvar() { store.gravar(CHAVE_ESTADO, estado); }

  /* =========================================================
     6. dataLayer (GTM)
     ========================================================= */
  function evento(nome, dados) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(Object.assign({ event: nome }, dados || {}));
  }

  /* =========================================================
     7. Utilidades
     ========================================================= */
  const $ = (sel, raiz) => (raiz || document).querySelector(sel);
  const $$ = (sel, raiz) => Array.from((raiz || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const letra = (i) => String.fromCharCode(65 + i);
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  // Quebra o título em palavras para a animação de revelação (cada palavra sobe de trás de uma máscara)
  function palavras(texto) {
    return String(texto || "").split(/\s+/).filter(Boolean).map((p, i) =>
      '<span class="w"><span class="wi" style="--w:' + i + '">' + esc(p) + "</span></span>"
    ).join(" ");
  }
  function criar(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  // Máscara BR: (00) 0000-0000 ou (00) 00000-0000. Aceita colar com +55.
  function digitosTel(v) {
    let d = String(v || "").replace(/\D/g, "");
    if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
    return d.slice(0, 11);
  }
  function mascaraTel(v) {
    const d = digitosTel(v);
    if (!d) return "";
    if (d.length < 3) return "(" + d;
    const ddd = d.slice(0, 2), r = d.slice(2);
    if (r.length <= 4) return "(" + ddd + ") " + r;
    if (d.length <= 10) return "(" + ddd + ") " + r.slice(0, 4) + "-" + r.slice(4);
    return "(" + ddd + ") " + r.slice(0, 5) + "-" + r.slice(5);
  }

  // Aceita link sem https:// e devolve normalizado, ou null se inválido.
  function normalizarUrl(v) {
    let s = String(v || "").trim();
    if (!s || /\s/.test(s)) return null;
    if (!/^https?:\/\//i.test(s)) s = "https://" + s;
    try {
      const u = new URL(s);
      if (!/^https?:$/.test(u.protocol)) return null;
      if (!u.hostname.includes(".") || u.hostname.endsWith(".")) return null;
      return u.href;
    } catch (e) { return null; }
  }

  /* =========================================================
     8. Elementos fixos da página
     ========================================================= */
  const host = $("#host");
  const elStages = $("#stages");
  const elFill = $("#progress-fill");
  const elProgress = $("#progress");
  const elBack = $("#back");
  const elHp = $("#nmx-ck"); // honeypot (campo invisível contra bots)

  // Lateral: lista numerada de etapas
  elStages.innerHTML = ETAPAS.map((e, i) =>
    '<li class="stage" data-etapa="' + esc(e.id) + '"><span class="stage-n">' + pad(i + 1) +
    '</span><span class="stage-t">' + esc(e.titulo) + "</span></li>"
  ).join("");

  // Fio que marca a etapa ativa (desliza entre as etapas)
  const elInd = document.createElement("span");
  elInd.className = "stage-ind";
  elInd.setAttribute("aria-hidden", "true");
  const wrapStages = document.createElement("div");
  wrapStages.className = "stages-wrap";
  elStages.parentNode.insertBefore(wrapStages, elStages);
  wrapStages.appendChild(elStages);
  wrapStages.appendChild(elInd);

  /* =========================================================
     9. Montagem das telas
     ========================================================= */
  const BTN_CONTINUAR = (escondido) =>
    '<button type="button" class="btn" data-acao="continuar"' + (escondido ? " hidden" : "") + '>Continuar <span class="btn-arrow" aria-hidden="true">→</span></button>';
  const DICA_ENTER = '<span class="enter-hint">ou pressione <kbd>Enter ↵</kbd></span>';

  function telaAbertura() {
    return criar(
      '<section class="screen intro">' +
        '<h1 class="q-title" tabindex="-1">' + palavras(ABERTURA.titulo) + "</h1>" +
        '<p class="q-help anim" style="--i:1">' + esc(ABERTURA.texto) + "</p>" +
        '<div class="actions anim" style="--i:2">' +
          '<button type="button" class="btn" data-acao="comecar">' + esc(ABERTURA.botao || "Começar") +
          ' <span class="btn-arrow" aria-hidden="true">→</span></button>' + DICA_ENTER +
        "</div>" +
      "</section>"
    );
  }

  function telaSaida(texto) {
    return criar(
      '<section class="screen exit">' +
        '<h1 class="q-title" tabindex="-1" aria-live="polite">' + palavras(texto) + "</h1>" +
        '<div class="progress exit-line anim" style="--i:1" aria-hidden="true"><span class="progress-fill exit-fill"></span></div>' +
      "</section>"
    );
  }

  function inputHtml(q, campo, valor, extra) {
    // campo: { id, tipo, placeholder, autocomplete }
    const attrs = {
      texto:    'type="text" enterkeyhint="next"' + (campo.id === "nome" ? ' autocapitalize="words"' : ""),
      email:    'type="email" inputmode="email" autocapitalize="off" spellcheck="false" enterkeyhint="next"',
      telefone: 'type="tel" inputmode="tel" maxlength="16" data-mask="tel" enterkeyhint="next"',
      url:      'type="url" inputmode="url" autocapitalize="off" spellcheck="false" enterkeyhint="next"'
    }[campo.tipo] || 'type="text"';
    return '<div class="field"><input class="input" id="f-' + esc(campo.id) + '" data-campo="' + esc(campo.id) + '" ' + attrs +
      (campo.placeholder ? ' placeholder="' + esc(campo.placeholder) + '"' : "") +
      (campo.autocomplete ? ' autocomplete="' + esc(campo.autocomplete) + '"' : ' autocomplete="off"') +
      ' value="' + esc(valor) + '"' + (extra || "") + "></div>";
  }

  function telaPergunta(q, indice) {
    const r = estado.respostas;
    let n = 0;
    const s = () => ' style="--i:' + n++ + '"';

    const iEtapa = ETAPAS.findIndex((e) => e.id === q.etapa);
    const etapa = ETAPAS[iEtapa];
    const umCampo = ["texto", "email", "telefone", "url", "texto_longo"].includes(q.tipo);

    let html = '<section class="screen" data-tipo="' + q.tipo + '">';
    if (etapa) html += '<p class="eyebrow label anim"' + s() + ">" + pad(iEtapa + 1) + " · " + esc(etapa.titulo) + "</p>";
    html += '<h1 class="q-title" id="q-title" tabindex="-1">' +
      (umCampo ? '<label for="f-' + esc(q.id) + '">' + palavras(q.pergunta) + "</label>" : palavras(q.pergunta)) + "</h1>";
    if (q.apoio) html += '<p class="q-help anim" id="q-help"' + s() + ">" + esc(q.apoio) + "</p>";

    html += '<div class="q-body">';
    const descr = q.apoio ? ' aria-describedby="q-help"' : "";

    switch (q.tipo) {
      case "texto":
      case "email":
      case "telefone":
      case "url": {
        let valor = r[q.id] || "";
        if (q.tipo === "url" && valor === q.opcaoPular) valor = "";
        html += '<div class="anim"' + s() + ">" +
          inputHtml(q, { id: q.id, tipo: q.tipo, placeholder: q.placeholder, autocomplete: q.autocomplete }, valor, descr) +
          '<p class="error" id="e-' + esc(q.id) + '" aria-live="polite"></p>';
        if (q.tipo === "url" && !q.obrigatorio && q.opcaoPular) {
          html += '<button type="button" class="skip" data-acao="pular">' + esc(q.opcaoPular) + "</button>";
        }
        html += "</div>";
        break;
      }
      case "texto_longo":
        html += '<div class="anim"' + s() + ">" +
          '<div class="field"><textarea class="input" id="f-' + esc(q.id) + '" data-campo="' + esc(q.id) + '" rows="4" enterkeyhint="next"' +
          (q.placeholder ? ' placeholder="' + esc(q.placeholder) + '"' : "") + descr + ">" + esc(r[q.id] || "") + "</textarea></div>" +
          '<p class="error" id="e-' + esc(q.id) + '" aria-live="polite"></p></div>';
        break;

      case "campos":
        html += '<div class="fieldset">';
        q.campos.forEach((c) => {
          html += '<div class="anim"' + s() + ">" +
            '<label class="field-label" for="f-' + esc(c.id) + '">' + esc(c.rotulo) + "</label>" +
            inputHtml(q, { id: c.id, tipo: c.tipo || "texto", placeholder: c.placeholder, autocomplete: c.autocomplete }, r[c.id] || "") +
            '<p class="error" id="e-' + esc(c.id) + '" aria-live="polite"></p></div>';
        });
        html += "</div>";
        break;

      case "escolha":
      case "multipla": {
        const multi = q.tipo === "multipla";
        const sel = multi ? (r[q.id] || []) : [r[q.id]];
        html += '<div class="options' + (multi && q.opcoes.length > 5 ? " is-grid" : "") + '" role="' + (multi ? "group" : "radiogroup") +
          '" aria-labelledby="q-title"' + descr + ">";
        q.opcoes.forEach((op, i) => {
          html += '<button type="button" class="option anim' + (multi ? " is-multi" : "") + '"' + s() +
            ' role="' + (multi ? "checkbox" : "radio") + '" aria-checked="' + sel.includes(op) + '" data-idx="' + i + '">' +
            '<span class="key" aria-hidden="true">' + letra(i) + "</span>" +
            '<span class="option-text">' + esc(op) + "</span></button>";
        });
        html += '</div><p class="error" id="e-' + esc(q.id) + '" aria-live="polite"></p>';
        break;
      }

      case "final":
        html += '<div class="finals" role="radiogroup" aria-labelledby="q-title">';
        q.opcoes.forEach((op, i) => {
          html += '<button type="button" class="final anim"' + s() + ' role="radio" aria-checked="false" data-idx="' + i + '">' +
            '<span class="final-top"><span class="key" aria-hidden="true">' + letra(i) + "</span>" +
            '<span class="circle-arrow" aria-hidden="true"><span>→</span></span></span>' +
            '<span><span class="final-title">' + esc(op.rotulo) + "</span>" +
            (op.sub ? '<span class="final-sub">' + esc(op.sub) + "</span>" : "") + "</span></button>";
        });
        html += '</div><p class="error" id="e-' + esc(q.id) + '" aria-live="polite"></p>';
        break;
    }
    html += "</div>";

    // Ações
    if (q.tipo === "final") {
      html += '<p class="legal anim"' + s() + '>Ao enviar, você concorda com a <a href="' +
        esc(CFG.POLITICA_URL || "politica-de-privacidade.html") + '" target="_blank" rel="noopener">Política de privacidade</a>.</p>';
    } else if (q.tipo === "escolha") {
      // Escolha única avança sozinha. O botão só aparece se já houver resposta (lead voltou).
      html += '<div class="actions anim"' + s() + ">" + BTN_CONTINUAR(!r[q.id]) + "</div>";
    } else {
      const dica = q.tipo === "texto_longo"
        ? '<span class="enter-hint"><kbd>Enter ↵</kbd> para continuar · <kbd>Shift + Enter</kbd> nova linha</span>'
        : DICA_ENTER;
      html += '<div class="actions anim"' + s() + ">" + BTN_CONTINUAR(false) + dica + "</div>";
    }
    html += "</section>";
    return criar(html);
  }

  /* =========================================================
     10. Moldura: lateral, progresso, contador, voltar
     ========================================================= */
  function atualizarMoldura() {
    const p = estado.passo;
    const q = PERGUNTAS[p];
    const iEtapa = saida ? ETAPAS.length : q ? ETAPAS.findIndex((e) => e.id === q.etapa) : -1;

    $$(".stage", elStages).forEach((li, i) => {
      li.classList.toggle("is-active", i === iEtapa);
      li.classList.toggle("is-done", i < iEtapa);
      if (i === iEtapa) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });

    const feitas = saida ? TOTAL : Math.max(0, p);
    elFill.style.transform = "scaleX(" + (TOTAL ? feitas / TOTAL : 0) + ")";
    elProgress.setAttribute("aria-valuemax", TOTAL);
    elProgress.setAttribute("aria-valuenow", feitas);
    elProgress.setAttribute("aria-valuetext", q ? "Pergunta " + (p + 1) + " de " + TOTAL : saida ? "Concluído" : "Início");

    const texto = saida ? '<strong class="count-n">' + TOTAL + "</strong> de " + TOTAL
      : q ? '<strong class="count-n">' + (p + 1) + "</strong> de " + TOTAL
      : TOTAL + " perguntas";
    $$("[data-count]").forEach((c) => { if (c.innerHTML !== texto) c.innerHTML = texto; });

    // Fio da etapa ativa desliza até a linha certa na lateral
    const ativa = $$(".stage", elStages)[iEtapa];
    if (elInd) {
      elInd.classList.toggle("is-on", !!ativa);
      if (ativa) {
        elInd.style.height = ativa.offsetHeight + "px";
        elInd.style.transform = "translateY(" + ativa.offsetTop + "px)";
      }
    }

    elBack.hidden = p < 0 || !!saida;
  }

  /* =========================================================
     11. Troca de tela com animação
     ========================================================= */
  let primeiraRenderizacao = true;

  function render(direcao) {
    direcao = direcao || "next";
    travado = true;
    const antiga = $(".screen", host);

    const montar = () => {
      if (antiga) antiga.remove();
      const q = PERGUNTAS[estado.passo];
      const tela = saida ? telaSaida(saida) : q ? telaPergunta(q, estado.passo) : telaAbertura();
      tela.dataset.dir = direcao;
      host.appendChild(tela);
      atualizarMoldura();
      if (window.scrollY > 0) window.scrollTo(0, 0);
      focar(tela);
      armarVoltar();
      if (q && !saida) evento("form_step", { step_id: q.id, step_number: estado.passo + 1, lead_id: leadId() });
      setTimeout(() => { travado = false; }, reduzMovimento.matches ? 0 : 120);
    };

    if (antiga && !primeiraRenderizacao) {
      antiga.dataset.dir = direcao;
      antiga.classList.add("is-leaving");
      setTimeout(montar, T_SAIDA());
    } else {
      montar();
    }
    primeiraRenderizacao = false;
  }

  function focar(tela) {
    const campo = $("input, textarea", tela);
    const alvo = campo || $(".q-title", tela);
    if (!alvo) return;
    try { alvo.focus({ preventScroll: true }); } catch (e) { alvo.focus(); }
    // Cursor no fim do texto ao voltar para uma pergunta já respondida
    if (campo && typeof campo.setSelectionRange === "function" && campo.type !== "email") {
      try { const n = campo.value.length; campo.setSelectionRange(n, n); } catch (e) { /* tipos sem seleção */ }
    }
  }

  /* =========================================================
     12. Validação
     ========================================================= */
  const MSG = {
    vazio: "Preencha este campo.",
    email: "Digite um e-mail válido.",
    telefone: "Informe um WhatsApp com DDD.",
    url: "Cole um link válido. Ex.: suaempresa.com.br",
    urlVazio: "Cole o link de um anúncio ou de uma página.",
    escolha: "Escolha uma opção.",
    multipla: "Escolha pelo menos uma opção."
  };

  // Devolve null se ok, ou { campo, msg } se houver erro. Normaliza valores aceitos.
  function validar(q) {
    const r = estado.respostas;
    const txt = (id) => String(r[id] || "").trim();

    switch (q.tipo) {
      case "texto":
        if (q.obrigatorio && txt(q.id).length < 2) return { campo: q.id, msg: q.erro || MSG.vazio };
        r[q.id] = txt(q.id);
        return null;

      case "texto_longo":
        if (q.obrigatorio && txt(q.id).length < 3) return { campo: q.id, msg: q.erro || MSG.vazio };
        r[q.id] = txt(q.id);
        return null;

      case "email": {
        const v = txt(q.id).toLowerCase();
        if (!v && !q.obrigatorio) return null;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return { campo: q.id, msg: MSG.email };
        r[q.id] = v;
        return null;
      }

      case "telefone": {
        const d = digitosTel(r[q.id]);
        if (!d && !q.obrigatorio) return null;
        if (!(d.length === 10 || d.length === 11) || d[0] === "0") return { campo: q.id, msg: MSG.telefone };
        r[q.id] = mascaraTel(d);
        return null;
      }

      case "url": {
        const v = txt(q.id);
        if (!v || v === q.opcaoPular) {
          if (q.obrigatorio) return { campo: q.id, msg: MSG.urlVazio };
          return { campo: q.id, msg: "Cole um link ou toque em “" + (q.opcaoPular || "Pular") + "”." };
        }
        const u = normalizarUrl(v);
        if (!u) return { campo: q.id, msg: MSG.url };
        r[q.id] = u;
        return null;
      }

      case "campos":
        for (const c of q.campos) {
          if (c.obrigatorio && txt(c.id).length < 2) return { campo: c.id, msg: c.erro || MSG.vazio };
          r[c.id] = txt(c.id);
        }
        return null;

      case "escolha":
        return q.obrigatorio && !r[q.id] ? { campo: q.id, msg: MSG.escolha } : null;

      case "multipla":
        return q.obrigatorio && !(r[q.id] || []).length ? { campo: q.id, msg: MSG.multipla } : null;
    }
    return null;
  }

  function mostrarErro(erro) {
    vibrar([12, 40, 12]);
    const tela = $(".screen", host);
    const p = $("#e-" + erro.campo, tela) || $(".error", tela);
    if (p) {
      p.innerHTML = '<span class="error-mark" aria-hidden="true">!</span>' + esc(erro.msg);
      p.classList.remove("show"); void p.offsetWidth; p.classList.add("show");
    }
    const campo = $("#f-" + erro.campo, tela);
    const alvo = campo || $(".options, .finals", tela);
    if (campo) {
      campo.setAttribute("aria-invalid", "true");
      if (p) campo.setAttribute("aria-describedby", p.id);
      campo.focus();
    }
    if (alvo) { alvo.classList.remove("shake"); void alvo.offsetWidth; alvo.classList.add("shake"); }
  }

  function limparErro(campoId) {
    const tela = $(".screen", host);
    if (!tela) return;
    const p = campoId ? $("#e-" + campoId, tela) : null;
    (p ? [p] : $$(".error", tela)).forEach((el) => { el.textContent = ""; el.classList.remove("show"); });
    const campo = campoId ? $("#f-" + campoId, tela) : null;
    (campo ? [campo] : $$("[aria-invalid]", tela)).forEach((el) => el.removeAttribute("aria-invalid"));
  }

  /* =========================================================
     13. Ações
     ========================================================= */
  function comecar() {
    if (travado) return;
    leadId(); // garante o ID desde o início
    evento("form_start", { lead_id: leadId() });
    estado.passo = 0;
    salvar();
    render("next");
  }

  function avancar() {
    if (travado || enviando) return;
    const q = PERGUNTAS[estado.passo];
    if (!q) return comecar();
    if (q.tipo === "final") return; // a escolha final é feita clicando numa das opções
    const erro = validar(q);
    if (erro) { mostrarErro(erro); return; }
    salvar();
    enviarParcial(q.id);
    if (estado.passo < TOTAL - 1) {
      estado.passo += 1;
      salvar();
      render("next");
    }
  }

  function voltar() {
    if (travado || enviando || saida) return;
    estado.passo = Math.max(-1, estado.passo - 1);
    salvar();
    render("back");
    if (estado.passo < 0 && guardaVoltar) { consumindoVoltar = true; history.back(); }
  }

  function pular() {
    if (travado) return;
    const q = PERGUNTAS[estado.passo];
    estado.respostas[q.id] = q.opcaoPular || "";
    salvar();
    limparErro(q.id);
    enviarParcial(q.id);
    estado.passo += 1;
    salvar();
    render("next");
  }

  function escolher(idx) {
    if (travado || enviando) return;
    const q = PERGUNTAS[estado.passo];
    const tela = $(".screen", host);
    const botoes = $$("[data-idx]", tela);

    vibrar(8);
    if (q.tipo === "escolha") {
      estado.respostas[q.id] = q.opcoes[idx];
      salvar();
      botoes.forEach((b, i) => b.setAttribute("aria-checked", String(i === idx)));
      limparErro(q.id);
      travado = true; // evita clique duplo durante a pausa
      setTimeout(() => { travado = false; avancar(); }, T_AUTO_AVANCO);
      return;
    }

    if (q.tipo === "multipla") {
      const op = q.opcoes[idx];
      let sel = (estado.respostas[q.id] || []).slice();
      if (sel.includes(op)) sel = sel.filter((x) => x !== op);
      else if (op === q.exclusiva) sel = [op];                       // "Ainda não investe" limpa as outras
      else sel = sel.filter((x) => x !== q.exclusiva).concat(op);   // escolher outra limpa a exclusiva
      // Mantém a ordem original das opções
      sel = q.opcoes.filter((x) => sel.includes(x));
      estado.respostas[q.id] = sel;
      salvar();
      botoes.forEach((b, i) => b.setAttribute("aria-checked", String(sel.includes(q.opcoes[i]))));
      limparErro(q.id);
      return;
    }

    if (q.tipo === "final") finalizar(idx, botoes);
  }

  /* =========================================================
     14. Envio e redirecionamento
     ========================================================= */
  function urlDestino(base, extras) {
    let u;
    try { u = new URL(base, location.href); } catch (e) { return base; }
    u.searchParams.set("lead_id", leadId());
    Object.keys(extras || {}).forEach((k) => u.searchParams.set(k, extras[k]));
    const f = origem.first || {};
    PARAMS_REDIRECT.forEach((k) => { if (f[k]) u.searchParams.set(k, f[k]); });
    return u.toString();
  }

  // status: "parcial" (durante o preenchimento) ou "completo" (escolha final feita)
  function montarPayload(status, ultimaEtapa) {
    const r = estado.respostas;
    const f = origem.first || {};
    const l = origem.last || {};
    const dados = {
      lead_id: leadId(),
      status: status,
      ultima_etapa: ultimaEtapa || "",
      data_hora_cliente: new Date().toISOString()
    };

    // Todas as respostas, na ordem do questions.js (perguntas novas também vão)
    PERGUNTAS.forEach((q) => {
      const ids = q.tipo === "campos" ? q.campos.map((c) => c.id) : [q.id];
      ids.forEach((id) => {
        const v = r[id];
        dados[id] = Array.isArray(v) ? v.join(", ") : (v == null ? "" : String(v));
      });
    });

    PARAMS_ORIGEM.forEach((k) => { dados[k] = f[k] || ""; });
    dados.last_utm_source = l.utm_source || "";
    dados.last_utm_medium = l.utm_medium || "";
    dados.last_utm_campaign = l.utm_campaign || "";
    dados.landing_url = origem.landing_url || "";
    dados.referrer = origem.referrer || "";
    dados.user_agent = navigator.userAgent;
    dados.website = elHp ? elHp.value : ""; // honeypot
    return dados;
  }

  /* Fila local: guarda a versão mais recente das respostas de cada lead até a planilha
     responder ok. Se a conexão cair, reenvia na próxima visita. O Apps Script faz upsert
     por lead_id, então reenviar nunca duplica a linha. */
  const fila = {
    ler() { return store.ler(CHAVE_FILA) || {}; },
    guardar(p) {
      const f = this.ler();
      const atual = f[p.lead_id];
      if (atual && atual.status === "completo" && p.status !== "completo") return; // não rebaixa
      f[p.lead_id] = p;
      store.gravar(CHAVE_FILA, f);
    },
    confirmar(p) {
      const f = this.ler();
      const atual = f[p.lead_id];
      // Só remove se ninguém mais novo entrou na fila depois deste envio
      if (atual && atual.data_hora_cliente === p.data_hora_cliente) {
        delete f[p.lead_id];
        store.gravar(CHAVE_FILA, f);
      }
    },
    reenviar() {
      const f = this.ler();
      const limite = Date.now() - FILA_VALIDADE_DIAS * 864e5;
      Object.keys(f).forEach((id) => {
        const p = f[id];
        if (!p || Date.parse(p.data_hora_cliente) < limite) { delete f[id]; return; }
        enviar(p);
      });
      store.gravar(CHAVE_FILA, f);
    }
  };

  // Envio parcial: grava o que já foi respondido, a partir do momento em que há um contato válido.
  function temContato() {
    const r = estado.respostas;
    const tel = digitosTel(r.whatsapp);
    return tel.length >= 10 || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(r.email || ""));
  }
  // Para não sobrecarregar o Apps Script, o parcial sai logo após o WhatsApp (primeiro contato)
  // e no fim de cada etapa (Contato, Quem decide, O negócio...). Cerca de 7 envios por lead.
  function enviarParcial(perguntaId) {
    if (!CFG.ENVIO_PARCIAL || !temContato() || (elHp && elHp.value)) return;
    const i = PERGUNTAS.findIndex((q) => q.id === perguntaId);
    const proxima = PERGUNTAS[i + 1];
    const fimDeEtapa = !proxima || proxima.etapa !== PERGUNTAS[i].etapa;
    if (perguntaId !== "whatsapp" && !fimDeEtapa) return;
    enviar(montarPayload("parcial", perguntaId));
  }

  // POST como text/plain (sem preflight de CORS). Se a resposta não puder ser lida, segue como enviado
  // e a cópia fica na fila para reenvio.
  function enviar(payload) {
    const url = CFG.SHEETS_ENDPOINT;
    if (!url) {
      console.info("[Nômax] SHEETS_ENDPOINT vazio em config.js. Envio simulado (" + payload.status + "):", payload);
      return Promise.resolve({ ok: true, simulado: true });
    }
    fila.guardar(payload);
    const corpo = JSON.stringify(payload);

    const req = fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: corpo,
      keepalive: true,
      redirect: "follow"
    })
      .then((res) => res.json()
        .then((j) => {
          if (j && j.ok) fila.confirmar(payload);
          return { ok: !j || j.ok !== false, resposta: j };
        })
        .catch(() => ({ ok: true, opaco: true })))
      .catch((err) => {
        // Falha de rede/CORS: tenta de novo via sendBeacon. O Apps Script faz upsert por lead_id, então não duplica.
        try { navigator.sendBeacon && navigator.sendBeacon(url, new Blob([corpo], { type: "text/plain;charset=utf-8" })); } catch (e) { /* nada */ }
        return { ok: true, fallback: true, erro: String(err) };
      });

    const timeout = espera(T_TIMEOUT_ENVIO).then(() => ({ ok: true, timeout: true }));
    return Promise.race([req, timeout]);
  }

  async function finalizar(idx, botoes) {
    const q = PERGUNTAS[estado.passo];
    const op = q.opcoes[idx];
    enviando = true;
    travado = true;

    estado.respostas[q.id] = op.rotulo;
    salvar();
    botoes.forEach((b, i) => {
      b.setAttribute("aria-checked", String(i === idx));
      b.disabled = i !== idx;
    });
    const escolhido = botoes[idx];
    escolhido.classList.add("is-loading");
    escolhido.setAttribute("aria-busy", "true");
    $(".circle-arrow", escolhido).innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';

    // Página de obrigado enquanto a carta/VSL não existir (ou se PAGINA_OBRIGADO estiver ligada)
    const urlFinal = CFG[op.destino] || "";
    const pref = op.destino === "VSL_URL" ? "assistir" : "ler";
    const paraObrigado = CFG.PAGINA_OBRIGADO !== false || !urlFinal;
    const destino = paraObrigado ? urlDestino("obrigado.html", { pref: pref }) : urlDestino(urlFinal);
    const payload = montarPayload("completo", q.id);
    // A página de obrigado usa o primeiro nome para personalizar (fica só nesta aba)
    try {
      sessionStorage.setItem("nomax_obrigado", JSON.stringify({
        nome: String(estado.respostas.nome || "").trim().split(/\s+/)[0] || "",
        pref: pref, lead_id: payload.lead_id
      }));
    } catch (e) { /* sem sessionStorage */ }
    const bot = !!payload.website;

    evento("form_submit", { preferencia: op.rotulo, lead_id: payload.lead_id });

    let res = bot ? { ok: true, descartado: true } : await enviar(payload);
    for (let t = 0; t < 2 && res.resposta && res.resposta.ok === false && res.resposta.erro === "ocupado"; t++) {
      await espera(1200);
      res = await enviar(montarPayload("completo", q.id));
    }
    if (res.ok && !bot) evento("generate_lead", { preferencia: op.rotulo, lead_id: payload.lead_id });

    // Limpa o progresso. A próxima aplicação neste aparelho ganha um novo lead_id.
    store.apagar(CHAVE_ESTADO);
    store.apagar(CHAVE_LEAD);

    saida = paraObrigado ? "Enviando suas respostas." : (op.saida || "Abrindo.");
    render("next");
    await espera(reduzMovimento.matches ? 400 : T_TELA_SAIDA);
    location.assign(destino);
  }

  /* =========================================================
     15. Eventos de interface
     ========================================================= */
  host.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !host.contains(b)) return;
    const acao = b.dataset.acao;
    if (acao === "comecar") return comecar();
    if (acao === "continuar") return avancar();
    if (acao === "pular") return pular();
    if (b.dataset.idx !== undefined) return escolher(Number(b.dataset.idx));
  });

  host.addEventListener("input", (e) => {
    const f = e.target;
    const id = f.dataset && f.dataset.campo;
    if (!id) return;
    if (f.dataset.mask === "tel") {
      const m = mascaraTel(f.value);
      if (m !== f.value) f.value = m;
    }
    estado.respostas[id] = f.value;
    salvar();
    if (f.getAttribute("aria-invalid")) limparErro(id);
  });

  elBack.addEventListener("click", voltar);

  document.addEventListener("keydown", (e) => {
    if (e.isComposing || e.defaultPrevented) return;
    const alvo = e.target;
    const tag = alvo.tagName;
    if (alvo === elHp) return;

    if (e.key === "Enter") {
      if (tag === "BUTTON" || tag === "A") return;           // deixa o clique nativo agir
      if (tag === "TEXTAREA" && e.shiftKey) return;          // nova linha
      e.preventDefault();
      if (saida) return;
      if (estado.passo < 0) comecar(); else avancar();
      return;
    }

    // Atalhos A, B, C... nas opções (só fora de campos de texto)
    if (e.metaKey || e.ctrlKey || e.altKey || tag === "INPUT" || tag === "TEXTAREA") return;
    const q = PERGUNTAS[estado.passo];
    if (!q || saida || !["escolha", "multipla", "final"].includes(q.tipo)) return;
    if (/^[a-z]$/i.test(e.key)) {
      const i = e.key.toUpperCase().charCodeAt(0) - 65;
      const botao = $$("[data-idx]", host)[i];
      if (botao) { e.preventDefault(); botao.focus(); botao.click(); }
    }
  });

  // Volta pelo botão do navegador depois do redirecionamento (bfcache)
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    saida = null; enviando = false; travado = false; guardaVoltar = false;
    estado = carregarEstado();
    origem = capturarOrigem();
    primeiraRenderizacao = true;
    render("back");
  });

  /* =========================================================
     15b. Celular: botão/gesto "voltar" do sistema e vibração
     Enquanto o lead está nas perguntas, mantemos uma entrada extra no histórico.
     O "voltar" do Android (ou do navegador) volta uma pergunta em vez de sair.
     Na abertura não há entrada extra: o voltar sai do formulário normalmente.
     ========================================================= */
  let guardaVoltar = false;
  let consumindoVoltar = false;

  function armarVoltar() {
    if (guardaVoltar || estado.passo < 0 || saida) return;
    try { history.pushState({ nomax: estado.passo }, ""); guardaVoltar = true; } catch (e) { /* sem histórico */ }
  }

  window.addEventListener("popstate", () => {
    if (!guardaVoltar) return;
    guardaVoltar = false;
    if (consumindoVoltar) { consumindoVoltar = false; return; }
    if (saida || enviando || estado.passo < 0) return;
    if (travado) { armarVoltar(); return; } // no meio de uma transição: ignora este toque
    estado.passo -= 1;
    salvar();
    render("back"); // render re-arma a entrada se ainda estiver nas perguntas
  });

  function vibrar(padrao) {
    try { if (navigator.vibrate && !reduzMovimento.matches) navigator.vibrate(padrao); } catch (e) { /* sem suporte */ }
  }

  /* =========================================================
     16. Início
     ========================================================= */
  if (!TOTAL) {
    host.innerHTML = '<p class="q-help">Nenhuma pergunta ativa em questions.js.</p>';
    return;
  }
  leadId();
  render("next");
  // Reenvia o que ficou pendente de visitas anteriores (sem atrapalhar o carregamento)
  setTimeout(() => fila.reenviar(), 1500);
})();
