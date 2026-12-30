import {mkdir,readFile,writeFile} from 'node:fs/promises';
const assets={};for(const f of ['index.html','style.css','app.js','core.js','seed.json','vetc.json','register.js','members.js','google-login.js','logout.js'])assets['/'+f]=await readFile('assets/'+f,'utf8');
const core=assets['/core.js'].replace(/^export /gm,'');
const priceHistory=(await readFile('worker/price-history.js','utf8')).replace(/^export /gm,'');
const result=core+'\nconst ASSETS='+JSON.stringify(assets)+';\n'+priceHistory+'\n'+await readFile('worker/google.js','utf8')+'\n'+await readFile('worker/index.js','utf8');
await mkdir('dist/server', {recursive: true});
await writeFile('dist/server/index.js',result);
