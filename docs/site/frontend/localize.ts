// Same lookup for the server HTML and labels inserted by interactive lessons.
export function translate(value: string, dictionary: Record<string, string>) {
  const key = value.trim().replace(/\s+/g, " ");
  const duration = key.match(/^(\d+(?:\.\d+)?) ms$/);
  if (duration && dictionary.ms) return value.replace(" ms", " " + dictionary.ms);
  const count = key.match(/^(\d+ \/ \d+) complete$/);
  if (count) return dictionary["{count} complete"].replace("{count}", count[1]);
  const pages = key.match(/^Pages read: (\d+)$/);
  if (pages && dictionary["Pages read: {pages}"])
    return dictionary["Pages read: {pages}"].replace("{pages}", pages[1]);
  if (!Object.hasOwn(dictionary, key)) return value;
  return value.replace(value.trim(), () => dictionary[key]);
}

export const excluded =
  "script,style,pre,code,kbd,samp,textarea,template,.hl,.line,[translate=no],.locale-picker";
export const attributes = ["aria-label", "placeholder", "alt", "title"];
