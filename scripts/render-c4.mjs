import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const svg = fileURLToPath(new URL('../assets/atom-c4-horizontal.svg', import.meta.url));
const png = fileURLToPath(new URL('../assets/atom-c4-horizontal.png', import.meta.url));
await sharp(svg, { density: 192 }).png().toFile(png);
console.log('C4 compartilhado gerado: assets/atom-c4-horizontal.png');
