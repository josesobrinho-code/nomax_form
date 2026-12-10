/*
 * Configuração do formulário de aplicação da Nômax.
 * Edite aqui as URLs e as chaves. Não é preciso mexer no app.js.
 */
window.NOMAX_CONFIG = {
  // URL do Web App do Google Apps Script (termina em /exec). Vazio = não envia (modo de teste local).
  SHEETS_ENDPOINT: "https://script.google.com/macros/s/AKfycbzlhYL6VtwJFpt84WkCku27Jf-ErtH3o0mrW-UDNKCDNsdUM1jP8QY8ohhfFyvd4mM5gA/exec",

  // Destinos da escolha final. Provisórios até a próxima sprint.
  CARTA_URL: "https://exemplo.com/carta",
  VSL_URL: "https://exemplo.com/vsl",

  // true = o link da peça é obrigatório. false = aparece a opção "Não tenho agora".
  PECA_OBRIGATORIA: true,

  // true = grava as respostas na planilha a cada pergunta (status "parcial"),
  // a partir do momento em que o lead deixou WhatsApp ou e-mail. Assim quem abandona no meio não se perde.
  ENVIO_PARCIAL: true,

  // false = esconde a pergunta de faturamento (pendente de aprovação do Gabriel).
  MOSTRAR_FATURAMENTO: true,

  // Link da política de privacidade (placeholder até existir a página).
  POLITICA_URL: "#politica-de-privacidade"
};
