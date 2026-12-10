/*
 * Nômax · Página de obrigado
 * Mostra o primeiro nome (guardado só nesta aba pelo formulário), o código da aplicação
 * e, se a carta/VSL já existir no config.js, um botão para ela com lead_id e UTMs.
 */
(function () {
  "use strict";
  var CFG = window.NOMAX_CONFIG || {};
  var q = new URLSearchParams(location.search);

  var dados = {};
  try { dados = JSON.parse(sessionStorage.getItem("nomax_obrigado") || "{}") || {}; } catch (e) { /* sem sessionStorage */ }

  var leadId = q.get("lead_id") || dados.lead_id || "";
  var pref = q.get("pref") || dados.pref || "";
  var nome = String(dados.nome || "").slice(0, 30);

  // Título palavra por palavra (mesma animação do formulário). Texto via textContent: sem HTML do usuário.
  var titulo = document.getElementById("titulo");
  titulo.textContent = "";
  (nome ? "Obrigado, " + nome + "." : "Obrigado.").split(/\s+/).forEach(function (p, i) {
    var w = document.createElement("span"); w.className = "w";
    var wi = document.createElement("span"); wi.className = "wi"; wi.style.setProperty("--w", i); wi.textContent = p;
    w.appendChild(wi); titulo.appendChild(w); titulo.appendChild(document.createTextNode(" "));
  });

  // Código da aplicação (ajuda o time a achar a linha na planilha)
  if (/^[a-z0-9]{6,40}$/i.test(leadId)) {
    document.getElementById("codigo-id").textContent = leadId;
    document.getElementById("codigo").hidden = false;
  }

  // Botão para a carta ou a VSL, só quando a URL existir
  var base = pref === "assistir" ? CFG.VSL_URL : CFG.CARTA_URL;
  if (base) {
    try {
      var u = new URL(base, location.href);
      if (leadId) u.searchParams.set("lead_id", leadId);
      ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref"].forEach(function (k) {
        var v = q.get(k); if (v) u.searchParams.set(k, v);
      });
      document.getElementById("cta-link").href = u.toString();
      document.getElementById("cta-texto").textContent = pref === "assistir" ? "Assistir ao vídeo" : "Ler a carta";
      document.getElementById("cta").hidden = false;
    } catch (e) { /* URL inválida no config: sem botão */ }
  }

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: "thank_you_view", lead_id: leadId, preferencia: pref === "assistir" ? "Quero assistir" : (pref ? "Quero ler" : "") });
})();
