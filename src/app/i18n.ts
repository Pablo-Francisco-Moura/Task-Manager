import { createInstance } from "i18next";
import { I18N_RESOURCES } from "@/constants";
import { initReactI18next } from "react-i18next";
import type { TypeLocale } from "@/types";

export function createI18nInstance(language: TypeLocale) {
  const instance = createInstance();
  void instance.use(initReactI18next).init({
    lng: language,
    resources: I18N_RESOURCES,
    fallbackLng: "pt",
    initImmediate: false,
    interpolation: { escapeValue: false },
  });

  return instance;
}
