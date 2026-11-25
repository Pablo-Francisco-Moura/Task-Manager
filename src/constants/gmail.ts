import type { TypeGmailCategoryPreset } from "@/types";

export const GMAIL_ENCRYPTION_ALGORITHM = "aes-256-gcm";

export const GMAIL_MESSAGE_WEB_URL = "https://mail.google.com/mail/u/0/#all/";

export const GMAIL_CUSTOM_CATEGORY_ID = "custom";

export const GMAIL_CATEGORY_PRESETS: readonly TypeGmailCategoryPreset[] = [
  {
    id: "job-opportunities",
    translationKey: "gmail.categories.jobOpportunities",
    defaultKeywords: [
      "vaga",
      "oportunidade",
      "emprego",
      "candidatura",
      "entrevista",
      "job",
      "career",
      "application",
      "interview",
    ],
  },
  {
    id: "promotions",
    translationKey: "gmail.categories.promotions",
    defaultKeywords: [
      "promoção",
      "desconto",
      "oferta",
      "cupom",
      "sale",
      "discount",
      "offer",
      "coupon",
    ],
  },
  {
    id: "finance",
    translationKey: "gmail.categories.finance",
    defaultKeywords: [
      "fatura",
      "boleto",
      "pagamento",
      "cobrança",
      "invoice",
      "bill",
      "payment",
      "statement",
    ],
  },
  {
    id: "travel",
    translationKey: "gmail.categories.travel",
    defaultKeywords: [
      "viagem",
      "passagem",
      "reserva",
      "hotel",
      "voo",
      "travel",
      "flight",
      "booking",
    ],
  },
  {
    id: "shopping-delivery",
    translationKey: "gmail.categories.shoppingDelivery",
    defaultKeywords: [
      "pedido",
      "entrega",
      "rastreio",
      "encomenda",
      "order",
      "delivery",
      "tracking",
      "shipment",
    ],
  },
  {
    id: "events",
    translationKey: "gmail.categories.events",
    defaultKeywords: [
      "compromisso",
      "evento",
      "reunião",
      "convite",
      "appointment",
      "event",
      "meeting",
      "invitation",
    ],
  },
  {
    id: "subscriptions",
    translationKey: "gmail.categories.subscriptions",
    defaultKeywords: [
      "assinatura",
      "renovação",
      "subscription",
      "renewal",
      "membership",
    ],
  },
  {
    id: "security",
    translationKey: "gmail.categories.security",
    defaultKeywords: [
      "segurança",
      "login",
      "senha",
      "verificação",
      "security",
      "password",
      "verification",
    ],
  },
  {
    id: "documents",
    translationKey: "gmail.categories.documents",
    defaultKeywords: [
      "documento",
      "contrato",
      "assinatura digital",
      "document",
      "contract",
      "e-signature",
    ],
  },
];
