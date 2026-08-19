import { en } from "./en";
import { pt } from "./pt";

const dictionaries: Record<string, any> = { en, pt };

export function getDictionary(locale: string) {
  return dictionaries[locale] ?? dictionaries.en;
}
