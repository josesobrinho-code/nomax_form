/*
 * Configuração do formulário de aplicação da Nômax.
 * Edite aqui as URLs e as chaves. Não é preciso mexer no app.js.
 */
window.NOMAX_CONFIG = {
  // URL do Web App do Google Apps Script (termina em /exec). Vazio = não envia (modo de teste local).
  SHEETS_ENDPOINT: "https://script.google.com/macros/s/AKfycbzlhYL6VtwJFpt84WkCku27Jf-ErtH3o0mrW-UDNKCDNsdUM1jP8QY8ohhfFyvd4mM5gA/exec",

  // Destinos da escolha final (próxima sprint). Vazio = ainda não existe.
  CARTA_URL: "",
  VSL_URL: "",

  // true = depois do envio, o lead vai para a página de obrigado (obrigado.html).
  //        Se a carta/VSL já existir, a página mostra um botão para ela.
  // false = vai direto para a carta ou a VSL (só funciona com as URLs acima preenchidas).
  PAGINA_OBRIGADO: true,

  // true = o link da peça é obrigatório. false = aparece a opção "Não tenho agora".
  PECA_OBRIGATORIA: true,

  // true = grava as respostas na planilha a cada pergunta (status "parcial"),
  // a partir do momento em que o lead deixou WhatsApp ou e-mail. Assim quem abandona no meio não se perde.
  ENVIO_PARCIAL: true,

  // false = esconde a pergunta de faturamento (pendente de aprovação do Gabriel).
  MOSTRAR_FATURAMENTO: true,

  // Link da política de privacidade.
  POLITICA_URL: "politica-de-privacidade.html"
};
