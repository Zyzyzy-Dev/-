// 列表静态计数的可见性、并发、复用与草稿回包隔离。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createEntryTokens} from '../src/features/preset/ui/entry-tokens.js';

const cell=(detail=false)=>({isConnected:true,classList:{contains:()=>detail},setAttribute(){}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const observed=new Set(), requests=[];
  let fire;
  class Observer {
    constructor(cb){fire=(target,isIntersecting=true)=>cb([{target,isIntersecting}]);}
    observe(target){observed.add(target);}
    unobserve(target){observed.delete(target);}
    disconnect(){observed.clear();}
  }
  const api=createEntryTokens(message=>new Promise((resolve,reject)=>requests.push({message,resolve,reject})),Observer);
  return {...api,fire,observed,requests};
}
test('only visible static entries count, deduplicated by role and exact content across panes',async()=>{
  const t=fixture(),a=cell(),b=cell(true),p={identifier:'a',name:'hidden',content:'{{user}}'};
  t.bind(a,p);t.bind(b,p);
  assert.equal(t.requests.length,0);
  t.fire(a);t.fire(b);
  assert.equal(t.requests.length,1);
  assert.deepEqual(t.requests[0].message,{role:'system',content:p.content});
  t.requests[0].resolve(14);await tick();
  assert.equal(a.textContent,'14 T');assert.equal(b.textContent,'约 14 tokens');
  t.bind(b,p);t.fire(b);assert.equal(t.requests.length,1);
  t.bind(b,p,{role:'user'});t.fire(b);assert.equal(t.requests.length,2);
  t.requests[1].resolve(15);await tick();assert.equal(b.textContent,'草稿 约 15 tokens');
  for(const prompt of [{marker:true,content:'x'},{content:''},{}]){
    t.bind(b,prompt);assert.equal(b.textContent,'—');assert.equal(t.observed.size,0);
  }
  t.dispose();
});
test('a slow response cannot overwrite a newer draft, a replacement row or a disposed session',async()=>{
  const t=fixture(),a=cell(),p={content:'initial'};
  t.bind(a,p);t.fire(a);t.bind(a,p,{content:'new'});t.fire(a);
  assert.equal(t.requests[1].message.content,'new');
  t.requests[1].resolve(33);await tick();t.requests[0].resolve(1);await tick();
  assert.equal(a.textContent,'*33 T');
  t.bind(a,{content:'other'});t.fire(a);t.dispose();
  t.requests[2].resolve(2);await tick();assert.equal(a.textContent,'…');
  assert.equal(t.observed.size,0);
});
test('scrolling or removing queued rows drops work and failed counts never appear as zero',async()=>{
  const t=fixture(),cells=Array.from({length:7},()=>cell());
  cells.forEach((c,i)=>{t.bind(c,{content:String(i)});t.fire(c);});
  assert.equal(t.requests.length,3);
  t.fire(cells[3],false);cells[4].isConnected=false;
  t.requests[0].reject(Error('unavailable'));t.requests[1].resolve(null);t.requests[2].resolve(-1);
  await tick();
  assert.deepEqual(t.requests.map(r=>r.message.content),['0','1','2','5','6']);
  for(const c of cells.slice(0,3))assert.equal(c.textContent,'—');
  t.dispose();
});
test('typing coalesces draft changes before observation',async()=>{
  const t=fixture(),a=cell();
  for(const content of ['a','ab','abc'])t.bind(a,{}, {content},true);
  assert.equal(t.observed.size,0);
  await new Promise(resolve=>setTimeout(resolve,365));
  assert.equal(t.observed.size,1);t.fire(a);
  assert.deepEqual(t.requests.map(r=>r.message.content),['abc']);t.dispose();
});
