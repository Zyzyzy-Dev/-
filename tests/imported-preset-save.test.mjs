// 酒馆预设新建与复查的虚构后端。任何失败都不能转为覆盖或自动重发。
import test from 'node:test';
import assert from 'node:assert/strict';
import {saveImportedPreset,presetCreateIO} from '../src/host/preset-create.js';

const file=()=>({prompts:[{identifier:'a',content:'原始正文',injection_trigger:['normal']}],
  extensions:{tavern_helper:{fixture:'跟随原文件'},other:{preserve:true}},temperature:0.66});
function fixture(){
  const entries=new Map(),writes=[],syncs=[],memory=[];
  const io={
    read:async()=>[...entries],
    currentNames:()=>memory,
    write:async(name,preset)=>{writes.push(name);entries.set(name,structuredClone(preset));},
    sync:(name,preset)=>syncs.push({name,preset}),
  };
  return {io,entries,writes,syncs,memory};
}

test('首次保存保留导入文件自身的扩展与未知字段，允许沿用原文件名',async()=>{
  const {io,entries,writes,syncs}=fixture(),input={name:'我的预设',preset:file()};
  const result=await saveImportedPreset(io,input);
  assert.deepEqual(writes,[input.name]);assert.deepEqual(entries.get(input.name),input.preset);
  assert.deepEqual(result,input);assert.deepEqual(syncs,[input]);
  assert.notEqual(syncs[0].preset,input.preset);
});

test('同名、文件名别名、无效名称及错误数据均不写入',async()=>{
  const {io,entries,writes,syncs,memory}=fixture();
  entries.set('Already',file());memory.push('列表中已有');
  for(const name of ['already','ALREADY.json','列表中已有','   ','../另一份','con','结尾.','长'.repeat(70)]){
    await assert.rejects(saveImportedPreset(io,{name,preset:file()}),{name:'PresetNameError'});
  }
  await assert.rejects(saveImportedPreset(io,{name:'空',preset:{}}),{name:'PresetNotWritten'});
  assert.deepEqual(writes,[]);assert.deepEqual(syncs,[]);
});

test('目录读取失败或不完整时阻止创建，响应中无关的预设无须解析',async()=>{
  const calls=[],values={openai_setting_names:['无关','新建'],openai_settings:['bad',JSON.stringify(file())]};
  const io=presetCreateIO({getPresetList:()=>({preset_names:[]})},async url=>{calls.push(url);return values;});
  assert.deepEqual(await io.read('新建'),[['无关',null],['新建',file()]]);
  values.bootstrap={partial:true};
  await assert.rejects(saveImportedPreset(io,{name:'其他',preset:file()}),{name:'PresetNotWritten'});
  assert.deepEqual(calls,['/api/settings/get','/api/settings/get']);
});

test('写入回执丢失时核对磁盘，不再写一次。复查时不修改同名异内容预设',async()=>{
  const {io,entries,writes,syncs}=fixture(),input={name:'保留稿',preset:file()};
  const write=io.write;
  io.write=async(...args)=>{await write(...args);throw Error('回执丢失');};
  assert.deepEqual(await saveImportedPreset(io,input),input);
  entries.get(input.name).prompts[0].injection_trigger=[];
  await assert.rejects(saveImportedPreset(io,input,true),{name:'PresetMismatch'});
  assert.equal(syncs.length,1);assert.equal(writes.length,1);
});

test('保存后读回暂不可用，只读复查成功时注册一次',async()=>{
  const {io,writes,syncs}=fixture(),input={name:'复查稿',preset:file()};
  const read=io.read;
  io.read=async()=>{if(writes.length)throw Error('读回失败');return read();};
  await assert.rejects(saveImportedPreset(io,input),/待核验/);
  assert.deepEqual(syncs,[]);io.read=read;
  assert.deepEqual(await saveImportedPreset(io,input,true),input);
  assert.equal(writes.length,1);assert.deepEqual(syncs,[input]);
});
