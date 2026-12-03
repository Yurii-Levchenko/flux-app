// Перевірка українського перекладу: `node scripts/i18n-check.mjs` (з папки app).
// 1) Кожен t("…"), tk("…") і tn(n, "…", "…") у коді має переклад у src/i18n/uk-*.ts (інакше — помилка, код виходу 1).
// 2) Переклад множини має рівно три форми: "1|2–4|5+".
// 3) Підказка (не помилка): англійський текст у JSX чи в title/label/placeholder…, не обгорнутий у t().
//    Ключ --strict робить підказки помилками.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// fileURLToPath, а не .pathname: шлях з пробілом («final projekt») інакше лишається закодованим (%20).
const root = fileURLToPath(new URL("..", import.meta.url));
const strict = process.argv.includes("--strict");

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

const STR = String.raw`"(?:[^"\\]|\\.)*"`;
const dict = new Map();
const from = new Map();
const conflicts = [];
for (const f of walk(join(root, "src", "i18n"))) {
  const name = f.split(/[\\/]/).pop();
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(new RegExp(String.raw`^\s*(${STR})\s*:\s*(${STR})\s*,?\s*$`));
    if (!m) continue;
    const [key, value] = [JSON.parse(m[1]), JSON.parse(m[2])];
    // Той самий ключ з різним перекладом у двох файлах — один із перекладів тихо перекриває інший.
    if (dict.has(key) && dict.get(key) !== value) conflicts.push(`${JSON.stringify(key)}: ${from.get(key)} «${dict.get(key)}» ≠ ${name} «${value}»`);
    dict.set(key, value);
    from.set(key, name);
  }
}

const files = [...walk(join(root, "app")), ...walk(join(root, "src")).filter((f) => !f.includes(`${join("src", "i18n")}`) && !f.endsWith("i18n.ts"))];
const missing = [];
const badPlural = [];
const hints = [];
const used = new Set();

const PROP = /\b(title|label|placeholder|subtitle|text|hint|empty|applyTitle|accessibilityLabel|message)=\s*"([^"]*[A-Za-z]{2}[^"]*)"/g;
const JSXTEXT = />[ \t]*([A-Za-z][^<>{}\n;=]*?[A-Za-z.!?…:])[ \t]*</g;
const CALLS = /\b(?:toast|comingSoon|setError|Alert\.alert|confirm|Error)\(\s*"([^"]*[A-Za-z]{2}[^"]*)"/g;
const OBJ = /\b(label|title|empty|hint|subtitle|text|message|body)\s*:\s*"([^"]*[A-Za-z]{2}[^"]*)"/g;

for (const f of files) {
  const src = readFileSync(f, "utf8");
  const rel = relative(root, f).replace(/\\/g, "/");
  const line = (i) => src.slice(0, i).split("\n").length;
  for (const m of src.matchAll(new RegExp(String.raw`\b(?:t|tk)\(\s*(${STR})`, "g"))) {
    const key = JSON.parse(m[1]);
    used.add(key);
    if (!dict.has(key)) missing.push(`${rel}:${line(m.index)}  ${JSON.stringify(key)}`);
  }
  for (const m of src.matchAll(new RegExp(String.raw`\btc\(\s*(${STR})\s*,\s*(${STR})`, "g"))) {
    const key = `${JSON.parse(m[1])}::${JSON.parse(m[2])}`;
    used.add(key);
    if (!dict.has(key)) missing.push(`${rel}:${line(m.index)}  ${JSON.stringify(key)}`);
  }
  for (const m of src.matchAll(new RegExp(String.raw`\btn\([^,()]*(?:\([^()]*\))?[^,()]*,\s*(${STR})\s*,\s*(${STR})`, "g"))) {
    const key = `${JSON.parse(m[1])}|${JSON.parse(m[2])}`;
    used.add(key);
    if (!dict.has(key)) missing.push(`${rel}:${line(m.index)}  ${JSON.stringify(key)}  (plural: "1|2–4|5+")`);
    else if (dict.get(key).split("|").length !== 3) badPlural.push(`${rel}:${line(m.index)}  ${JSON.stringify(key)}`);
  }
  for (const re of [PROP, JSXTEXT, CALLS, OBJ]) {
    for (const m of src.matchAll(re)) {
      const text = m[2] ?? m[1];
      if (/^(Mintbinder|Pro|TCGplayer|Cardmarket|PSA|CGC|BGS|EN|JP|USD|EUR|OK)$/.test(text.trim())) continue;
      hints.push(`${rel}:${line(m.index)}  ${JSON.stringify(text.trim())}`);
    }
  }
}

const report = (title, list) => list.length && console.log(`\n${title} (${list.length}):\n  ${list.join("\n  ")}`);
report("Немає перекладу", missing);
report("Множина не з трьох форм", badPlural);
report("Різні переклади одного ключа", conflicts);
report("Можливо, не обгорнуто в t()", hints);
console.log(`\nСловник: ${dict.size} записів, у коді використано ${used.size}.`);
process.exit(missing.length || badPlural.length || conflicts.length || (strict && hints.length) ? 1 : 0);
