import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const source=resolve(root,'src/services/formulas/engine');
const frontendRoot=process.env.CUBS_FRONTEND_ROOT?.trim()||resolve(root,'../frontend-cubs');
const target=resolve(frontendRoot,'src/shared/formula-engine');
const mode=process.argv[2];
if(!['sync','check'].includes(mode))throw new Error('Uso: formula-engine.mjs <sync|check>');
for(const name of (await readdir(source)).filter(name=>!name.includes('.test.') && /\.(ts|js)$/.test(name))){
  const content=await readFile(resolve(source,name),'utf8');
  // Keep the formatter inside the standalone cubs-database package.
  const destination=['formatDurationDays.ts','formatFormulaCurrency.ts','formulaFilter.ts'].includes(name)
    ? resolve(frontendRoot,'src/shared/cubs-database',name)
    : resolve(target,name);
  if(mode==='sync'){
    await mkdir(dirname(destination),{recursive:true});
    await writeFile(destination,content);
  }
  else if(content.replaceAll('\r\n','\n')!==(await readFile(destination,'utf8')).replaceAll('\r\n','\n'))throw new Error(`Motor divergente: ${name}`);
}
console.log(`Formula engine ${mode}.`);
