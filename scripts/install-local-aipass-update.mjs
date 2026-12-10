import{readFileSync,writeFileSync,copyFileSync,mkdirSync}from'node:fs';import{join,dirname,resolve}from'node:path';import{homedir}from'node:os';import{createHash}from'node:crypto';import{createRequire}from'node:module';import{chromium}from'playwright-core';
const req=createRequire(import.meta.url);const{validateRuntimeBundle}=req('../launcher/electron/runtime-install.cjs');
const home=join(homedir(),'.fame-codex');const c=JSON.parse(readFileSync(join(home,'config.json'),'utf8'));const identity={version:c.releaseVersion,platform:process.platform,arch:process.arch};const installed=dirname(dirname(c.runtimeCommand[1]));const resources=join(process.env.LOCALAPPDATA,'Programs','Fame Codex','resources');const roots=[installed,join(resources,'runtime')];const backup=resolve('output/aipass-local-install-'+Date.now());mkdirSync(backup,{recursive:true});const files=[];const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const h=await(await fetch(`http://${c.host}:${c.port}/healthz`)).json();const ah=await(await fetch('http://127.0.0.1:17843/health')).json();if(h.active_http_turns||h.active_browser_turns||ah.activeJobs)throw Error('Live runtime is busy');
const d=JSON.parse(readFileSync(join(home,'runtime/launcher-browser.json'),'utf8'));const b=await chromium.connectOverCDP(d.endpoint,{noDefaults:true});const page=b.contexts().flatMap(x=>x.pages()).find(p=>p.url().startsWith('file:'));if(!page)throw Error('Launcher unavailable');
function replace(source,target){const i=files.length;const original=join(backup,String(i));copyFileSync(target,original);files.push({target,backup:original,originalHash:hash(target)});copyFileSync(source,target);files.at(-1).installedHash=hash(target);}
try{
 for(const root of roots)validateRuntimeBundle(root,identity);
 await page.evaluate(()=>window.codexWebLauncher.setAiPassEnabled(false));
 for(const root of roots){
  const mpath=join(root,'manifest.json');const original=join(backup,String(files.length));copyFileSync(mpath,original);files.push({target:mpath,backup:original,originalHash:hash(mpath)});
  for(const name of ['cli.js','browser-helper.cjs'])replace(resolve('dist/runtime/app',name),join(root,'app',name));
  const m=JSON.parse(readFileSync(mpath,'utf8'));for(const f of m.files){if(['app/cli.js','app/browser-helper.cjs'].includes(f.path)){const bytes=readFileSync(join(root,f.path));f.size=bytes.length;f.sha256=createHash('sha256').update(bytes).digest('hex');}}
  const digest=createHash('sha256');for(const f of m.files){digest.update(f.path);digest.update('\0');digest.update(String(f.size));digest.update('\0');digest.update(f.sha256);digest.update('\0');}m.bundleId=digest.digest('hex');writeFileSync(mpath,JSON.stringify(m,null,2)+'\n');files.find(f=>f.target===mpath).installedHash=hash(mpath);validateRuntimeBundle(root,identity);
 }
 for(const name of ['bridge/server.mjs','extension/page.js'])replace(resolve('launcher/assets/aipass',name),join(resources,'aipass',name));
 await page.evaluate(()=>window.codexWebLauncher.setAiPassEnabled(true));
 for(let attempt=0;attempt<40;attempt++){
  const status=await(await fetch('http://127.0.0.1:17843/health')).json();
  if(status.extensions>0)break;
  await Bun.sleep(250);
 }
 const aiPass=await page.evaluate(()=>window.codexWebLauncher.refreshAiPassModels());
 if(!aiPass.extensionConnected||!aiPass.models?.length)throw Error('AI Pass extension and catalog did not reconnect');
 for(const name of ['drain','shutdown']){const r=await fetch(`http://${c.host}:${c.port}/admin/${name}`,{method:'POST',headers:{authorization:`Bearer ${c.controlToken}`}});if(!r.ok)throw Error('Runtime control rejected '+name);}
 writeFileSync(join(backup,'install.json'),JSON.stringify({at:new Date().toISOString(),files,roots,identity},null,2));console.log(JSON.stringify({backup,updatedFiles:files.length,runtimeManifestsValidated:true,extensionReload:'page.js reinjected from repo before each job'}));
}finally{await b.close();}
