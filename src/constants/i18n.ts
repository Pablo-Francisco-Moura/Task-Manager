import pt from "../locale/pt.json";
import en from "../locale/en.json";
import ptActivity from "../locale/pt.activity.json";
import enActivity from "../locale/en.activity.json";
import ptWorkspace from "../locale/pt.workspace.json";
import enWorkspace from "../locale/en.workspace.json";

export const I18N_RESOURCES = {
  pt: { translation: { ...pt, ...ptActivity, ...ptWorkspace } },
  en: { translation: { ...en, ...enActivity, ...enWorkspace } },
};
