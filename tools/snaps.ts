// Lists every step where a hand or foot jumps further than N units: node tools/snaps.ts 6 [--ahead]
const R = new URL('../src/', import.meta.url).pathname;
const { EVERYONE: ROSTER } = await import(R+'characters/index.ts');
const { Input } = await import(R+'game/input.ts');
const { keys } = await import(R+'game/keys.ts');
const { Match } = await import(R+'sim/match.ts');
const { TRAINING_STAGE } = await import(R+'sim/stage.ts');
const { NEUTRAL_INPUT } = await import(R+'sim/types.ts');
const { computeJoints } = await import(R+'sim/rig.ts');
keys.layout='stick';
const LIM=+(process.argv[2]??6), AHEAD=process.argv.includes('--ahead');
const J=['handN','handF','footN','footF','head'];
const out:any[]=[];
function table(id:string, warm=true, foeAct?:any){
  const on:any={};
  const input=new Input({addEventListener:(t:string,f:any)=>(on[t]??=[]).push(f)} as any);
  const p=(c:string,i:number)=>({char:ROSTER.find((x:any)=>x.id===c),palette:i,team:i,cpu:0,name:c});
  const m=new Match({stage:TRAINING_STAGE,players:[p(id,0),p('blaze',1)],stocks:9,time:0,teams:false,seed:1} as any);
  const [f,foe]=m.fighters as any[];
  let was:any=null, name='';
  const snap=()=>{const j:any=computeJoints(f.char.rig,AHEAD?f.ahead():f.display);const o:any={};for(const k of J)o[k]=[j[k].x*f.facing,j[k].y];
    return {o,st:f.state,mv:f.move?f.moveId:'',mf:f.mf,sf:f.sf,fc:f.facing,sx:f.display.sx,key:f.animKey,rot:f.display.rot,mvd:f.move}};
  let n=0;
  const step=(k=1,cb?:any)=>{for(let i=0;i<k;i++){input.poll();m.step([input.frame('kb'),foeAct??NEUTRAL_INPUT]);input.endFrame();n++;
    const now=snap();
    if(was&&name){let b=0,bj='';for(const q of J){const d=Math.hypot(now.o[q][0]-was.o[q][0],now.o[q][1]-was.o[q][1]);if(d>b){b=d;bj=q}}
      if(b>LIM){
        const mv=was.mvd??now.mvd; let win=false;
        if(now.mvd&&(now.mvd.hit.length||now.mvd.shoot)){const a=[...now.mvd.hit.map((h:any)=>h.f[0]),...(now.mvd.shoot??[]).map((s:any)=>s[0])],z=[...now.mvd.hit.map((h:any)=>h.f[1]),...(now.mvd.shoot??[]).map((s:any)=>s[0])];
          win=now.mf>=Math.min(...a)-3&&now.mf<=Math.max(...z)+2;}
        out.push({id,name,n,b:+b.toFixed(1),bj,from:`${was.key}${was.mv?'@'+was.mf:'/'+was.sf}`,to:`${now.key}${now.mv?'@'+now.mf:'/'+now.sf}`,win,flip:was.fc!==now.fc,sx:Math.sign(was.sx)!==Math.sign(now.sx),rot:Math.round(now.rot-was.rot)});
      }}
    was=now; cb?.();}};
  const fire=(t:string,k:string[])=>k.forEach(c=>on[t].forEach((fn:any)=>fn({code:c,repeat:false,preventDefault(){}})));
  if(warm){step(200);f.x=-30;f.facing=1;foe.x=90;was=null;}
  return {m,f,foe,step,down:(...k:string[])=>fire('keydown',k),up:(...k:string[])=>fire('keyup',k),
    forget:()=>{was=null},rec:(s:string)=>{name=s;n=0;was=was??snap();}};
}
const SKIP=new Set(['pummel','fthrow','bthrow','uthrow','dthrow','ledgeAttack','getupAttack']);
const errs:string[]=[];const ends:any={};
for(const c of ROSTER as any[]){const id=c.id;
  for(const [k,mv] of Object.entries(c.moves) as any){ if(SKIP.has(k))continue;
    const modes=mv.air||/Air|^dairLand/.test(k)?['high','low']:/special|counter|grenade/.test(k)?['stand','high']:['stand'];
    for(const mode of modes){
      try{const t=table(id);
        if(mode!=='stand'){t.f.y=mode==='high'?70:8;t.f.grounded=false;t.f.go('air');t.f.vy=mode==='high'?1:1.5;t.f.jumpFrame=5;t.step(4);}
        t.rec(`${k} (${mode})`);
        t.f.startMove(k,t.m);
        t.step(20);let g=0;while(g++<260&&(t.f.move))t.step();
        ends[`${id} ${k} ${mode}`]=t.f.state;
        t.step(40);
      }catch(e:any){errs.push(`${id} ${k} ${mode}: ${e.message}`)}
    }}
  const run=(name:string,fn:(t:any)=>void,warm=true)=>{try{const t=table(id,warm);t.rec(name);fn(t);}catch(e:any){errs.push(`${id} ${name}: ${e.message}`)}};
  run('full hop + land',t=>{t.down('Space');t.step(12);t.up('Space');t.step(90);ends[id+' hop']=t.f.state});
  run('double jump + land',t=>{t.down('Space');t.step(12);t.up('Space');t.step(8);t.down('Space');t.step(3);t.up('Space');t.step(110)});
  for(const h of [3,10,40])run(`dash ${h} to stop`,t=>{t.down('KeyD');t.step(h);t.up('KeyD');t.step(50)});
  run('run turn',t=>{t.down('KeyD');t.step(25);t.up('KeyD');t.down('KeyA');t.step(40);t.up('KeyA');t.step(40)});
  run('stand turn',t=>{t.down('KeyA');t.step(2);t.up('KeyA');t.step(40)});
  for(const pc of [20,100])for(const mvn of ['ftilt','fsmash','utilt','nair'])run(`hit ${pc}% by ${mvn}`,t=>{t.f.percent=pc;t.foe.x=t.f.x+6;t.foe.facing=-1;t.foe.startMove(mvn,t.m);t.step(220);ends[`${id} hit${pc}${mvn}`]=t.f.state+' '+Math.round(t.f.percent)});
  run('knockdown + getup',t=>{t.f.percent=45;t.foe.x=t.f.x+6;t.foe.facing=-1;t.foe.startMove('fsmash',t.m);let g=0;while(g++<300&&t.f.state!=='downWait')t.step();ends[id+' down']=t.f.state;t.step(20);t.down('KeyW');t.step(4);t.up('KeyW');t.step(60)});
  const hang=(t:any)=>{t.f.x=-114;t.f.y=-8;t.f.facing=1;t.f.grounded=false;t.f.go('air');t.f.vy=0;let g=0;while(g++<60&&t.f.state!=='ledgeHang')t.step();ends[id+' ledge']=t.f.state;t.forget();t.step(30)};
  run('ledge grab + climb',t=>{hang(t);t.down('KeyD');t.step(4);t.up('KeyD');t.step(70);ends[id+' climbed']=t.f.state});
  run('ledge jump',t=>{hang(t);t.down('Space');t.step(4);t.up('Space');t.step(100)});
  run('return platform to air',t=>{t.f.y=-900;t.f.grounded=false;t.step(300,()=>{if(t.f.state==='respawn'&&!t.x)t.x=1});ends[id+' resp']=t.f.state});
  run('return platform, walk off',t=>{t.f.y=-900;t.f.grounded=false;let g=0;while(g++<200&&t.f.state!=='respawn')t.step();t.step(80);t.down('KeyD');t.step(30);t.up('KeyD');t.step(100);});
  run('entrance',t=>{t.step(260);ends[id+' ent']=t.f.state},false);
  run('taunt',t=>{t.f.go('taunt');t.step(100)});
}
export {out,errs,ends};
if(errs.length)console.log('ERR',errs.join('\n'));
console.log('unfinished/odd ends:',Object.entries(ends).filter(([k,v]:any)=>!/^(idle|air)/.test(v)).map(e=>e.join('=')).join('; '));
const show=out.filter(o=>!o.win).sort((a,b)=>b.b-a.b);
console.log(show.length,'outside window;',out.length-show.length,'inside');
for(const o of show.filter(o=>!/respawn\/2$/.test(o.to)))console.log(`${o.b} ${o.bj} ${o.id} | ${o.name} | step ${o.n} | ${o.from} -> ${o.to}${o.flip?' FLIP':''}${o.sx?' SXFLIP':''}${o.rot?' rot'+o.rot:''}`);
