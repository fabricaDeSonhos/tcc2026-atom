import { mkdir, open, readFile, copyFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const document = fileURLToPath(new URL('../monografia/document/', import.meta.url));
await mkdir(path.join(document, 'build/capitulos'), { recursive: true });
const commands = [
  ['pdflatex', ['-interaction=nonstopmode', '-halt-on-error', '-output-directory=build', 'main.tex'], 'pass-1.log'],
  ['biber', ['--input-directory', 'build', '--output-directory', 'build', 'main'], 'biber-console.log'],
  ['pdflatex', ['-interaction=nonstopmode', '-halt-on-error', '-output-directory=build', 'main.tex'], 'pass-2.log'],
  ['pdflatex', ['-interaction=nonstopmode', '-halt-on-error', '-output-directory=build', 'main.tex'], 'pass-3.log'],
];
for (const [program, args, logName] of commands) {
  const log = await open(path.join(document, 'build', logName), 'w');
  let code;
  try {
    code = await new Promise((resolve, reject) => {
      const process = spawn(program, args, { cwd: document, stdio: ['ignore', log.fd, log.fd] });
      process.on('error', reject);
      process.on('close', resolve);
    });
  } finally {
    await log.close();
  }
  if (code !== 0) {
    console.error((await readFile(path.join(document, 'build', logName), 'utf8')).split('\n').slice(-30).join('\n'));
    throw new Error(`${program} falhou: confira monografia/document/build/${logName}`);
  }
}
const log = await readFile(path.join(document, 'build/main.log'), 'utf8');
if (/undefined references|Citation .+ undefined|Reference .+ undefined|Rerun to get cross-references right|Please \(re\)run Biber/i.test(log)) {
  throw new Error('A compilação ainda contém referências pendentes. Confira build/main.log.');
}
await copyFile(path.join(document, 'build/main.pdf'), path.resolve(document, '../monografia.pdf'));
console.log('Monografia compilada e atualizada em monografia/monografia.pdf.');
