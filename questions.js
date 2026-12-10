/*
 * Perguntas do formulário.
 *
 * Para editar uma pergunta, mude o texto aqui. Para desligar, use `ativo: false`.
 * Tipos aceitos: texto, texto_longo, telefone, email, url, campos (2 campos na mesma tela),
 * escolha (única, avança sozinha), multipla (várias opções) e final (envia o formulário).
 * O valor gravado na planilha é o próprio texto da opção.
 * `erro` (opcional) troca a mensagem padrão de campo vazio.
 */

window.NOMAX_ABERTURA = {
  titulo: "Onde sua empresa perde oportunidades?",
  texto: "Responda algumas perguntas sobre o seu negócio. No final, você escolhe como quer conhecer o trabalho da Nômax.",
  botao: "Começar"
};

// Etapas mostradas na lateral (desktop) e no cabeçalho (mobile).
window.NOMAX_ETAPAS = [
  { id: "contato",   titulo: "Contato" },
  { id: "decisao",   titulo: "Quem decide" },
  { id: "negocio",   titulo: "O negócio" },
  { id: "aquisicao", titulo: "Aquisição" },
  { id: "equipe",    titulo: "Equipe" },
  { id: "peca",      titulo: "A peça" },
  { id: "escolha",   titulo: "Escolha" }
];

window.NOMAX_PERGUNTAS = [
  // 01 Contato
  {
    id: "nome", etapa: "contato", tipo: "texto", obrigatorio: true,
    pergunta: "Qual é o seu nome?",
    placeholder: "Nome e sobrenome",
    autocomplete: "name",
    erro: "Digite seu nome."
  },
  {
    id: "whatsapp", etapa: "contato", tipo: "telefone", obrigatorio: true,
    pergunta: "Seu WhatsApp",
    placeholder: "(00) 00000-0000",
    autocomplete: "tel-national"
  },
  {
    id: "email", etapa: "contato", tipo: "email", obrigatorio: true,
    pergunta: "Seu e-mail",
    placeholder: "nome@empresa.com.br",
    autocomplete: "email"
  },

  {
    id: "empresa", etapa: "contato", tipo: "campos",
    pergunta: "Nome da empresa e site ou Instagram",
    campos: [
      { id: "empresa",        rotulo: "Empresa",           placeholder: "Nome da empresa",           obrigatorio: true, autocomplete: "organization", erro: "Informe o nome da empresa." },
      { id: "site_instagram", rotulo: "Site ou Instagram", placeholder: "empresa.com.br ou @perfil", obrigatorio: true, erro: "Informe o site ou o Instagram." }
    ]
  },

  // 02 Quem decide
  {
    id: "papel", etapa: "decisao", tipo: "escolha", obrigatorio: true,
    pergunta: "Qual é o seu papel na empresa?",
    opcoes: ["Fundador ou sócio", "CEO ou diretor", "Gestor de marketing ou vendas", "Outro"]
  },
  {
    id: "decisor", etapa: "decisao", tipo: "escolha", obrigatorio: true,
    pergunta: "Quem decide sobre investimento em marketing?",
    opcoes: ["Eu decido", "Decido com sócios", "Outra pessoa decide"]
  },

  // 03 O negócio
  {
    id: "oferta", etapa: "negocio", tipo: "texto_longo", obrigatorio: true,
    pergunta: "O que sua empresa vende e para quem?",
    placeholder: "Ex.: o produto ou serviço principal e o cliente que compra.",
    erro: "Conte em poucas palavras o que a empresa vende."
  },
  {
    // Liga e desliga em config.js (MOSTRAR_FATURAMENTO).
    id: "faturamento", etapa: "negocio", tipo: "escolha", obrigatorio: true,
    flag: "MOSTRAR_FATURAMENTO",
    pergunta: "Qual o faturamento mensal da sua empresa?",
    opcoes: [
      "Até R$50 mil",
      "R$50 mil a R$150 mil",
      "R$150 mil a R$500 mil",
      "R$500 mil a R$1 milhão",
      "R$1 milhão a R$5 milhões",
      "Acima de R$5 milhões"
    ]
  },

  // 04 Aquisição
  {
    id: "canais", etapa: "aquisicao", tipo: "multipla", obrigatorio: true,
    pergunta: "Como a empresa atrai clientes hoje?",
    apoio: "Marque todas as opções que se aplicam.",
    opcoes: ["Meta Ads", "Google Ads", "Conteúdo orgânico", "Indicação", "Prospecção ativa", "Eventos", "Ainda não investe em aquisição"],
    exclusiva: "Ainda não investe em aquisição" // desmarca as outras quando escolhida
  },
  {
    id: "investimento_midia", etapa: "aquisicao", tipo: "escolha", obrigatorio: true,
    pergunta: "Quanto investe por mês em mídia paga?",
    opcoes: [
      "Até R$3 mil",
      "De R$3 mil a R$5 mil",
      "De R$5 mil a R$10 mil",
      "De R$10 mil a R$20 mil",
      "De R$20 mil a R$50 mil",
      "R$50 mil ou mais"
    ]
  },

  // 05 Equipe
  {
    id: "executa_marketing", etapa: "equipe", tipo: "escolha", obrigatorio: true,
    pergunta: "Quem executa o marketing hoje?",
    opcoes: ["Equipe interna", "Agência", "Freelancers", "Eu mesmo", "Misto"]
  },
  {
    id: "atende_leads", etapa: "equipe", tipo: "escolha", obrigatorio: true,
    pergunta: "Quem atende os leads que chegam?",
    opcoes: ["Time comercial", "Eu mesmo", "Atendimento geral", "Ninguém fixo"]
  },

  // 06 A peça
  {
    // ⚠️ Obrigatória ou não: config.js (PECA_OBRIGATORIA).
    id: "peca_url", etapa: "peca", tipo: "url",
    pergunta: "Cole o link de um anúncio ou de uma página da sua empresa.",
    apoio: "É por ela que começa a análise.",
    placeholder: "https://",
    opcaoPular: "Não tenho agora"
  },

  // 07 Escolha
  {
    id: "preferencia", etapa: "escolha", tipo: "final", obrigatorio: true,
    pergunta: "Como você prefere conhecer a proposta da Nômax?",
    opcoes: [
      { rotulo: "Quero ler",      sub: "Carta", destino: "CARTA_URL", saida: "Abrindo a carta." },
      { rotulo: "Quero assistir", sub: "Vídeo", destino: "VSL_URL",   saida: "Abrindo o vídeo." }
    ]
  }
];
