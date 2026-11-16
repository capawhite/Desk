import { en, type MessageTree } from "./messages/en";
import { es } from "./messages/es";
import type { Locale } from "./locales";

const catalogs: Record<Locale, MessageTree> = { en, es };

export type MessageKey = Leaves<MessageTree>;

type Leaves<T, Prefix extends string = ""> = T extends string
  ? Prefix extends ""
    ? never
    : Prefix
  : {
      [K in keyof T & string]: Leaves<T[K], Prefix extends "" ? K : `${Prefix}.${K}`>;
    }[keyof T & string];

export type TranslateVars = Record<string, string | number>;

function getPath(tree: MessageTree, key: string): string | undefined {
  const parts = key.split(".");
  let cur: unknown = tree;
  for (const part of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

function interpolate(template: string, vars?: TranslateVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] != null ? String(vars[name]) : `{${name}}`,
  );
}

/** Pick plural key: `key_other` when count !== 1 and that key exists. */
function resolvePluralKey(locale: Locale, key: string, vars?: TranslateVars): string {
  if (vars?.count == null) return key;
  const count = Number(vars.count);
  if (count === 1) return key;
  const other = `${key}_other`;
  if (getPath(catalogs[locale], other) != null || getPath(en, other) != null) return other;
  return key;
}

export function translate(locale: Locale, key: MessageKey, vars?: TranslateVars): string {
  const resolved = resolvePluralKey(locale, key, vars);
  const raw =
    getPath(catalogs[locale], resolved) ?? getPath(en, resolved) ?? getPath(en, key) ?? key;
  return interpolate(raw, vars);
}

export type TFunction = (key: MessageKey, vars?: TranslateVars) => string;

export function createTranslator(locale: Locale): TFunction {
  return (key, vars) => translate(locale, key, vars);
}
