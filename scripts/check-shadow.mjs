// Fails when a .jsx file declares a variable called `h` or `Fragment`.
// The JSX compiler turns <div> into h('div'), so a local called `h` makes every tag inside its scope crash.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const names = ['h', 'Fragment'];
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (p.endsWith('.jsx')) files.push(p);
  }
})(path.join(ROOT, 'client/src'));

let bad = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*|import\b)/.test(line)) return;
    for (const n of names) {
      const id = `(?<![.\\w$])${n}(?![\\w$:(])`;
      const patterns = [
        new RegExp(`\\b(?:const|let|var)\\s+${id}`),
        new RegExp(`\\b(?:const|let|var)\\s+[\\[{][^=]*${id}[^=]*[\\]}]\\s*=`),
        new RegExp(`${id}\\s*=>`),
        new RegExp(`\\([^()]*${id}[^()]*\\)\\s*=>`),
        new RegExp(`\\bfunction\\s*\\w*\\s*\\([^)]*${id}`),
        new RegExp(`\\bcatch\\s*\\(\\s*${id}`),
      ];
      if (patterns.some((r) => r.test(line))) {
        bad++;
        console.log(`${path.relative(ROOT, file)}:${i + 1}: "${n}" shadows the JSX function -> ${line.trim()}`);
      }
    }
  });
}
if (bad) { console.error(`\n${bad} shadowing problem(s)`); process.exit(1); }
console.log(`ok: no shadowing of h/Fragment in ${files.length} jsx files`);
