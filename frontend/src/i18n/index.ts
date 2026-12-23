import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import bn from "./locales/bn.json";

// সব লেখা এই file গুলোতে থাকে। English যোগ করতে locales/en.json বানিয়ে
// resources এ { en: { translation: en } } দিন (design §9, ধাপ ৭)।
i18n.use(initReactI18next).init({
  resources: { bn: { translation: bn } },
  lng: localStorage.getItem("basadekho.lang") ?? "bn",
  fallbackLng: "bn",
  interpolation: { escapeValue: false },
});

export default i18n;
