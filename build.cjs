'use strict';
const fs=require('node:fs'), path=require('node:path');
function compile(sourceRoot, entry, esbuild, allowed) {
  const path = require('node:path');
  const r = esbuild.buildSync({
    absWorkingDir: sourceRoot, nodePaths: (process.env.NODE_PATH||'').split(path.delimiter).filter(Boolean),
    stdin: {contents:entry, sourcefile:'main.tsx', resolveDir:sourceRoot, loader:'tsx'},
    outfile:'app.js', alias:{'@':sourceRoot},
    define:{'process.env.NODE_ENV':JSON.stringify('production')},
    bundle:true, write:false, minify:true, metafile:true, sourcemap:false,
    platform:'browser', target:['es2020'], format:'iife', jsx:'automatic',
    tsconfigRaw:{compilerOptions:{jsx:'react-jsx'}},
    charset:'utf8', legalComments:'inline', external:['/favicon.svg','/bridge.svg','*/bridge.svg','*/favicon.svg']
  });
  for (const raw of Object.keys(r.metafile.inputs)) {
    const key=raw.split('\\').join('/');
    if (!allowed.includes(key) && !['main.tsx','<stdin>'].includes(key) &&
        !/(^|\/)node_modules\/(react|react-dom|scheduler|fflate|lucide-react)\//.test(key))
      throw Error('Unexpected client dependency: '+key);
  }
  const files={};
  for (const out of r.outputFiles) {
    const name=path.basename(out.path);
    if (!['app.js','app.css'].includes(name)) throw Error('Unexpected output: '+name);
    files[name]=out.text.replace(/(["'(])\/(bridge|favicon)\.svg/g,'$1./$2.svg');
  }
  if (!files['app.js'] || !files['app.css']) throw Error('Missing JavaScript or CSS');
  return files;
}
const root=path.join(__dirname,'src');
const entry=fs.readFileSync(path.join(root,'main.tsx'),'utf8');
const files=compile(root,entry,require('esbuild'),["app/Progress.tsx","app/progress.css","app/workspace.css","app/officeText.ts","app/taskFiles.css","app/localVault.ts","app/TaskFiles.tsx","app/trusted.ts","app/Calendar.tsx","app/calendar.css","lib/files.ts","app/Board.tsx","app/SnapshotView.tsx","app/snapshot.css","lib/edition.ts","lib/pending.ts","lib/sync.ts","lib/live.ts","lib/channel.json","lib/publication.json","app/Editor.tsx","lib/plan.ts","app/globals.css","app/panels.css","app/responsive.css"]);
for(const [name,content] of Object.entries(files)) fs.writeFileSync(path.join(__dirname,name),content);
