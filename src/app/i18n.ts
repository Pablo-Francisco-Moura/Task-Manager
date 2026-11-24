import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";
import type { TypeLocale } from "@/types";
import { I18N_RESOURCES } from "@/constants";

export function createI18nInstance(language: TypeLocale) {
  const instance = createInstance();
  void instance.use(initReactI18next).init({
    resources: I18N_RESOURCES,
    lng: language,
    fallbackLng: "pt",
    initImmediate: false,
    interpolation: { escapeValue: false },
  });

  return instance;
}
