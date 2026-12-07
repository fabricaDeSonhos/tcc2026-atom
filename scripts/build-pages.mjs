import { cp, mkdir, readFile, readdir, rm, lstat, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, '_site');
// The publication is assembled from this explicit list, never from the repository root.
const entries = [
  ['site', '.'],
  ['slides/slides.html', 'slides/index.html'],
  ['slides/static/raftscope', 'slides/static/raftscope'],
  ['slides/ifc-logo.png', 'slides/ifc-logo.png'],
  ['slides/NotoSans-VariableFont_wdth,wght.ttf', 'slides/NotoSans-VariableFont_wdth,wght.ttf'],
  ['slides/OFL.txt', 'slides/OFL.txt'],
  ['assets/atom-c4-horizontal.png', 'assets/atom-c4-horizontal.png'],
  ['assets/sigaa-selecao-vinculo.png', 'assets/sigaa-selecao-vinculo.png'],
  ['assets/sigaa-contexto-campus.png', 'assets/sigaa-contexto-campus.png'],
  ['assets/qr-ifc-blumenau.svg', 'assets/qr-ifc-blumenau.svg'],
  ['assets/qr-ifc-videira.svg', 'assets/qr-ifc-videira.svg'],
  ['assets/qr-ifc-riodosul.svg', 'assets/qr-ifc-riodosul.svg'],
  ['monografia/document/figuras/raft-protocol.png', 'monografia/document/figuras/raft-protocol.png'],
  ['monografia/monografia.pdf', 'monografia/monografia.pdf'],
];

if (path.dirname(output) !== path.resolve(root) || (await lstat(output).catch(() => null))?.isSymbolicLink()) {
  throw new Error('Diretório de publicação inválido.');
}
for (const [source] of entries) await stat(path.join(root, source));
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const [source, target] of entries) {
  const destination = path.join(output, target);
  await mkdir(path.dirname(destination), { recursive: true });
  await cp(path.join(root, source), destination, { recursive: true });
}
const pdf = await readFile(path.join(output, 'monografia/monografia.pdf'));
if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('PDF inválido.');
const published = await readdir(output);
if (published.some(name => ['frontend-atom', 'backend-atom', 'node_modules', '.git'].includes(name))) {
  throw new Error('Arquivo de aplicação incluído na publicação.');
}
console.log('Pages preparado em _site/: slides, monografia e links do projeto.');
