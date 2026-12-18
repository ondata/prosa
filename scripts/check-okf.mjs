// Checks that the documentation follows OKF v0.2 (Open Knowledge Format): every concept has a YAML frontmatter
// with a non-empty `type`, index.md has no frontmatter (okf_version aside) and log.md dates are YYYY-MM-DD.
// Covers docs/, GLOSSARY.md, design/SPEC.md and design/EXTENSION.md. Exits 1 if a file fails. See CONTRIBUTING.md.
//
//   node scripts/check-okf.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'yaml';

const files = [
  ...readdirSync('docs', { recursive: true }).filter((f) => f.endsWith('.md')).map((f) => join('docs', f)),
  'GLOSSARY.md',
  join('design', 'SPEC.md'),
  join('design', 'EXTENSION.md'),
];

function frontmatter(text) {
  const m = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---(\n|$)/);
  return m && m[1];
}

const errors = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const fm = frontmatter(text);
  const name = basename(file);
  if (name === 'index.md') {
    if (fm !== null && Object.keys(parse(fm) ?? {}).some((k) => k !== 'okf_version'))
      errors.push(`${file}: index.md takes no frontmatter, apart from okf_version`);
    if (!/^# /m.test(text)) errors.push(`${file}: index.md needs at least one section heading`);
  } else if (name === 'log.md') {
    for (const h of text.match(/^## .*/gm) ?? [])
      if (!/^## \d{4}-\d{2}-\d{2}\s*$/.test(h)) errors.push(`${file}: log heading "${h}" is not YYYY-MM-DD`);
  } else if (fm === null) {
    errors.push(`${file}: no YAML frontmatter`);
  } else {
    let data;
    try {
      data = parse(fm);
    } catch (e) {
      errors.push(`${file}: frontmatter is not valid YAML (${e.message.split('\n')[0]})`);
      continue;
    }
    if (typeof data?.type !== 'string' || !data.type.trim()) errors.push(`${file}: frontmatter has no type`);
  }
}

for (const e of errors) console.error(e);
console.log(`${files.length} files checked, ${errors.length} problems`);
process.exit(errors.length ? 1 : 0);
