import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as stateModule from "../web/js/detailer_x_state.mjs";

test("all four DetailerX rerun paths identify the workflow that owns preview events",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const body=source.slice(source.indexOf("function rerunExtraData("),source.indexOf("async function connectedRerun("));
  const extra=new Function(body+";return rerunExtraData;")();
  const workflow={id:"fixture-detailer-preview",nodes:[]};
  assert.deepEqual(extra(workflow),{extra_pnginfo:{workflow},workflow_metadata:{workflow_id:workflow.id}});
  assert.deepEqual(extra({}),{extra_pnginfo:{workflow:{}}});
  for(const route of ["connected_rerun","connected_selective_rerun","rerun","selective_rerun"]){
    const request=source.split("\n").find(line=>line.includes("/detailer_x/"+route+'"'));
    assert.ok(request?.includes("extra_data:rerunExtraData(graph.workflow)")&&request.includes("await submitRerun("),route);
  }
});

test("rerun ownership follows the submitting tab across switches and skips rejected jobs",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const body=source.slice(source.indexOf("async function submitRerun("),source.indexOf("async function connectedRerun("));
  const owners=[],first={path:"first"},second={path:"second"};
  const execution={registerJobOwner:(...args)=>owners.push(args)};
  const manager={workflow:{activeWorkflow:first},_p:{_s:new Map([["execution",execution]])}};
  let calls=0;
  const api={async fetchApi(){
    calls++;
    manager.workflow.activeWorkflow=second;
    return {ok:calls!==2,json:async()=>({prompt_id:"fixture-"+calls})};
  }};
  const submit=new Function("app","api",body+";return submitRerun;")({extensionManager:manager},api);
  await submit();
  await submit();
  delete manager._p;
  assert.equal((await submit()).data.prompt_id,"fixture-3");
  assert.deepEqual(owners,[["fixture-1",first]]);
  assert.equal(calls,3);
});
import {restore,serialize,rows,minimumSize,bodyHeight,MIN_WIDTH,reconcileOutputSlots} from "../web/js/detailer_x_state.mjs";
const defaults={version:1,cache_epoch:0,ui:{realism_collapsed:false},face:{denoise:.15,enabled:true},sam:{model:"internal:sams/model.pth",device:"Prefer GPU"}};

test("older Upscaler passes inherit full strength and save edits independently", () => {
  const kind = "upscaler";
  const pass = "pass:old-upscaler";
  const settings = {enabled:false, model:"internal:upscale_models/one.pth"};
  const state = restore({
    version:8, upscaler:{...settings},
    order:[...stateModule.ORDER, pass],
    passes:{[pass]:{type:kind, origin:kind, label:"Upscaler 2", settings}},
  }, {...defaults, upscaler:{...settings, upscale_strength:100}});
  assert.equal(state.upscaler.upscale_strength, 100);
  assert.equal(state.passes[pass].settings.upscale_strength, 100);
  state.passes[pass].settings.upscale_strength = 45;
  const reopened = restore(serialize(state), {...defaults, upscaler:{...settings, upscale_strength:100}});
  assert.equal(reopened.upscaler.upscale_strength, 100);
  assert.equal(reopened.passes[pass].settings.upscale_strength, 45);
});

test("restoration passes migrate disabled and keep independent settings", () => {
  const finishers = ["deband_esrgan", "fs_lf_smoother", "fs_edge_blend"];
  const engineDefaults = {
    ...defaults,
    deband_esrgan:{enabled:false,model:"internal:upscale_models/1x-Debandurh-FS-Ultra-lite.pth",restoration_strength:20},
    fs_lf_smoother:{enabled:false,restoration_strength:55},
    fs_edge_blend:{enabled:false,restoration_strength:50},
  };
  const order = stateModule.ORDER.filter(kind => !finishers.includes(kind));
  const state = restore({version:8, order}, engineDefaults);
  assert.deepEqual(state.order.slice(state.order.indexOf("sharpen")-finishers.length, state.order.indexOf("sharpen")), finishers);
  assert.deepEqual(state.order.filter(kind => !finishers.includes(kind)), order);
  for (const kind of finishers) {
    assert.equal(state[kind].enabled, false);
    assert.equal(state.visible[kind], false);
  }
  const copy = stateModule.duplicatePass(state, "deband_esrgan");
  state.passes[copy].settings.model = "comfy:upscale_models/other.pth";
  const reopened = restore(serialize(state), engineDefaults);
  assert.equal(reopened.deband_esrgan.model, engineDefaults.deband_esrgan.model);
  assert.equal(reopened.passes[copy].settings.model, "comfy:upscale_models/other.pth");
});

test("legacy feather migrates and region settings survive save, reopen, and duplication", () => {
  const mask = {detector_size:640, confidence:0.25, iou:0.7, grow:0, feather:0};
  const region_masks = Object.fromEntries(["Skin","Subject","Background"].map(region => [region, {...mask}]));
  const engineDefaults = {...defaults, rgb:{enabled:true, apply_to:"Whole image", region_masks}};
  const id = "pass:legacy";
  const legacy = {
    version:8, rgb:{apply_to:"Skin", mask_feather:8},
    order:[...stateModule.ORDER,id],
    passes:{[id]:{type:"rgb",origin:"rgb",label:"RGB 2",settings:{apply_to:"Background",mask_feather:4}}},
  };
  const state = restore(legacy, engineDefaults);
  assert.deepEqual(Object.values(state.rgb.region_masks), Array(3).fill({...mask, feather:8}));
  assert.deepEqual(Object.values(state.passes[id].settings.region_masks), Array(3).fill({...mask, feather:4}));
  const copy = stateModule.duplicatePass(state,"rgb");
  state.passes[copy].settings.region_masks.Background.grow = -9;
  state.passes[copy].settings.region_masks.Background.detector_size = 416;
  const reopened = restore(serialize(state), engineDefaults);
  assert.deepEqual(reopened.passes[copy].settings.region_masks.Background, {...mask, feather:8, grow:-9, detector_size:416});
  assert.deepEqual(reopened.passes[copy].settings.region_masks.Subject, {...mask, feather:8});
  assert.deepEqual(reopened.rgb.region_masks.Background, {...mask, feather:8});
  assert.deepEqual(engineDefaults.rgb.region_masks.Background, mask);
});
async function entryHarness(fetchApi){
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),key:i=>[...store.keys()][i],get length(){return store.size;}};
  const app={graph:{id:"graph-A"}},api={clientId:"new-client",fetchApi};
  const body="function updateStatus(){};"+source.slice(source.indexOf("function entryOwner("),source.indexOf("async function entryRequest("));
  const helpers=new Function("app","api","sessionStorage","crypto","updateEntry","TYPE",body+";return {entryOwner,entryOwners,acceptEntry,acceptProgress,pollEntry};")(app,api,storage,{randomUUID:()=>"fresh-owner"},node=>{node.updated=true;},"WorkflowX_DetailerX");
  return {...helpers,store,app,api,node:{id:624,graph:app.graph,_dx:{}}};
}
test("entry status recovers tab-local owner after client reconnect",async()=>{
  const h=await entryHarness(async url=>({ok:true,json:async()=>url.includes("old-owner")?{owner:"old-owner",state:"paused",token:"run",revision:3}:{state:"ready"}}));
  h.store.set("workflowx.dx.entry:old-client::graph-A:624","old-owner");
  h.store.set("workflowx.dx.entry:old-client::graph-B:624","wrong-graph");
  await h.pollEntry(h.node);
  assert.equal(h.node._dx.entry.state,"paused");assert.equal(h.node._dx.owner,"old-owner");
  assert.equal(h.node._dx.entryRevision,3);assert.ok(!h.entryOwners(h.node).includes("wrong-graph"));
  h.acceptEntry(h.node,{owner:"wrong-graph",state:"completed"});assert.equal(h.node._dx.entry.state,"paused");
});
test("late Resume acknowledgement cannot restore countdown after processing",async()=>{
  const h=await entryHarness(async()=>{}),paused={owner:'fresh-owner',token:'run-1',state:'paused',remaining:120};
  h.acceptEntry(h.node,paused);
  h.acceptEntry(h.node,{...paused,state:'processing',remaining:null});
  h.acceptEntry(h.node,paused);
  assert.equal(h.node._dx.entry.state,'processing');assert.equal(h.node._dx.entryDeadline,null);
  h.acceptEntry(h.node,{...paused,token:'run-2'});
  assert.equal(h.node._dx.entry.state,'paused');
  h.acceptProgress(h.node,{stage:'face',state:'processing',message:'Face sampling'});
  h.acceptEntry(h.node,{...paused,token:'run-2'});
  assert.equal(h.node._dx.entry.state,'processing');assert.equal(h.node._dx.entryDeadline,null);
  assert.equal(h.node._dx.message,'Face sampling');
  h.acceptProgress(h.node,{stage:'complete',state:'complete',message:'Finished'});
  assert.equal(h.node._dx.entry.state,'completed');
});
test("countdown interval only renders; recovery is event driven",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const timer=source.slice(source.indexOf('window.setInterval('),source.indexOf('function recoverEntries('));
  assert.match(timer,/updateEntry\(node\)/);
  assert.doesNotMatch(timer,/pollEntry|fetchApi|entryRequest/);
  assert.match(source,/addEventListener\("reconnected",recoverEntries\)/);
  const h=await entryHarness(async()=>{});
  h.acceptEntry(h.node,{owner:'fresh-owner',state:'paused',remaining:10});
  assert.ok(h.node._dx.entryDeadline>Date.now()+9000);
  h.acceptEntry(h.node,{owner:'fresh-owner',state:'processing',remaining:null});
  assert.equal(h.node._dx.entryDeadline,null);
});
test("entry polling shows failures and recovers instead of silently displaying Ready",async()=>{
  const h=await entryHarness(async()=>{throw new Error("offline");});
  await h.pollEntry(h.node);assert.match(h.node._dx.entryConnectionError,/offline/);assert.equal(h.node._dx.entryPolling,false);
  h.api.fetchApi=async()=>({ok:true,json:async()=>({owner:"fresh-owner",state:"paused",token:"run"})});
  await h.pollEntry(h.node);assert.equal(h.node._dx.entryConnectionError,null);assert.equal(h.node._dx.entry.state,"paused");
});
test("queue recovery requires matching client and workflow",async()=>{
  for(const same of [false,true]){
    const h=await entryHarness(async url=>({ok:true,json:async()=>url==="/queue"?{queue_running:[[0,"job",{"624":{class_type:"WorkflowX_DetailerX",inputs:{settings:JSON.stringify({_control:{owner:"queued-owner"},_run:"token"})}}},{client_id:same?"new-client":"other-client",extra_pnginfo:{workflow:{id:"graph-A"}}}]]}:url.includes("queued-owner")?{owner:"queued-owner",state:"paused",token:"token"}:{state:"ready"}}));
    await h.pollEntry(h.node);assert.equal(h.node._dx.entry.state,same?"paused":"ready");
  }
});
test("confirmed pause enables Resume and Cancel; processing and lost connection disable them",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const body=source.slice(source.indexOf("function updateEntry("),source.indexOf("function renderEntry("));
  const update=new Function("updateStatus","updateRefineButtons",body+";return updateEntry;")(()=>{},()=>{});
  const entryButtons=Object.fromEntries(["pause","skip","resume","cancel","rerun","stop"].map(k=>[k,{setAttribute(){}}]));
  const node={_dx:{entryPanel:{},entry:{state:"paused",remaining:45},state:{entry:{pause:true,skip:false}},entryButtons}};
  update(node);assert.equal(entryButtons.resume.disabled,false);assert.equal(entryButtons.cancel.disabled,false);
  assert.equal(entryButtons.stop.disabled,true);
  assert.match(node._dx.entryText,/Paused/);
  node._dx.entryConnectionError="offline";update(node);assert.equal(entryButtons.resume.disabled,true);
  node._dx.entryConnectionError=null;node._dx.entry.state="processing";update(node);assert.equal(entryButtons.resume.disabled,true);
  assert.equal(entryButtons.stop.disabled,true);
  Object.assign(node._dx.entry,{token:"session",prompt_id:"job"});
  update(node);assert.equal(entryButtons.stop.disabled,false);
  node._dx.entry.cancelling=true;
  update(node);assert.equal(entryButtons.stop.disabled,true);
});
test("legacy Qwen display name migrates while preserving existing values",()=>{
  const preset={id:"qwen21",label:"Qwen 2.1 — Current workflow",values:{face:{denoise:.15}}};
  const state=restore({preset},defaults);
  assert.equal(state.preset.label,"Qwen 2.1");
  assert.deepEqual(state.preset.values.face,preset.values.face);
  assert.deepEqual(state.preset.values.hair,preset.values.face);
  assert.deepEqual(state.preset.values.anything,preset.values.face);
});
test("tooltips prefer panel sides and never clamp onto the active control",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const body=source.slice(source.indexOf("function tooltipPosition("),source.indexOf("function help("));
  const place=new Function(body+";return tooltipPosition;")();
  const r={left:400,right:450,top:400,bottom:430},t={width:300,height:100};
  assert.equal(place(r,{left:200,right:500},t,1200,800).left,512);
  assert.equal(place(r,{left:400,right:1000},t,1100,800).left,88);
  const p=place(r,{left:0,right:800},t,800,480);
  assert.ok(p.top+t.height<r.top);
});
test("configuration roundtrip and copies are isolated",()=>{
  const a=restore("{}",defaults);a.face.denoise=.3;a.sam.device="CPU";
  const b=restore(serialize(a),defaults);assert.deepEqual(a,b);b.face.denoise=.8;assert.equal(a.face.denoise,.3);assert.equal(defaults.face.denoise,.15);
});
test("missing fields migrate and unsupported version rejects",()=>{
  assert.equal(restore('{"face":{"denoise":0.5}}',defaults).face.enabled,true);
  assert.throws(()=>restore('{"version":10}',defaults));
});
test("v8 backfills the global prompt enable control and local negative prompting",()=>{
  const full={...structuredClone(defaults),version:8,global_prompts:{enabled:true,positive:"",negative:""},anything:{enabled:false,negative_prompt:"",negative_prompt_mode:"incoming"},extra_detailers:{}};
  const legacy={version:5,extra_detailers:{"detailer:anus":{enabled:true,label:"Anus detailer",catalog_id:"anus"}},order:[...stateModule.ORDER,"detailer:anus"],visible:{"detailer:anus":true}};
  const state=restore(legacy,full);
  assert.equal(state.version,9);assert.deepEqual(state.global_prompts,{enabled:true,positive:"",negative:""});assert.equal(state.extra_detailers["detailer:anus"].negative_prompt,"");assert.equal(state.extra_detailers["detailer:anus"].negative_prompt_mode,"incoming");
  const saved=restore({...legacy,version:7,global_prompts:{positive:"shared",negative:"avoid"}},full);
  assert.deepEqual(saved.global_prompts,{enabled:true,positive:"shared",negative:"avoid"});
  const disabled=restore({...legacy,version:8,global_prompts:{enabled:false,positive:"shared",negative:"avoid"}},full);
  assert.deepEqual(disabled.global_prompts,{enabled:false,positive:"shared",negative:"avoid"});
});
test("catalog revisions migrate existing anus settings without model sampling fields",()=>{
  const full={...structuredClone(defaults),version:6,anything:{enabled:false,denoise:.5,steps:15,prompt:"",catalog_revision:0},extra_detailers:{}};
  const id="detailer:anus",legacy={version:6,extra_detailers:{[id]:{enabled:true,label:"Anus detailer",catalog_id:"anus",catalog_revision:0,denoise:.5,steps:8,prompt:"old prompt",detector:"old.pt"}},order:[...stateModule.ORDER,id],visible:{[id]:true}};
  const catalog=[{id:"anus",detailer_revision:1,prompt:"new prompt",mask_concept:"anus",detailer_defaults:{detector:"new.pt",denoise:.25,feather:18,sam_dilation:1}}];
  const migrated=restore(legacy,full,catalog).extra_detailers[id];
  assert.equal(migrated.detector,"new.pt");assert.equal(migrated.prompt,"new prompt");assert.equal(migrated.denoise,.25);assert.equal(migrated.feather,18);assert.equal(migrated.sam_dilation,1);assert.equal(migrated.steps,8);assert.equal(migrated.enabled,true);assert.equal(migrated.catalog_revision,1);
  migrated.prompt="user prompt";const retained=restore({version:6,extra_detailers:{[id]:migrated},order:[...stateModule.ORDER,id],visible:{[id]:true}},full,catalog).extra_detailers[id];
  assert.equal(retained.prompt,"user prompt");
});
test("visibility transitions preserve settings and hidden order positions",()=>{
  const full={...defaults,...Object.fromEntries(stateModule.ORDER.map(n=>[n,{enabled:true,marker:n}]))};
  const s=restore('{}',full),original=[...s.order];
  stateModule.applyVisibility(s,{...s.visible});assert.equal(s.face.enabled,true);
  stateModule.applyVisibility(s,{...s.visible,face:false});assert.equal(s.face.enabled,false);
  stateModule.moveVisible(s,'upscaler','breast');assert.equal(s.order[original.indexOf('face')],'face');
  stateModule.applyVisibility(s,{...s.visible,face:true,gamma:true});
  assert.equal(s.face.enabled,false);assert.equal(s.gamma.enabled,false);assert.equal(s.face.marker,'face');
  assert.deepEqual(restore(serialize(s),full),s);
  const legacy=restore({version:2,realism:{enabled:false},ui:{realism_collapsed:true}},full);
  assert.ok(stateModule.LEGACY_REALISM.every(n=>!legacy[n].enabled&&legacy.visible[n]));
  assert.deepEqual(legacy.order,original);
});
test("v4 dynamic detailers serialize, hide, and reorder like processors",()=>{
  const full={...structuredClone(defaults),version:4,extra_detailers:{},...Object.fromEntries(stateModule.ORDER.map(n=>[n,{enabled:false}]))};
  const s=restore({},full),id="detailer:eye";s.extra_detailers[id]={...structuredClone(s.anything),label:"Eye detailer",enabled:true};
  s.order.splice(s.order.indexOf("brightness"),0,id);s.visible[id]=true;
  assert.equal(stateModule.labelFor(s,id),"Eye detailer");assert.ok(stateModule.rows(s).includes(id));
  stateModule.moveVisible(s,id,"face");assert.ok(s.order.indexOf(id)<s.order.indexOf("face"));
  stateModule.applyVisibility(s,{...s.visible,[id]:false});assert.equal(s.extra_detailers[id].enabled,false);
  const loaded=restore(serialize(s),full);assert.equal(loaded.extra_detailers[id].label,"Eye detailer");assert.ok(!stateModule.rows(loaded).includes(id));
});
test("global seed override survives frontend roundtrip",()=>{
  const full={...structuredClone(defaults),version:4,global_seed:{enabled:false,mode:"fixed",seed:1},extra_detailers:{}};
  const s=restore({},full);s.global_seed={enabled:true,mode:"random",seed:42};
  assert.deepEqual(restore(serialize(s),full).global_seed,s.global_seed);
});
test("v3 preset migration backfills new detailers without treating seeds or toggles as model edits",()=>{
  const sampling=Object.fromEntries(stateModule.PRESET_FIELDS.map((key,index)=>[key,key==="guidance_mode"?"incoming":key==="sampler_name"?"euler":key==="scheduler"?"simple":index+1]));
  const full={...structuredClone(defaults),version:4,global_seed:{enabled:false,mode:"fixed",seed:1},extra_detailers:{},preset:{id:"qwen21",label:"Qwen 2.1",family:"qwen",revision:1,values:{}}};
  for(const name of stateModule.DETAILERS)full[name]={...structuredClone(sampling),enabled:name==="face"};
  full.preset.values=Object.fromEntries(stateModule.DETAILERS.map(name=>[name,structuredClone(sampling)]));
  const legacyPreset={id:"qwen21",label:"Qwen 2.1",family:"qwen",revision:1,values:Object.fromEntries(stateModule.OUTPUT_DETAILERS.map(name=>[name,structuredClone(sampling)]))};
  const state=restore({version:3,preset:legacyPreset},full);
  assert.deepEqual(state.preset.values.hair,state.preset.values.hand);
  assert.deepEqual(state.preset.values.anything,state.preset.values.hand);
  assert.equal(stateModule.modified(state),false);
  state.global_seed.enabled=true;state.hair.enabled=true;state.anything.enabled=true;
  assert.equal(stateModule.modified(state),false);
});
test("global prompts and SAM are tabbed while detailer gears expose masking",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const settings=source.slice(source.indexOf("function nodeSettings("),source.indexOf("function additionalDetailers("));
  const gear=source.slice(source.indexOf("function gear("),source.indexOf("function classSelector("));
  for(const label of ["Flow","Seed","Prompts","Detailers","SAM"])assert.match(settings,new RegExp(`\\[\\"[^\\]]*\\"${label}\\"`));
  assert.match(settings,/globalPrompts=structuredClone\(state\.global_prompts\)/);
  assert.match(settings,/state\.global_prompts=globalPrompts/);
  assert.match(settings,/field\("global_prompts","enabled",globalPrompts\)/);
  assert.match(settings,/field\("global_prompts","positive",globalPrompts\)/);
  assert.match(settings,/field\("global_prompts","negative",globalPrompts\)/);
  assert.match(source,/"Enable Global Prompts"/);
  assert.match(source,/`Global \$\{title\(key\)\} Prompt`/);
  assert.match(source,/section==="global_prompts"\?"textarea":"input"/);
  assert.match(settings,/state\.sam=shared/);
  assert.match(settings,/role\",\"tablist/);
  assert.match(settings,/ArrowRight/);
  assert.doesNotMatch(gear,/state\.sam=/);
  for(const token of ["Masking strategy","sam_strategy","sam_override","sam3_constraint","Use selected class concept"])assert.match(gear,new RegExp(token));
  assert.match(source,/bbox_controlled:"BBox controlled"/);
  assert.match(gear,/!\["concept_only","bbox_controlled"\]\.includes\(draft\.sam3_mode\)/);
  assert.match(gear,/draft\.sam3_mode!=="refine_detector"/);
});
test("detailer gears use four focused accessible tabs with per-detailer memory",async()=>{
  assert.deepEqual(stateModule.DETAILER_GEAR_TABS.map(tab=>tab.label),["Prompt","Sampling","Region / Inpaint","SAM"]);
  assert.deepEqual(stateModule.DETAILER_GEAR_TABS.find(tab=>tab.id==="prompt").keys,["prompt_mode","prompt","negative_prompt_mode","negative_prompt","guidance_mode","guidance"]);
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const gear=source.slice(source.indexOf("function gear("),source.indexOf("function classSelector("));
  for(const token of ["DETAILER_GEAR_TABS","detailerSettingsTabs","aria-selected","ArrowRight","ArrowLeft","Home","End","CFG is 1"])assert.match(gear,new RegExp(token));
  assert.match(source,/\["prompt","negative_prompt"\]\.includes\(key\)\|\|section==="global_prompts"\?"textarea"/);
});
test("catalog detailers apply concept defaults after profile sampling values",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const helper=source.slice(source.indexOf("function catalogDetailerSettings("),source.indexOf("function additionalDetailers("));
  assert.match(helper,/values\?\.anything\|\|state\.preset\?\.values\?\.hand/);
  assert.match(helper,/\.\.\.preferred/);
  const choose=new Function("metadata",helper+";return catalogDetailerSettings;")({defaults:{anything:{}}});
  const settings=choose({},{
    id:"anus",label:"Anus",detailer_defaults:{detector:"hidden",class_ids:[1],denoise:.25},
    models:[{id:"nude",class_id:6,class_label:"ANUS_EXPOSED",manual:true},{id:"nude",class_id:15,class_label:"ANUS_COVERED",manual:true}],
  });
  assert.equal(settings.detector,"nude");
  assert.deepEqual(settings.class_ids,[6,15]);
  assert.equal(settings.denoise,.25);
  assert.match(helper,/catalog_revision:concept\.detailer_revision/);
  assert.match(helper,/if\(!concept\)throw new Error/);
});
test("repeatable custom detailers and gear lifecycle controls are exposed",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  for(const token of ["Create Custom Detailer","detailer:custom:","crypto.randomUUID","Hide processor","Delete custom"])assert.match(source,new RegExp(token));
  assert.match(source,/structuredClone\(state\.anything\)/);
  assert.match(source,/cache_epoch=\(node\._dx\.state\.cache_epoch\|\|0\)\+1/);
});
test("SAM-only edits do not mark the model preset modified",()=>{
  const s=restore("{}",defaults);assert.equal(stateModule.modified(s),false);
  s.face.sam_strategy="override";s.face.sam_override.backend="sam3.1";s.face.mask_concept="hair";
  assert.equal(stateModule.modified(s),false);
});
test("expanded and collapsed layouts reserve slots and all rows",()=>{
  const a=restore("{}",defaults);assert.equal(rows(a).length,14);assert.equal(minimumSize(a)[0],MIN_WIDTH);
  assert.ok(minimumSize(a)[1]>bodyHeight(a)+6*20);
  a.ui.realism_collapsed=true;assert.equal(rows(a).length,14);assert.equal(bodyHeight(a),15*36+132);
});
test("entry toolbar has no inline image display or image fetch",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  assert.doesNotMatch(source,/dx-entry-preview|entryPreview|entry\/image|previewIndex/);
  assert.match(source,/x.entryPanel.append\(toolbar\)/);
  assert.doesNotMatch(source,/dx-entry-message|x.entryMessage/);
});
test("DetailerX Preview exposes named stage, batch, and comparison controls",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x_preview.js",import.meta.url),"utf8");
  assert.match(source,/WorkflowX_DetailerXPreview/);
  assert.match(source,/Compare: Original/);
  assert.match(source,/Compare: Previous processor/);
  assert.match(source,/Side by side/);
  assert.match(source,/Previous processor stage/);
  assert.match(source,/Next image in batch/);
  assert.match(source,/Enlarge/);
  assert.match(source,/Move the mouse over the image to compare/);
  assert.match(source,/pointermove/);
  assert.match(source,/Zoom out/);
  assert.match(source,/Show one image pixel per screen pixel/);
  assert.match(source,/ResizeObserver/);
  assert.match(source,/Number\.isFinite\(state\.modalZoom\)\?state\.modalZoom:1/);
  assert.match(source,/state\.modalZoom=zoom/);
  assert.doesNotMatch(source,/function move(?:Stage|Batch)[^{]*\{[^}]*zoom=1/);
});
test("DetailerX Masks exposes detector, SAM-refined, and blend overlays",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x_masks.js",import.meta.url),"utf8");
  for(const token of ["WorkflowX_DetailerXMasks","Detector proposal","SAM-refined mask","Final blend mask","Mask overlay opacity","workflowx_detailer_masks"])assert.match(source,new RegExp(token));
  assert.doesNotMatch(source,/Compare: Original|Compare: Previous/);
});
test("legacy cumulative sockets reconcile to the structured output contract",()=>{
  const old=["upscaler_image","face_detailer_image","breast_detailer_image","pussy_detailer_image","hand_detailer_image","foot_detailer_image","realism_detailer_image","dlss5_image","final_image"].map((name,index)=>({name,type:"IMAGE",links:[100+index]}));
  const migrated=reconcileOutputSlots(old);
  assert.deepEqual(migrated.outputs.map(item=>[item.name,item.type]),[["final_image","IMAGE"],["processor_images","DETAILERX_PROCESSOR_IMAGES"],["detailer_masks","DETAILERX_MASKS"]]);
  assert.deepEqual(migrated.outputs[0].links,[108]);
  assert.equal(migrated.outputs[1].links.length,0);
  assert.deepEqual(migrated.keptLinks,[{id:108,slot:0}]);
  assert.deepEqual(migrated.staleLinks,[100,101,102,103,104,105,106,107]);
});

test("rerenders fit height to current content instead of accumulating prior height",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const fit=source.slice(source.indexOf("function fit(node)"),source.indexOf("function report(node,error)"));
  assert.match(fit,/node\.setSize\(\[Math\.max\([\s\S]*?size\[0\]\),size\[1\]\]\)/);
  assert.doesNotMatch(fit,/node\.size\[1\].*\+delta|bodyHeight==null/);
});
test("Pause and Skip persist through serialization and legacy defaults are off",()=>{
  const state=restore('{}',defaults);
  assert.equal(state.entry.pause,false);assert.equal(state.entry.skip,false);
  state.entry.pause=true;state.entry.skip=true;
  const saved=restore(serialize(state),defaults);
  assert.equal(saved.entry.pause,true);assert.equal(saved.entry.skip,true);
});
test("Rerun communicates its one-execution Skip override",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  assert.match(source,/state==="queued"&&x\.state\.entry\.skip\?" · Skip overridden"/);
  assert.match(source,/Pause and Skip are bypassed for this run/);
  assert.match(source,/Skip: persistent bypass for ordinary queues and Resume/);
});

test("Rerun detects an image link and supports connected-input fallback",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const body=source.slice(source.indexOf("function inputConnected("),source.indexOf("async function connectedRerun("));
  const connected=new Function(body+";return inputConnected;")();
  assert.equal(connected({inputs:[{name:"image",link:7}]},"image"),true);
  assert.equal(connected({inputs:[{name:"image",link:null}]},"image"),false);
  assert.match(source,/Image input not detected/);
  assert.match(source,/connected_rerun/);
  assert.match(source,/connected_selective_rerun/);
  assert.match(source,/required upstream dependencies and downstream consumers/);
  const queueCode=source.slice(source.indexOf("function markQueued("),source.indexOf("async function selectiveRun("));
  const markQueued=new Function(queueCode+";return markQueued;")();
  const x={entry:{state:"completed",prompt_id:"old"}};
  const job={prompt_id:"new",token:"connected-session"};
  markQueued(x,job,"connected");
  assert.equal(x.entry.state,"queued");
  assert.equal(x.entry.token,job.token);
  x.entry.state="processing";
  markQueued(x,job,"connected");
  assert.equal(x.entry.state,"processing");
});
test("processor rows expose selective original, mask-reuse, and remask actions",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  assert.match(source,/selective_rerun/);
  assert.match(source,/Refine Original/);
  assert.match(source,/Refine Output — Reuse Mask/);
  assert.match(source,/Refine Output — Remask/);
  assert.match(source,/Latest DetailerX output is unavailable/);
  assert.match(source,/className="dx-refine-menu"|"dx-refine-menu"/);
  assert.match(source,/setAttribute\("role","menuitem"\)/);
  assert.match(source,/button\("▶",\(\)=>selectiveMenu\(node,name,refine\)/);
  assert.doesNotMatch(source,/dialog\(`Refine \$\{label\}`/);
  assert.match(source,/Keep the menu discoverable even before a retained run exists/);
  assert.match(source,/setAttribute\("aria-disabled",String\(!available\)\)/);
  assert.doesNotMatch(source,/available=!!x\.entry\?\.can_refine_original&&!busy/);
  assert.match(source,/if\(activeRefineAnchor===anchor\)\{dismissRefineMenu\(\);return;\}/);
  assert.match(source,/connectedOriginal=source==="original"&&!x\.entry\?\.can_refine_original/);
  assert.match(source,/can_refine_original\|\|inputConnected\(node,"image"\)/);
});

test("preset application replaces only model fields, isolates copies and tracks local edits",()=>{
  const state={...structuredClone(defaults),preset:{id:"old"}};
  for(const n of stateModule.DETAILERS)state[n]={enabled:false,detector:"keep",seed:123,prompt:"keep",negative_prompt:"keep negative",negative_prompt_mode:"replace",denoise:.15,steps:15,cfg:2};
  const before=structuredClone(state);
  const profile={id:"new",label:"Test",family:"sdxl",revision:2,values:stateModule.presetValues(state)};
  for(const n of stateModule.DETAILERS)profile.values[n].cfg=5;
  for(const n of stateModule.DETAILERS)profile.values[n].denoise=.99;
  stateModule.applyPreset(state,profile);
  assert.equal(stateModule.modified(state),false);
  for(const n of stateModule.DETAILERS){assert.equal(state[n].cfg,5);assert.equal(state[n].denoise,.15);assert.equal(state[n].enabled,false);assert.equal(state[n].detector,"keep");assert.equal(state[n].seed,123);assert.equal(state[n].prompt,"keep");assert.equal(state[n].negative_prompt,"keep negative");assert.equal(state[n].negative_prompt_mode,"replace");}
  state.face.cfg=6;assert.equal(stateModule.modified(state),true);assert.equal(profile.values.face.cfg,5);
  const loaded=restore(serialize(state),state);assert.equal(loaded.face.cfg,6);assert.equal(loaded.preset.values.face.cfg,5);assert.equal(stateModule.modified(loaded),true);
  const custom=stateModule.customPreset(state);stateModule.applyPreset(state,custom);assert.equal(stateModule.modified(state),false);
  assert.deepEqual(state.sam,before.sam);
});

test("all preset controls have meaningful help",()=>{
  for(const key of stateModule.PRESET_FIELDS)assert.ok(stateModule.helpText("face",key).length>35,key);
  assert.match(stateModule.helpText("face","cfg"),/negative prompting has no effect/);
  assert.match(stateModule.helpText("face","guidance"),/not the CFG/);
});
test("DLSS controls distinguish NR preset, carrier model preset, and post-composite",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  for(const token of ['preset:{0:"Default",1:"Preset #1",2:"Preset #2",3:"Preset #3"}','model_preset:{Default:"Default — runtime choice"','Post-composite','not additional DLSS model parameters'])assert.match(source,new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
  assert.match(stateModule.helpText("dlss5","intensity"),/nr_intensity/);
  assert.match(stateModule.helpText("dlss5","model_preset"),/DLSS reconstruction model/);
  assert.match(stateModule.helpText("dlss5","enable_dlaa_reconstruction"),/same-resolution DLAA/);
  assert.match(stateModule.helpText("dlss5","detail"),/after DLSS finishes/);
  assert.match(stateModule.helpText("dlss5","color"),/Post-composite chroma/);
});
test("SAM1 detection hints expose descriptive labels and contextual help",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const help=await readFile(new URL("../web/js/detailer_x_help.mjs",import.meta.url),"utf8");
  for(const token of ["general default","wide target","tall target","use SEGM shape","small target","box only"])assert.match(source,new RegExp(token));
  for(const token of ["Center-1:","Horizontal-2:","Vertical-2:","Rect-4:","Diamond-4:","Mask-area:","Mask-points:","Mask-point-bbox:","None:"])assert.match(help,new RegExp(token));
  assert.match(source,/helpText\(section,key,object\[key\]\)/);
});
test("detailer proposal selector exposes native segmentation and forced bbox modes",async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const help=await readFile(new URL("../web/js/detailer_x_help.mjs",import.meta.url),"utf8");
  assert.match(source,/detector_proposal:\{native:"Native — use SEGM shape",bbox:"Bounding box — force rectangle"\}/);
  assert.match(help,/Bounding box replaces it with a solid rectangle before dilation/);
});

test("real extension hooks preserve inline values in API, save/load, and clone",async()=>{
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.style={};this.classList={add(){}};this.attributes={};}
    append(...elements){this.children.push(...elements);}
    replaceChildren(...elements){this.children=elements;}
    addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
    setAttribute(key,value){this.attributes[key]=value;}
    checkValidity(){return true;}
    remove(){}
  }
  const full={...structuredClone(defaults),upscaler:{enabled:true,model:"internal:upscale_models/model.pth"},realism:{enabled:true},dlss5:{enabled:true,upscaling_mode:"native"}};
  for(const name of stateModule.DETAILERS)full[name]={enabled:true,denoise:.15};
  for(const name of stateModule.REALISM)full[name]={enabled:true};
  let extension,progressHandler;
  const app={registerExtension(value){extension=value;},graph:{change(){}}};
  const api={addEventListener(name,fn){progressHandler=fn;},async fetchApi(){return {ok:true,json:async()=>({defaults:full,choices:{upscaling_mode:["native"]},ranges:{},assets:{}})};}};
  const document={createElement:tag=>new Element(tag),getElementById:()=>null,head:new Element("head")};
  const source=(await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8")).replace(/^import .*;\r?$/gm,"");
  new Function("app","api","document",...Object.keys(stateModule),source)(app,api,document,...Object.values(stateModule));
  class Node {
    constructor(){this.widgets=[{name:"settings",value:JSON.stringify(full),inputEl:{style:{}},serializeValue:()=>JSON.stringify(full)}];this.size=[300,200];this.inputs=Array(6);this.outputs=Array(2);this.properties={};this.onNodeCreated();}
    setSize(size){this.size=size;}
    setDirtyCanvas(){}
    addDOMWidget(name,type,element,options){const w={name,type,element,options};this.widgets.push(w);return w;}
    onConfigure(info){this.properties=structuredClone(info.properties||{});this.widgets[0].value=info.widgets_values[0];}
  }
  await extension.beforeRegisterNodeDef(Node,{name:"WorkflowX_DetailerX"});
  const original=new Node();
  original.id=42;
  progressHandler({detail:{node:"42",stage:"face",state:"processing",message:"Face detailer — Sampling step 3/15"}});
  assert.equal(original._dx.status.textContent,"Face detailer — Sampling step 3/15");
  assert.ok(!original.widgets[0].serializeValue().includes("Sampling step"));
  function find(element,label){if(element.attributes?.["aria-label"]===label)return element;for(const child of element.children||[]){const result=find(child,label);if(result)return result;}}
  const inline=find(original._dx.root,"Face detailer denoise");inline.value="0.37";
  for(const fn of inline.listeners.input)fn();
  assert.equal(original._dx.state.face.denoise,.37);
  assert.equal(JSON.parse(await original.widgets[0].serializeValue()).face.denoise,.37);
  const saved={};original.onSerialize(saved);
  const clone=new Node();clone.onConfigure(JSON.parse(JSON.stringify(saved)));
  assert.equal(clone._dx.state.face.denoise,.37);
  assert.equal(JSON.parse(await clone.widgets[0].serializeValue()).face.denoise,.37);
  clone._dx.state.face.denoise=.8;assert.equal(original._dx.state.face.denoise,.37);
  assert.ok(original.size.every(Number.isFinite));
});

test("mapping editor requires a selected class before adding a detector", async()=>{
  const source=await readFile(new URL("../web/js/detailer_x.js",import.meta.url),"utf8");
  const editor=source.slice(source.indexOf("function detectorMappingEditor("),source.indexOf("function detectorMappingControl("));
  const el=(tag,cls,text)=>({tag,cls,textContent:text,value:"",children:[],attrs:{},events:{},
    append(...items){this.children.push(...items);},
    insertBefore(item,before){this.children.splice(this.children.indexOf(before),0,item);},
    replaceChildren(...items){this.children=items;},
    setAttribute(key,value){this.attrs[key]=value;},
    addEventListener(type,fn){this.events[type]=fn;},classList:{add(){}},
  });
  const modal={d:{...el("dialog"),close(){this.closed=true;}},body:el("body"),footer:el("footer")};
  const button=(text,action)=>({...el("button","",text),action});
  const detector="comfy:ultralytics/bbox/nudenet640m.pt";
  const exposed={id:6,label:"ANUS_EXPOSED"};
  const metadata={detector_catalog:{models:[{id:detector,label:"NudeNet",classes:[exposed,{id:15,label:"ANUS_COVERED"}]}],
    concepts:[{id:"anus",label:"Anus",models:[],automatic_models:[]}],overrides:{}}};
  let sent;
  const api={fetchApi:async(_url,options)=>{
    sent=JSON.parse(options.body);
    return {ok:true,json:async()=>({detector_catalog:metadata.detector_catalog})};
  }};
  const open=new Function("metadata","dialog","el","button","api",editor+";return detectorMappingEditor;")(
    metadata,()=>modal,el,button,api);
  open();
  const [,middle,right]=modal.body.children[0].children;
  const save=modal.footer.children[1];
  const toggle=middle.children[2].children[0].children[0];
  toggle.checked=true;toggle.events.change();
  assert.equal(save.disabled,true);
  const classInput=right.children[1].children[1].children[0];
  classInput.checked=true;classInput.events.change();
  assert.equal(save.disabled,false);
  await save.action();
  assert.deepEqual(sent,[{concept:"anus",detector,classes:[exposed]}]);
  assert.equal(modal.d.closed,true);
});

test("duplicate every stage, duplicate edits, and restore independent passes",()=>{
  const state=restore({},defaults);
  for(const name of stateModule.ORDER)state[name]??={enabled:true};
  for(const name of stateModule.ORDER){
    const copy=stateModule.duplicatePass(state,name);
    assert.equal(state.order[state.order.indexOf(name)+1],copy);
    assert.equal(stateModule.stageType(state,copy),name);
    assert.equal(stateModule.stage(state,copy).enabled,false);
    assert.equal(state.visible[copy],true);
  }
  const rgb=state.order[state.order.indexOf("rgb")+1];
  Object.assign(stateModule.stage(state,rgb),{R:7,apply_to:"Skin"});
  const third=stateModule.duplicatePass(state,rgb);
  stateModule.stage(state,third).apply_to="Background";
  assert.equal(stateModule.labelFor(state,third),"RGB 3");
  const loaded=restore(serialize(state),defaults);
  assert.equal(stateModule.stage(loaded,rgb).apply_to,"Skin");
  assert.equal(stateModule.stage(loaded,third).apply_to,"Background");
  assert.deepEqual(stateModule.defaultPassOrder(loaded),state.order);
});

test("ImageSR and SeedVR2 are opt-in and round-trip as independent passes",()=>{
  const kinds=["kandinsky","seedvr2"];
  const full={...defaults,...Object.fromEntries(stateModule.ORDER.map(n=>[n,{enabled:true}]))};
  full.kandinsky={enabled:false,creativity:6};
  full.seedvr2={enabled:false,seedvr_model:"seedvr2_ema_7b_sharp_fp16.safetensors"};
  const order=stateModule.ORDER.filter(n=>!kinds.includes(n)).reverse();
  for(const input of [{},{version:8,order}]){
    const s=restore(input,full);
    if(input.order)assert.deepEqual(s.order.filter(n=>!kinds.includes(n)),order);
    for(const kind of kinds){
      assert.equal(s.visible[kind],false);
      assert.ok(!rows(s).includes(kind));
      stateModule.applyVisibility(s,{...s.visible,[kind]:true});
      assert.equal(s[kind].enabled,false);
      const id=stateModule.duplicatePass(s,kind);
      const key=kind==="seedvr2"?"seedvr_model":"creativity";
      s.passes[id].settings[key]=kind==="seedvr2"?"custom.gguf":3;
      const saved=restore(serialize(s),full);
      assert.notEqual(saved[kind][key],saved.passes[id].settings[key]);
      assert.ok(rows(saved).includes(kind));
    }
  }
});

test("restoration tooltips explain effects and model downloads",()=>{
  const tip=stateModule.helpText;
  assert.match(tip("kandinsky","creativity"),/invent/);
  assert.match(tip("kandinsky","resize_width"),/1.5×.*2×/);
  assert.match(tip("seedvr2","seedvr_model"),/download/);
  assert.match(tip("seedvr2","seed_mode"),/global seed/);
  assert.match(tip("seedvr2","upscale_strength"),/0%.*no model download/);
  for(const method of ["lab","wavelet","wavelet_adaptive","adain","hsv","none"])
    assert.notEqual(tip("seedvr2","color_correction",method),tip("seedvr2","color_correction"));
});


test("Image Denoiser migrates hidden and retains independent masks after duplication and reorder", () => {
  const denoiser = {enabled:false,apply_to:"Whole image",noise_mask:true,region_masks:
    Object.fromEntries(["Face","Subject","Background"].map(region=>[region,{detector_size:640,feather:0}]))};
  const engine = {...defaults,denoiser};
  const order = stateModule.ORDER.filter(name=>name!=="denoiser");
  const state = restore({version:9,order},engine);
  assert.equal(state.visible.denoiser,false);
  assert.deepEqual(state.order.filter(name=>name!=="denoiser"),order);
  state.visible.denoiser=true;
  state.denoiser.apply_to="Face";
  state.denoiser.region_masks.Face.detector_size=512;
  const copy=stateModule.duplicatePass(state,"denoiser");
  state.passes[copy].settings.apply_to="Background";
  state.passes[copy].settings.region_masks.Face.detector_size=1024;
  stateModule.moveVisible(state,copy,"face");
  const saved=restore(serialize(state),engine);
  assert.ok(saved.order.indexOf(copy)<saved.order.indexOf("face"));
  assert.equal(saved.denoiser.region_masks.Face.detector_size,512);
  assert.equal(saved.passes[copy].settings.apply_to,"Background");
  assert.equal(saved.passes[copy].settings.region_masks.Face.detector_size,1024);
  assert.equal(saved.denoiser.region_masks.Background.detector_size,640);
  assert.ok(!("sam_override" in saved.passes[copy].settings));
});


test("processor order follows the server during a rolling Image Denoiser update", () => {
  const order = stateModule.ORDER.filter(name=>name!=="denoiser").reverse();
  const old = {...defaults,version:9,order};
  const current = {...old,order:[...stateModule.ORDER],denoiser:{enabled:false,denoise:.1}};
  const previous = restore(old,old);
  assert.deepEqual(previous.order,order);
  assert.ok(!stateModule.defaultPassOrder(previous).includes("denoiser"));
  const mixed = {...current,order,denoiser:{enabled:true,denoise:.23},visible:{denoiser:true}};
  const restored = restore(mixed,current);
  assert.deepEqual(restored.order.filter(name=>name!=="denoiser"),order);
  assert.deepEqual(restored.denoiser,mixed.denoiser);
  assert.deepEqual(restore(serialize(restored),current).order,restored.order);
  assert.throws(()=>restore({...mixed,order:[...order,"face"]},current),/Invalid processor order/);
});
