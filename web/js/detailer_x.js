import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { DETAILERS, REALISM, ORDER, applyVisibility, moveVisible, LABELS, MIN_WIDTH, PRESET_FIELDS, DETAILER_GEAR_TABS, presetValues, modified, applyPreset, customPreset, helpText, restore, serialize, rows, bodyHeight, minimumSize,profileStages,stageType,duplicatePass,defaultPassOrder,detailerNames,isDetailer,stage,labelFor,stageDescription,reconcileOutputSlots } from "./detailer_x_state.mjs?v=37";

const TYPE="WorkflowX_DetailerX";
let metadata;
const instances=new Set();
const STYLE=`
.dx-root,.dx-dialog{font:13px/1.4 system-ui,sans-serif;color:var(--input-text,#e9edf5);box-sizing:border-box}
.dx-root *,.dx-dialog *{box-sizing:border-box;min-width:0}
.dx-root{padding:8px;width:100%;height:100%;overflow:auto;background:var(--comfy-menu-bg,#252932);border:1px solid #59616e;border-radius:10px}
.dx-row{display:grid;grid-template-columns:22px 28px minmax(110px,1fr) minmax(110px,1.25fr) 26px 28px;align-items:center;gap:7px;min-height:36px;border-bottom:1px solid #ffffff12}
.dx-row .dx-drag{cursor:grab;padding:0;min-width:22px}.dx-row[data-drop=true]{border-top:3px solid #a9bdff}.dx-citation{flex-basis:100%;font-size:11px}.dx-citation a{color:#b5caff}
.dx-row.dx-sub{padding-left:12px}.dx-row.dx-off .dx-label{opacity:.6}
.dx-root button,.dx-root input,.dx-dialog button,.dx-dialog input,.dx-dialog select,.dx-dialog textarea{font:inherit;color:inherit;background:var(--comfy-input-bg,#191e26);border:1px solid #626c7d;border-radius:6px;min-height:30px;padding:5px 8px}
.dx-root button,.dx-dialog button{cursor:pointer}.dx-root button:hover,.dx-dialog button:hover{border-color:#9aaef4;background:#394255}
.dx-root :focus-visible,.dx-dialog :focus-visible{outline:2px solid #a9bdff;outline-offset:2px}
.dx-toggle{width:28px;height:28px;padding:0!important;border-radius:50%!important;justify-self:center}
.dx-toggle[aria-checked=true]{background:#8fa8e8!important;border-color:#b8c8fc!important;color:#111827}
.dx-label{overflow-wrap:anywhere}.dx-model{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:left;width:100%}
.dx-number{display:flex;align-items:center;gap:6px;justify-content:flex-end}.dx-number span{font-size:11px;color:#b9c2d1}.dx-number input{width:78px}
.dx-root .dx-gear{padding:2px;font-size:18px;width:30px}.dx-footer{display:flex;gap:8px;align-items:center;padding-top:10px}.dx-status{flex:1;overflow-wrap:anywhere;color:#b8c6e2;font-size:12px}
.dx-root .dx-row button,.dx-root .dx-row input{min-height:26px;height:26px;padding:2px 7px}
.dx-root .dx-row .dx-toggle{width:24px;height:24px;min-height:24px}
.dx-root .dx-row .dx-drag{padding:0;width:22px}
.dx-root .dx-row .dx-gear{padding:0;width:26px;font-size:16px}
.dx-root .dx-row .dx-refine{padding:0;width:26px;font-size:13px}
.dx-refine-menu{position:fixed;inset:auto;margin:0;z-index:2147483646;width:max-content;min-width:210px;max-width:min(320px,calc(100vw - 16px));padding:5px;border:1px solid #69768d;border-radius:8px;background:var(--comfy-menu-bg,#242932);box-shadow:0 8px 24px #000a;font:13px/1.35 system-ui,sans-serif;color:var(--input-text,#e9edf5)}
.dx-refine-menu button{display:block;width:100%;min-height:30px;padding:5px 9px;border:0;border-radius:5px;background:transparent;color:inherit;text-align:left;white-space:nowrap;cursor:pointer}
.dx-refine-menu button:hover,.dx-refine-menu button:focus-visible{background:#405783;outline:1px solid #95acf3}.dx-refine-menu button[aria-disabled=true]{opacity:.45}
.dx-dialog{padding:0;border:1px solid #69768d;border-radius:12px;background:var(--comfy-menu-bg,#242932);width:min(680px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:hidden}
.dx-dialog::backdrop{background:#080b12aa}.dx-dialog form{display:flex;flex-direction:column;max-height:calc(100dvh - 26px)}
.dx-dialog header{padding:18px 20px 12px;border-bottom:1px solid #ffffff20}.dx-dialog h2{margin:0;font-size:18px}.dx-dialog p{margin:8px 0 0;color:#b9c5da;font-size:12px}
.dx-body{padding:16px 20px;overflow:auto;overscroll-behavior:contain}.dx-field{display:grid;grid-template-columns:minmax(130px,1fr) minmax(160px,1.4fr);gap:12px;align-items:center;margin:0 0 12px}.dx-field>span{overflow-wrap:anywhere}.dx-field textarea{min-height:100px;resize:vertical;width:100%}
.dx-field input:not([type=checkbox]),.dx-field select{width:100%}.dx-field input[type=checkbox]{width:18px;height:18px;justify-self:start}
.dx-region-controls{display:flex;align-items:center;gap:8px;min-width:0}.dx-region-controls .dx-gear{flex:none}.dx-region-controls .dx-gear:disabled{opacity:.45;cursor:default}
.dx-range{display:flex;align-items:center;gap:8px}.dx-range output{min-width:4ch;text-align:right;font-variant-numeric:tabular-nums}
.dx-processor-list{display:grid}
.dx-processor-row{display:grid;grid-template-columns:minmax(0,1fr) repeat(2,28px);align-items:center;gap:12px;min-height:38px;padding:3px 4px;border-bottom:1px solid #80808026}
.dx-processor-row:last-child{border-bottom:0}
.dx-processor-label{display:grid;grid-template-columns:minmax(0,1fr) 24px;align-items:center;gap:12px;cursor:pointer;align-self:stretch}
.dx-processor-label span{overflow-wrap:anywhere}
.dx-dialog .dx-processor-label input[type=checkbox]{justify-self:center;width:17px;height:17px;min-height:0;padding:0;margin:0;cursor:pointer}
.dx-dialog .dx-processor-row button{display:grid;place-items:center;width:28px;height:28px;min-height:0;padding:0;font-size:17px;line-height:1}
.dx-dialog footer{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:12px 20px;border-top:1px solid #ffffff20}.dx-dialog footer button:first-child{margin-right:auto}
.dx-dialog .dx-primary{background:#405783;border-color:#95acf3}.dx-dialog fieldset{border:1px solid #68768a;border-radius:8px;margin:20px 0 0;padding:12px}.dx-dialog legend{padding:0 8px;font-weight:600}.dx-error{color:#ffb0b0;white-space:pre-wrap}
.dx-tabs{position:sticky;top:-16px;z-index:2;display:flex;gap:4px;margin:-16px -20px 16px;padding:12px 20px 0;background:var(--comfy-menu-bg,#242932);border-bottom:1px solid #ffffff20;overflow-x:auto}.dx-tabs button{border-radius:7px 7px 0 0;border-bottom-color:transparent;white-space:nowrap}.dx-tabs button[aria-selected=true]{background:#405783;border-color:#95acf3;border-bottom-color:#405783}.dx-tab-panel{min-height:290px}.dx-section-note{margin:0 0 16px;color:#b9c5da;font-size:12px}
.dx-options{display:flex;flex-direction:column;gap:5px;margin-top:12px;max-height:50vh;overflow:auto}.dx-options button{text-align:left;overflow-wrap:anywhere;white-space:normal}.dx-search{width:100%}
.dx-preset{grid-template-columns:minmax(120px,1fr) minmax(200px,2fr) 28px;border-bottom:1px solid #9aaef477;margin-bottom:4px}.dx-help{margin:0 0 12px;color:#b9c5da;font-size:12px;overflow-wrap:anywhere}
.dx-row[data-run-state=processing]{background:#6d91e324;box-shadow:inset 3px 0 #9ab8ff}.dx-row[data-run-state=failed]{background:#d7454526;box-shadow:inset 3px 0 #ff9999}.dx-status{max-height:64px;overflow:auto;white-space:normal}.dx-footer{align-items:flex-start}
.dx-tooltip{position:fixed;inset:auto;margin:0;z-index:2147483647;width:max-content;max-width:min(340px,calc(100vw - 16px));padding:9px 12px;border:1px solid #8599b9;border-radius:7px;background:#171e2b;color:#eef3ff;font:12px/1.5 system-ui;pointer-events:none;box-shadow:0 4px 18px #0008;overflow:hidden}
.dx-dialog.dx-mapping-dialog{width:min(1080px,96vw);max-width:96vw}
.dx-mapping-grid{display:grid;grid-template-columns:minmax(125px,1fr) minmax(235px,2fr) minmax(175px,1.4fr);gap:14px}
.dx-mapping-grid section{min-width:0}.dx-mapping-grid h3{margin:0 0 8px}
.dx-mapping-list{max-height:42vh;overflow:auto;display:grid;gap:4px;align-content:start}
.dx-mapping-list button{text-align:left;overflow-wrap:anywhere}
.dx-mapping-list [aria-pressed=true]{border-color:#a9bdff;background:#394255}
.dx-mapping-item{display:grid;grid-template-columns:auto 1fr;gap:7px;align-items:center}
.dx-mapping-item label{overflow-wrap:anywhere}
@media(max-width:700px){.dx-mapping-grid{grid-template-columns:1fr}.dx-mapping-list{max-height:22vh}}
@media(max-width:500px){.dx-field{grid-template-columns:1fr;gap:4px}.dx-body{padding:12px}.dx-dialog header{padding:12px}.dx-tabs{top:-12px;margin:-12px -12px 12px;padding:10px 12px 0}}
.dx-entry{min-height:36px;margin-bottom:8px;border-bottom:1px solid #ffffff25;padding-bottom:5px}
.dx-toolbar{display:flex;gap:6px;flex-wrap:wrap}.dx-toolbar button{min-width:38px}.dx-toolbar button:disabled{opacity:.35;cursor:default}
.dx-toolbar [aria-pressed=true]{background:#405783;border-color:#b4c6ff}
.dx-toolbar button.dx-stop:not(:disabled){background:#932f38;border-color:#ef858c;color:white}
.dx-dialog .dx-detail-switch{display:flex;align-items:center;gap:8px;cursor:pointer}
.dx-dialog .dx-detail-switch input{appearance:none;display:grid;align-items:center;width:34px;height:20px;min-height:20px;padding:2px;margin:0;border-radius:12px;background:#424753;cursor:pointer}
.dx-detail-switch input::before{content:"";width:14px;height:14px;background:#fff;border-radius:50%}
.dx-dialog .dx-detail-switch input:checked{background:#3266ba;justify-items:end}
`;
function el(tag, className, text) { const e=document.createElement(tag); if(className)e.className=className; if(text!==undefined)e.textContent=text; return e; }
let dismissTooltip=()=>{};
let dismissRefineMenu=()=>{};
let activeRefineAnchor=null;
function tooltipPosition(r,p,t,w,h){
  const gap=12,edge=8,clamp=(v,max)=>Math.max(edge,Math.min(v,max));
  if(p.right+gap+t.width<=w-edge)return {left:p.right+gap,top:clamp(r.top,h-t.height-edge)};
  if(p.left-gap-t.width>=edge)return {left:p.left-gap-t.width,top:clamp(r.top,h-t.height-edge)};
  const above=r.top-gap-edge,below=h-r.bottom-gap-edge;
  const height=Math.max(0,Math.min(t.height,Math.max(above,below)));
  return {left:clamp(r.left,w-t.width-edge),top:above>=below?r.top-gap-height:r.bottom+gap,maxHeight:height};
}
function help(control,text){
  control.title="";control.setAttribute("aria-description",text);
  if(control._dxHelp)return control;
  control._dxHelp=true;
  let tip,timer;
  const hide=()=>{clearTimeout(timer);tip?.remove();tip=null;window.removeEventListener("scroll",hide,true);window.removeEventListener("resize",hide);};
  const show=()=>{hide();dismissTooltip();dismissTooltip=hide;if(!control.isConnected)return;
    control.title="";tip=el("div","dx-tooltip",control.getAttribute?.("aria-description")||text);tip.setAttribute("role","tooltip");
    const owner=control.closest?.("dialog")||document.body;if(!owner)return;owner.append(tip);
    // A manual popover escapes dialog clipping and transformed canvas coordinates.
    if(tip.showPopover){tip.setAttribute("popover","manual");tip.showPopover();}
    const r=control.getBoundingClientRect(),panel=control.closest?.(".dx-dialog,.dx-root")||control;
    const pos=tooltipPosition(r,panel.getBoundingClientRect(),tip.getBoundingClientRect(),window.innerWidth,window.innerHeight);
    tip.style.left=`${pos.left}px`;tip.style.top=`${pos.top}px`;
    if(pos.maxHeight!==undefined)tip.style.maxHeight=`${pos.maxHeight}px`;
    window.addEventListener("scroll",hide,true);window.addEventListener("resize",hide);
  };
  control.addEventListener("pointerenter",()=>{control.title="";timer=setTimeout(show,400);});
  control.addEventListener("focus",()=>{if(control.matches?.(":focus-visible"))show();});
  control.addEventListener("pointerleave",hide);control.addEventListener("blur",hide);control.addEventListener("pointerdown",hide);control.addEventListener("click",hide);control.addEventListener("keydown",e=>{if(e.key==="Escape")hide();});return control;
}
function button(text, action, cls="") {
  const b=el("button",cls,text); b.type="button"; b.addEventListener("click",action);
  const descriptions={"Cancel":"Close without applying unsaved changes.","Apply":"Apply these settings to this node only; reusable preset defaults are unchanged.","Save and Apply":"Save this preset to the local reusable library and apply it to this node. Other nodes retain their own snapshots.","Save As":"Create a separate reusable preset using this draft and apply it to this node.","Restore Built-in Defaults":"Reset this preset draft to its original shipped values. Save and Apply persists the restoration.","Reset to Saved Baseline":"Discard draft and node-local overrides, restoring the selected preset's saved snapshot.","Restore workflow defaults":"Reset this stage to its shipped processor or catalog defaults while retaining the selected model profile's sampling fields. Apply commits the change to this node.","Show adjustments ▾":"Expand individual realism controls without changing their enabled states.","Hide adjustments ▴":"Collapse individual realism controls without disabling their processing."};
  help(b,descriptions[text]||`Select ${text}.`);return b;
}
const restorationLabels = {seedvr_model:"SeedVR2 model",upscale_strength:"Strength", restoration_strength:"Strength", separation_scale:"Separation scale (px)",
  smoothing_radius:"Smoothing radius (px)", tonal_threshold:"Tonal threshold (0–255)",
  edge_blend_radius:"Blend radius (px per side)", edge_contrast_limit:"Max edge contrast (0–255)"};
function title(key){
  if(key==="detail_radius")return "Detail radius (px)";
  if (Object.hasOwn(restorationLabels, key)) return restorationLabels[key];
  if(key==="enable_dlaa_reconstruction")return "Enable DLAA Reconstruction";return key.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());}
function dirty(node){node.setDirtyCanvas?.(true,true);app.graph?.change?.();}
function persist(node){const value=serialize(node._dx.state);node._dx.widget.value=value;if(node._dx.widget.inputEl)node._dx.widget.inputEl.value=value;node.properties??={};node.properties.detailer_x=JSON.parse(value);if(node._dx.presetButton)node._dx.presetButton.textContent=presetLabel(node._dx.state);dirty(node);syncEntry(node);}

function entryOwner(node){
  const x=node._dx;
  if(x.owner)return x.owner;
  const workflow=app.extensionManager?.workflow?.activeWorkflow?.path||app.workflowManager?.activeWorkflow?.path||"";
  const key=`workflowx.dx.entry:${api.clientId||"local"}:${workflow}:${node.graph?.id||app.graph?.id||"graph"}:${node.id}`;
  let owner;
  try{owner=sessionStorage.getItem(key);}catch{}
  owner ||= crypto.randomUUID();
  try{sessionStorage.setItem(key,owner);}catch{}
  return x.owner=owner;
}
function entryOwners(node){
  const owners=new Set([entryOwner(node)]);
  // Client IDs can change on reconnect. Recover only identities previously
  // issued in this browser tab for this exact graph and node (never by node ID alone).
  const suffix=`:${node.graph?.id||app.graph?.id||"graph"}:${node.id}`;
  if(suffix.startsWith(":graph:"))return [...owners];
  try{for(let i=0;i<sessionStorage.length;i++){
    const key=sessionStorage.key(i);
    if(key?.startsWith("workflowx.dx.entry:")&&key.endsWith(suffix)){
      const owner=sessionStorage.getItem(key);if(owner)owners.add(owner);
    }
  }}catch{}
  return [...owners].slice(0,16);
}
function acceptEntry(node,data){
  const x=node._dx;
  if(data.owner&&!entryOwners(node).includes(data.owner))return;
  // HTTP command acknowledgements can arrive after the processing WebSocket
  // event. A released execution cannot go back through its entry gate.
  if(data.token&&data.token===x.entry?.token&&
    ["processing","completed","passed","failed","cancelled"].includes(x.entry.state)&&
    ["waiting","paused"].includes(data.state))return;
  if(data.owner)x.owner=data.owner;
  if(data.state==="cancelled"){
    x.message="Cancelled";x.progress=null;
    for(const row of x.root?.querySelectorAll?.('[data-run-state="processing"]')||[])row.removeAttribute("data-run-state");
  }
  x.entry=data;x.entryRevision=Math.max(x.entryRevision||0,data.revision||0);
  x.entryDeadline=data.state==="paused"&&data.remaining!=null?Date.now()+data.remaining*1000:null;
  x.entryConnectionError=null;updateEntry(node);
}
function acceptProgress(node,data){
  const x=node._dx;
  x.progress=data;
  x.message=data.message||`${LABELS[data.stage]||title(data.stage)} · ${data.state}`;
  // Actual stage execution is proof that the entry wait has ended, even if
  // its status event was missed. Invalidate any in-flight recovery response.
  x.entryEventVersion=(x.entryEventVersion||0)+1;
  x.entry={...x.entry,state:data.state==="failed"||data.state==="cancelled"?"failed":data.stage==="complete"?"completed":"processing",remaining:null,can_rerun:false};
  x.entryDeadline=null;x.entryConnectionError=null;x.localError=null;
  updateEntry(node);
  updateStatus(node); // Also support servers without the entry toolbar capability.
}
async function recoverEntryOwner(node){
  const x=node._dx,graphId=app.graph?.id;
  if(!api.clientId||!graphId||Date.now()-(x.entryRecoveryAt||0)<5000)return null;
  x.entryRecoveryAt=Date.now();
  const response=await api.fetchApi("/queue",{cache:"no-store",signal:AbortSignal.timeout(5000)});
  if(!response.ok)return null;
  const queue=await response.json();
  // Require browser AND workflow identity, not a coincidentally equal node ID.
  for(const run of queue.queue_running||[]){
    const extra=run[3];
    if(extra?.client_id!==api.clientId||extra?.extra_pnginfo?.workflow?.id!==graphId)continue;
    const definition=run[2]?.[String(node.id)];
    if(definition?.class_type!==TYPE)continue;
    try{
      const raw=JSON.parse(definition.inputs.settings),owner=raw._control?.owner;
      if(owner&&raw._run){x.owner=owner;return owner;}
    }catch{}
  }
  return null;
}
async function pollEntry(node){
  const x=node._dx;if(x.entryPolling)return;x.entryPolling=true;
  const eventVersion=x.entryEventVersion||0;
  try{
    let data;
    for(const owner of entryOwners(node)){
      const response=await api.fetchApi(`/workflowx_configurator/detailer_x/entry?owner=${encodeURIComponent(owner)}`,{cache:"no-store",signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw new Error(`Status request failed (${response.status})`);
      data=await response.json();
      if(data.state!=="ready")break;
    }
    if(data.state==="ready"){
      const recovered=await recoverEntryOwner(node);
      if(recovered){
        const response=await api.fetchApi(`/workflowx_configurator/detailer_x/entry?owner=${encodeURIComponent(recovered)}`,{cache:"no-store",signal:AbortSignal.timeout(5000)});
        if(!response.ok)throw new Error(`Status request failed (${response.status})`);
        data=await response.json();
      }
    }
    if(eventVersion===(x.entryEventVersion||0))acceptEntry(node,data);
  }catch(e){if(eventVersion===(x.entryEventVersion||0)){x.entryConnectionError=`Status unavailable — reconnecting: ${e.message}`;updateEntry(node);}}
  finally{x.entryPolling=false;}
}
async function entryRequest(node,action,extra={}){
  const x=node._dx;
  const response=await api.fetchApi("/workflowx_configurator/detailer_x/entry",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:entryOwner(node),token:x.entry?.token,action,...extra})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Entry command failed");return data;
}
function syncEntry(node){
  const x=node._dx;if(!metadata.entry_controls||x.entry?.state!=="paused")return;
  const revision=x.entryRevision=(x.entryRevision||x.entry.revision||0)+1;
  const settings=serialize(x.state);x.entrySync="Saving changes…";updateEntry(node);
  x.entryQueue=(x.entryQueue||Promise.resolve()).catch(()=>{}).then(async()=>{
    acceptEntry(node,await entryRequest(node,"update",{settings,revision}));
    if(revision===x.entryRevision)x.entrySync="Changes saved";
  }).catch(e=>{x.entrySync=e.message;}).finally(()=>updateEntry(node));
}
function updateStatus(node){
  const x=node._dx;if(!x?.status)return;
  const state=x.entry?.state;
  let text=x.entryText||"Ready";
  if(!state||state==="ready"||state==="processing")text=x.message||text;
  if(state==="completed"&&x.progress?.state==="complete")text=x.message||text;
  if(state==="cancelled")text="Cancelled";
  if(state==="processing"&&x.entry.cancelling)text="Stopping at the next safe point…";
  if(x.localError)text=x.localError;
  x.status.textContent=text;x.status.title=text;
  x.status.classList.toggle?.("dx-error",!!x.localError||state==="failed"||x.progress?.state==="failed");
}
function inputConnected(node,name){
  const input=node.inputs?.find?.(item=>item.name===name);
  return !!input&&(input.link!==null&&input.link!==undefined||Array.isArray(input.links)&&input.links.length>0);
}
// These routes bypass /prompt, where ComfyUI normally stamps websocket
// events with the workflow that owns their previews.
function rerunExtraData(workflow){
  const extra={extra_pnginfo:{workflow}};
  if(typeof workflow?.id==="string"&&workflow.id)extra.workflow_metadata={workflow_id:workflow.id};
  return extra;
}
async function submitRerun(route,options){
  // New ComfyUI versions require per-tab ownership for jobs queued after
  // page load. Capture the initiating tab before another workflow can open.
  const manager=app.extensionManager;
  const workflow=manager?.workflow?.activeWorkflow;
  const response=await api.fetchApi(route,options);
  const data=await response.json();
  if(response.ok&&data.prompt_id&&workflow){
    try{
      const execution=manager.executionStore??manager._p?._s?.get?.("execution");
      execution?.registerJobOwner?.(data.prompt_id,workflow);
    }catch(error){
      // The backend already accepted this run. Never retry it for a UI error.
      console.warn("DetailerX could not attach previews to the workflow",error);
    }
  }
  return {response,data};
}
async function connectedRerun(node,graph,target){
  const {response,data}=await submitRerun("/workflowx_configurator/detailer_x/connected_rerun",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:entryOwner(node),token:node._dx.entry?.token,target,prompt:graph.output,settings:serialize(node._dx.state),client_id:api.clientId,extra_data:rerunExtraData(graph.workflow)})});
  if(!response.ok)throw new Error(data.error||"Unable to queue the connected DetailerX branch");return data;
}
async function connectedSelectiveRun(node,graph,target,stageName){
  const {response,data}=await submitRerun("/workflowx_configurator/detailer_x/connected_selective_rerun",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:entryOwner(node),token:node._dx.entry?.token,target,prompt:graph.output,settings:serialize(node._dx.state),stage:stageName,client_id:api.clientId,extra_data:rerunExtraData(graph.workflow)})});
  if(!response.ok)throw new Error(data.error||"Unable to queue connected selective refinement");return data;
}
function updateRefineButtons(node){
  const x=node._dx;if(!x?.refineButtons)return;
  // Keep the menu discoverable even before a retained run exists. The dialog
  // explains which individual sources are unavailable instead of presenting
  // an apparently inert row control.
  const busy=["paused","processing","queued","waiting"].includes(x.entry?.state)||!!x.entryPending;
  for(const control of x.refineButtons)control.disabled=busy;
}
function markQueued(x,job,mode){
  // WebSocket progress can arrive before the queue request returns.
  if(job.prompt_id && x.entry?.prompt_id===job.prompt_id && !["queued","waiting"].includes(x.entry.state))return;
  x.entry={...x.entry,...job,state:"queued",can_rerun:false,can_refine_original:false,can_refine_output:false,queue_mode:mode};
}
async function selectiveRun(node,stageName,source,maskMode){
  const x=node._dx;if(x.entryPending)return;
  const connectedOriginal=source==="original"&&!x.entry?.can_refine_original;
  if(connectedOriginal&&!inputConnected(node,"image"))throw new Error("Image input not detected — connect an IMAGE output to DetailerX.");
  if(source==="output"&&!x.entry?.can_refine_output)throw new Error("Latest DetailerX output is unavailable. Complete an ordinary run first.");
  const graph=await app.graphToPrompt();
  const target=Object.keys(graph.output).find(id=>{try{return JSON.parse(graph.output[id].inputs?.settings||"{}")._control?.owner===entryOwner(node);}catch{return false;}});
  if(!target)throw new Error("Cannot resolve this node in the current graph. Queue the ordinary workflow first.");
  x.localError=null;x.entryPending=true;updateEntry(node);
  try{
    if(connectedOriginal){
      const queued=await connectedSelectiveRun(node,graph,target,stageName);
      markQueued(x,queued,"connected_selective");
      x.message=`Queued selective refinement · ${labelFor(x.state,stageName)} · connected original input`;
      return;
    }
    const {response,data}=await submitRerun("/workflowx_configurator/detailer_x/selective_rerun",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:entryOwner(node),token:x.entry.token,target,prompt:graph.output,settings:serialize(x.state),stage:stageName,source,mask_mode:maskMode,client_id:api.clientId,extra_data:rerunExtraData(graph.workflow)})});
    if(source==="original"&&response.status===409&&data.code==="upstream_changed"){
      const queued=await connectedSelectiveRun(node,graph,target,stageName);
      markQueued(x,queued,"connected_selective");
      x.message="Input changed. Refining the current image with a fresh mask.";
      return;
    }
    if(!response.ok)throw new Error(data.error||"Unable to queue selective refinement");
    markQueued(x,data,"selective");
    x.message=`Queued selective refinement · ${labelFor(x.state,stageName)} · ${source==="original"?"original input":maskMode==="reuse"?"latest output · reuse mask":"latest output · remask"}`;
  }finally{x.entryPending=false;updateEntry(node);}
}
function selectiveMenu(node,stageName,anchor){
  const x=node._dx,detailer=isDetailer(x.state,stageName)||(stageType(x.state,stageName)==="denoiser"&&stage(x.state,stageName).apply_to!=="Whole image"),label=labelFor(x.state,stageName);
  if(activeRefineAnchor===anchor){dismissRefineMenu();return;}
  dismissRefineMenu();dismissTooltip();
  const menu=el("div","dx-refine-menu");menu.setAttribute("role","menu");menu.setAttribute("aria-label",`Refine ${label}`);menu.tabIndex=-1;
  const choices=detailer?[
    ["Refine Original","original","remask","Run this detailer alone against the original DetailerX input and detect its regions normally."],
    ["Refine Output — Reuse Mask","output","reuse","Run against the latest output using this detailer's previous final blend mask. If unavailable, DetailerX remasks automatically."],
    ["Refine Output — Remask","output","remask","Find the selected region again on the latest output using the current mask settings, then run only this detailer."],
  ]:[
    ["Refine Original","original","remask","Run only this processor against the original DetailerX input."],
    ["Refine Output","output","remask","Run only this processor against the latest completed or selectively refined DetailerX output."],
  ];
  for(const [text,source,maskMode,description] of choices){
    const available=source==="original"?(!!x.entry?.can_refine_original||inputConnected(node,"image")):!!x.entry?.can_refine_output;
    const unavailable=source==="original"?"Connect an IMAGE output to DetailerX.":"Complete DetailerX once to create a latest output.";
    const explanation=available?description:`${description} Unavailable: ${unavailable}`;
    const action=button(text,()=>{close();if(available)selectiveRun(node,stageName,source,maskMode).catch(error=>report(node,error));else report(node,new Error(unavailable));});
    action.setAttribute("role","menuitem");action.setAttribute("aria-disabled",String(!available));help(action,explanation);menu.append(action);
  }
  document.body.append(menu);if(menu.showPopover){menu.setAttribute("popover","manual");menu.showPopover();}
  const edge=8,gap=4,a=anchor.getBoundingClientRect(),r=menu.getBoundingClientRect();
  const left=Math.max(edge,Math.min(a.right-r.width,window.innerWidth-r.width-edge));
  const top=a.bottom+gap+r.height<=window.innerHeight-edge?a.bottom+gap:Math.max(edge,a.top-gap-r.height);
  menu.style.left=`${left}px`;menu.style.top=`${top}px`;
  const outside=event=>{if(!menu.contains(event.target)&&event.target!==anchor)close();},key=event=>{
    if(event.key==="Escape"){event.preventDefault();close();anchor.focus();return;}
    if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;
    const items=[...menu.querySelectorAll("button")],current=items.indexOf(document.activeElement);if(!items.length)return;
    const index=event.key==="Home"?0:event.key==="End"?items.length-1:event.key==="ArrowDown"?(current+1)%items.length:(current<1?items.length-1:current-1);
    event.preventDefault();items[index].focus();
  };
  function close(){document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",key,true);window.removeEventListener("resize",close);window.removeEventListener("scroll",close,true);if(menu.matches?.(":popover-open"))menu.hidePopover();menu.remove();if(activeRefineAnchor===anchor)activeRefineAnchor=null;if(dismissRefineMenu===close)dismissRefineMenu=()=>{};}
  activeRefineAnchor=anchor;dismissRefineMenu=close;document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",key,true);window.addEventListener("resize",close);window.addEventListener("scroll",close,true);
  menu.focus({preventScroll:true});
}
function updateEntry(node){
  const x=node._dx;if(!x.entryPanel)return;
  const state=x.entry?.state||"ready",paused=state==="paused",busy=["processing","queued","waiting"].includes(state);
  const names={ready:"Ready",waiting:"Waiting for input",paused:"Paused",queued:x.entry?.queue_mode==="connected"?"Queued connected branch":["selective","connected_selective"].includes(x.entry?.queue_mode)?"Queued selective refinement":"Queued rerun",processing:"Processing",passed:"Passed through",completed:"Completed",failed:"Failed"};
  let text=(names[state]||state)+(state==="queued"&&x.state.entry.skip?" · Skip overridden":x.state.entry.skip?" · Skip enabled":"");
  if(paused){
    const remaining=x.entryDeadline==null?x.entry.remaining:Math.max(0,(x.entryDeadline-Date.now())/1000);
    text+=x.entry.error?" · Waiting for valid settings":remaining==null?" · Waiting indefinitely":remaining>0?` · Processing resumes in ${Math.ceil(remaining)}s`:" · Waiting for server to resume";
  }
  if(x.entrySync&&paused)text+=` · ${x.entrySync}`;
  if(x.entry?.error)text+=` · ${x.entry.error}`;
  if(x.entryConnectionError)text=x.entryConnectionError;
  x.entryText=text;updateStatus(node);
  x.entryButtons.pause.setAttribute("aria-pressed",String(x.state.entry.pause));
  x.entryButtons.skip.setAttribute("aria-pressed",String(x.state.entry.skip));
  x.entryButtons.skip.disabled=["processing","queued"].includes(state)||!!x.entryPending;
  for(const key of ["resume","cancel"])x.entryButtons[key].disabled=!paused||!!x.entryPending||!!x.entryConnectionError;
  x.entryButtons.rerun.disabled=busy||!!x.entryPending;
  x.entryButtons.stop.disabled=state!=="processing"||!x.entry.prompt_id||!x.entry.token||!!x.entry.cancelling||!!x.entryPending||!!x.entryConnectionError;
  updateRefineButtons(node);
}
function renderEntry(node){
  const x=node._dx;if(!metadata.entry_controls)return;
  x.entryPanel=el("section","dx-entry");const toolbar=el("div","dx-toolbar");x.entryButtons={};
  const run=async action=>{if(x.entryPending)return;x.localError=null;x.entryPending=true;updateEntry(node);try{
    if(action==="pause"){x.state.entry.pause=!x.state.entry.pause;persist(node);}
    else if(action==="skip"){x.state.entry.skip=!x.state.entry.skip;persist(node);await x.entryQueue;}
    else if(action==="stop"){
      const prompt_id=x.entry?.prompt_id;
      if(!prompt_id||x.entry.state!=="processing")return;
      const data=await entryRequest(node,"stop",{prompt_id});
      if(x.entry.prompt_id===prompt_id&&x.entry.state==="processing")acceptEntry(node,data);
    }
    else if(action==="rerun"){
      if(!inputConnected(node,"image")){
        x.localError="Image input not detected — connect an IMAGE output to DetailerX.";
        return;
      }
      const graph=await app.graphToPrompt();
      const target=Object.keys(graph.output).find(id=>{try{return JSON.parse(graph.output[id].inputs?.settings||"{}")._control?.owner===entryOwner(node);}catch{return false;}});
      if(!target)throw new Error("Cannot resolve this node in the current graph. Queue the ordinary workflow.");
      if(!x.entry?.can_rerun){
        const queued=await connectedRerun(node,graph,target);
        markQueued(x,queued,"connected");x.message="Connected image queued — running only required upstream dependencies and downstream consumers.";
        return;
      }
      const {response,data}=await submitRerun("/workflowx_configurator/detailer_x/rerun",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:entryOwner(node),token:x.entry.token,target,prompt:graph.output,settings:serialize(x.state),client_id:api.clientId,extra_data:rerunExtraData(graph.workflow)})});

      if(response.status===409&&data.code==="upstream_changed"){
        const queued=await connectedRerun(node,graph,target);markQueued(x,queued,"connected");x.message="Upstream input changed — running the current DetailerX branch.";
      }else if(!response.ok)throw new Error(data.error);
      else markQueued(x,data,"retained");
    }else{await x.entryQueue;const data=await entryRequest(node,action,{settings:serialize(x.state),revision:(x.entryRevision||0)+1});acceptEntry(node,data);}
  }catch(e){report(node,e);}finally{x.entryPending=false;updateEntry(node);}};
  for(const [key,icon,description] of [
    ["pause","⏸","Pause on entry: persistent toggle. Does not stop stages already running."],
    ["skip","⏭","Skip: persistent bypass for ordinary queues and Resume until disabled. Passes the input unchanged through all outputs and takes priority over Pause. Rerun explicitly overrides Skip for that rerun only."],
    ["cancel","✕","Cancel paused detailing and pass the original input downstream."],
    ["resume","▶","Use this node's toggles and applied settings at the time you click Resume—not when the workflow was queued. Apply open gear dialogs first. Skip, if enabled, passes the input through unchanged."],
    ["rerun","↻","Run with current applied settings. A retained image is reused without upstream generation. Otherwise, only this node's required upstream branch and its downstream consumers are queued; unrelated generation branches are excluded. Pause and Skip are bypassed for this run."],
  ]){const b=button(icon,()=>run(key));help(b,description);b.setAttribute("aria-label",title(key));x.entryButtons[key]=b;toolbar.append(b);}
  const stop=button("■ Cancel run",()=>run("stop"),"dx-stop");
  stop.setAttribute("aria-label","Cancel run");
  help(stop,"Stop this run or rerun, including the steps that follow it. Other queued jobs stay in the queue.");
  x.entryButtons.stop=stop;
  toolbar.append(stop);
  const gearButton=button("⚙",()=>nodeSettings(node));
  help(gearButton,"Node settings: Flow, Seed, global Prompts, Detailers, and shared SAM configuration.");gearButton.setAttribute("aria-label","Node settings");toolbar.append(gearButton);
  x.entryPanel.append(toolbar);x.root.append(x.entryPanel);updateEntry(node);
}
function presetLabel(state){return `${state.preset?.label||"Custom"}${modified(state)?" · Modified":""}`;}
function fit(node){
  const size=minimumSize(node._dx.state,Math.max(node.inputs?.length||0,node.outputs?.length||0));
  node.setSize([Math.max(Number.isFinite(node.size[0])?node.size[0]:0,size[0]),size[1]]);
}
function report(node,error){node._dx.localError=error.message||String(error);updateStatus(node);}
function dialog(heading,description){
  const d=el("dialog","dx-dialog"),form=el("form"),header=el("header"),body=el("div","dx-body"),footer=el("footer");
  header.append(el("h2","",heading));if(description)header.append(el("p","",description));
  form.append(header,body,footer);d.append(form);document.body.append(d);
  const previous=document.activeElement;
  d.addEventListener("close",()=>{d.remove();previous?.focus?.();});
  d.addEventListener("click",e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
  form.addEventListener("submit",e=>e.preventDefault());
  d.showModal();return {d,form,body,footer};
}
function searchable(heading,options,current,onPick,description="Internal assets and registered ComfyUI model folders"){
  const {d,body,footer}=dialog(heading,description);
  const search=el("input","dx-search");search.placeholder="Search…";search.setAttribute("aria-label","Search choices");help(search,"Filter the available choices by name.");
  const list=el("div","dx-options");body.append(search,list);
  function populate(){list.replaceChildren();const query=search.value.toLowerCase();for(const item of options.filter(i=>(i.label+" "+(i.description||"")).toLowerCase().includes(query))){const b=button(`${item.id===current?"✓ ":""}${item.label}`,()=>{Promise.resolve(onPick(item.id)).catch(console.error);d.close();});help(b,item.description||item.id);list.append(b);}if(!list.children.length)list.append(el("p","","No matching models. Restore internal assets or add a model to ComfyUI."));}
  search.addEventListener("input",populate);populate();footer.append(button("Cancel",()=>d.close()));search.focus();
}
function assetKind(section,key){if(key==="lut")return "luts";if(key==="detector")return "ultralytics";if(key==="model")return section==="sam"?"sams":"upscale_models";return null;}
async function detectorInfo(id){let model=metadata.detector_catalog?.models?.find(m=>m.id===id);if(model?.classes?.length)return model;const response=await api.fetchApi(`/workflowx_configurator/detailer_x/detector_info?id=${encodeURIComponent(id)}`);const data=await response.json();if(!response.ok)throw new Error(data.error||"Unable to inspect detector");metadata.detector_catalog.models=[...(metadata.detector_catalog.models||[]).filter(m=>m.id!==id),data];return data;}
function samModelFor(backend,current){
  const choices=backend==="sam3.1"?(metadata.sam3_checkpoints||[]):metadata.assets.sams||[],match=backend==="sam1"?/sam_vit_/i:/sam2\.1/i;
  return choices.some(item=>item.id===current&&(backend==="sam3.1"||match.test(item.id)))?current:(choices.find(item=>backend==="sam3.1"||match.test(item.id))?.id||current);
}
function detectorMappingEditor(){
  const catalog=metadata.detector_catalog;
  const models=catalog.models;
  const concepts=catalog.concepts.filter(item=>!["anything","custom"].includes(item.id));
  const {d,body,footer}=dialog("Edit Detector Mappings","Choose which detectors and classes appear for each processor. These mappings are shared by DetailerX nodes on this server.");
  d.classList.add("dx-mapping-dialog");
  const grid=el("div","dx-mapping-grid"),pending=new Map();
  const status=el("p","dx-help");
  status.setAttribute("role","status");
  body.append(grid,status);
  const columns=["Detailer processors","Ultralytics detectors","Detector classes"].map(heading=>{
    const column=el("section"),list=el("div","dx-mapping-list");
    column.append(el("h3","",heading),list);
    grid.append(column);
    return {column,list};
  });
  const [processors,detectors,classes]=columns;
  const search=el("input","dx-search");
  search.placeholder="Filter detectors";
  search.setAttribute("aria-label","Filter detectors");
  detectors.column.insertBefore(search,detectors.list);
  let concept=concepts.find(item=>item.id==="anus")||concepts[0],model=null,saving=false;
  const key=(region,detector)=>JSON.stringify([region.id,detector.id]);
  function mappedClasses(region,detector){
    const entry=pending.get(key(region,detector));
    const saved=catalog.overrides?.[region.id]?.[detector.id];
    if(entry?.classes===null || (!entry&&saved===undefined)){
      return (region.automatic_models||region.models).filter(item=>item.id===detector.id)
        .map(item=>({id:item.class_id,label:item.class_label}));
    }
    return entry?entry.classes:saved;
  }
  function included(region,detector){
    const entry=pending.get(key(region,detector));
    return entry&&entry.classes!==null ? entry.enabled : mappedClasses(region,detector).length>0;
  }
  function setMapping(region,detector,enabled,selected){
    pending.set(key(region,detector),{concept:region.id,detector:detector.id,classes:selected,enabled});
    updateSave();
  }
  function updateSave(){
    const incomplete=[...pending.values()].some(item=>item.enabled&&item.classes?.length===0);
    save.disabled=saving||incomplete||!pending.size;
    status.textContent=incomplete?"Select at least one class for each enabled detector.":"";
  }
  function renderProcessors(){
    processors.list.replaceChildren(...concepts.map(item=>{
      const select=button(item.label,()=>{
        concept=item;
        renderProcessors();renderDetectors();renderClasses();
        processors.list.querySelector('[aria-pressed="true"]')?.focus();
      });
      select.setAttribute("aria-pressed",String(item===concept));
      return select;
    }));
  }
  function renderDetectors(){
    const query=search.value.trim().toLowerCase();
    detectors.list.replaceChildren();
    for(const item of models.filter(item=>(item.label||item.id).toLowerCase().includes(query))){
      const row=el("div","dx-mapping-item"),check=el("input");
      check.type="checkbox";
      check.checked=included(concept,item);
      check.disabled=!item.classes?.length&&!check.checked;
      check.setAttribute("aria-label",`Include ${item.label||item.id} for ${concept.label}`);
      check.addEventListener("change",()=>{
        const selected=check.checked?mappedClasses(concept,item):[];
        model=item;
        setMapping(concept,item,check.checked,selected);
        renderDetectors();renderClasses();
      });
      const select=button(item.label||item.id,()=>{model=item;renderDetectors();renderClasses();});
      select.setAttribute("aria-pressed",String(item===model));
      row.append(check,select);
      detectors.list.append(row);
    }
  }
  function renderClasses(){
    classes.list.replaceChildren();
    if(!model){
      classes.list.append(el("p","dx-help","Select a detector to see its classes."));
      return;
    }
    const selected=mappedClasses(concept,model),enabled=included(concept,model);
    classes.list.append(el("strong","",model.label||model.id));
    if(!model.classes?.length)classes.list.append(el("p","dx-help","Refresh Detector Mappings in Settings to read the classes for this checkpoint."));
    for(const item of model.classes||[]){
      const row=el("label","dx-mapping-item"),check=el("input");
      check.type="checkbox";check.disabled=!enabled;
      check.checked=selected.some(choice=>choice.id===item.id&&choice.label===item.label);
      check.addEventListener("change",()=>{
        const current=mappedClasses(concept,model).filter(choice=>choice.id!==item.id);
        if(check.checked)current.push({id:item.id,label:item.label});
        setMapping(concept,model,true,current);
      });
      row.append(check,el("span","",`${item.id}: ${item.label}`));
      classes.list.append(row);
    }
    const reset=button("Use Automatic Mapping",()=>{
      setMapping(concept,model,false,null);
      renderDetectors();renderClasses();
    });
    classes.list.append(reset);
  }
  const cancel=button("Cancel",()=>d.close());
  const save=button("Save Mappings",async()=>{
    saving=true;updateSave();cancel.disabled=true;
    const changes=[...pending.values()].map(({concept,detector,classes})=>({concept,detector,classes}));
    try{
      const response=await api.fetchApi("/workflowx_configurator/detailer_x/detector_mappings",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(changes),
      });
      if(!response.ok){
        const message=await response.text();
        let error=message;
        try{error=JSON.parse(message).error||message;}catch{}
        throw new Error(error||`Detector mapping request failed (${response.status}).`);
      }
      metadata.detector_catalog=(await response.json()).detector_catalog;
      d.close();
    }catch(error){
      saving=false;updateSave();cancel.disabled=false;
      status.textContent=error.message||String(error);
    }
  },"dx-primary");
  d.addEventListener("cancel",event=>{if(saving)event.preventDefault();});
  footer.append(cancel,save);
  search.addEventListener("input",renderDetectors);
  renderProcessors();renderDetectors();renderClasses();updateSave();
}
function detectorMappingControl(){
  const control=el("div","dx-section");
  const status=el("div","dx-help");
  status.setAttribute("role","status");
  const refresh=button("Refresh Detector Mappings",async()=>{
    refresh.disabled=true;
    status.textContent="Scanning detector checkpoints...";
    try{
      const response=await api.fetchApi("/workflowx_configurator/detailer_x/refresh_detector_mappings",{method:"POST"});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Unable to refresh detector mappings");
      metadata.assets.ultralytics=result.assets;
      metadata.detector_catalog=result.detector_catalog;
      status.textContent=`Inspected ${result.scanned}, reused ${result.reused}, skipped ${result.failures.length}.`;
      if(result.failures.length){
        const details=el("details");
        details.append(el("summary","","Skipped checkpoints"));
        const failures=el("ul");
        for(const failure of result.failures)failures.append(el("li","",`${failure.id}: ${failure.error}`));
        details.append(failures);
        status.append(details);
      }
    }catch(error){
      status.textContent=error.message||String(error);
    }finally{
      refresh.disabled=false;
    }
  });
  help(refresh,"Scan installed Ultralytics checkpoints for classes and update the region detector choices.");
  control.append(refresh,button("Edit Detector Mappings",detectorMappingEditor),status);
  return control;
}
function nodeSettings(node){
  const state=structuredClone(node._dx.state),entry=structuredClone(state.entry),globalSeed=structuredClone(state.global_seed),globalPrompts=structuredClone(state.global_prompts),shared=structuredClone(state.sam),visible={...state.visible};let resetOrder=false;
  const {d,form,body,footer}=dialog("Node Settings","Node-wide controls are grouped here. Global SAM is the inherited default; each detailer may use its detector directly or define a complete override.");
  const tabs=el("div","dx-tabs"),panel=el("section","dx-tab-panel"),names=[["flow","Flow"],["seed","Seed"],["prompts","Prompts"],["detailers","Detailers"],["sam","SAM"]],buttons={};
  const mappingControl=detectorMappingControl();
  tabs.setAttribute("role","tablist");panel.setAttribute("role","tabpanel");panel.id=`dx-settings-panel-${node.id}`;body.append(tabs,panel);
  function show(name,focus=false){
    node._dx.settingsTab=name;panel.replaceChildren();panel.setAttribute("aria-labelledby",`dx-settings-${name}-${node.id}`);
    for(const [key,b] of Object.entries(buttons)){const selected=key===name;b.setAttribute("aria-selected",String(selected));b.tabIndex=selected?0:-1;}
    if(name==="flow")panel.append(el("p","dx-section-note","Controls what happens when execution reaches DetailerX. Pause and Skip remain persistent toolbar toggles."),field("entry","pause_minutes",entry),field("entry","wait_indefinitely",entry));
    else if(name==="seed")panel.append(el("p","dx-section-note","A global seed overrides local seeds for every seeded processor while retaining each processor's offsets."),field("global_seed","enabled",globalSeed),field("global_seed","mode",globalSeed),field("global_seed","seed",globalSeed));
    else if(name==="prompts")panel.append(el("p","dx-section-note","Enabled, nonblank global prompts are CLIP-encoded once per execution and inserted into every enabled detailer. Disabling them retains the saved text. They do not affect upscalers, finishing processors, or DLSS."),field("global_prompts","enabled",globalPrompts),field("global_prompts","positive",globalPrompts),field("global_prompts","negative",globalPrompts));
    else if(name==="sam"){
      panel.append(el("p","dx-section-note","This is the default inherited by detailers. A detailer gear may choose detector-only masking or override the backend, checkpoint, device and loading preference."));
      for(const key of Object.keys(shared))panel.append(field("sam",key,shared,(changed)=>{if(changed==="backend"){shared.model=samModelFor(shared.backend,shared.model);show("sam");}}));
      const restoreSam=button("Restore SAM Defaults",()=>{Object.assign(shared,structuredClone(metadata.defaults.sam));show("sam");});help(restoreSam,"Restore the shipped shared SAM backend, checkpoint, enabled state, and device preference in this draft. Apply commits the change.");panel.append(restoreSam);
    }else{
      panel.append(el("p","dx-section-note","Visible does not mean enabled. Newly shown processors start off. Hiding a processor disables it while retaining advanced settings and its position."));
      const more=button("Additional Detailers",()=>additionalDetailers(node,state,visible,()=>show("detailers")));help(more,"Choose additional concept-based detailers. Newly added rows appear disabled and retain their place when hidden.");panel.append(more,mappingControl,el("h3","","Visible processors"));
      const list=el("div","dx-processor-list");panel.append(list);
      for(const processor of state.order){
        const row=el("div","dx-processor-row"),visibility=el("label","dx-processor-label"),input=el("input");
        const label=labelFor(state,processor);
        input.type="checkbox";input.checked=Boolean(visible[processor]);
        input.setAttribute("aria-label",`Show ${label}`);
        if(["kandinsky","seedvr2","denoiser"].includes(stageType(state,processor))){
          const tip=stageDescription(state,processor)+" Showing the row leaves it off until you enable it.";
          help(input,tip);help(visibility,tip);
        }
        input.addEventListener("change",()=>visible[processor]=input.checked);
        const add=button("+",()=>{
          const id=duplicatePass(state,processor);
          visible[id]=true;
          show("detailers");
          panel.querySelector(`[data-copy-of="${id}"]`)?.focus();
        });
        add.dataset.copyOf=processor;add.setAttribute("aria-label",`Add another pass of ${label}`);
        help(add,"Add another pass");
        visibility.append(el("span","",label),input);
        row.append(visibility,add);
        if(Object.hasOwn(state.passes||{},processor)){
          const remove=button("−",()=>{
            const index=state.order.indexOf(processor);
            state.order.splice(index,1);
            delete state.passes[processor];
            delete state.visible[processor];
            delete visible[processor];
            const next=state.order[index]??state.order[index-1];
            show("detailers");
            panel.querySelector(`[data-copy-of="${next}"]`)?.focus();
          });
          remove.setAttribute("aria-label",`Remove ${label}`);
          help(remove,`Remove ${label} when you click Apply.`);
          row.append(remove);
        }
        list.append(row);
      }
      const reset=button(resetOrder?"Default order will apply":"Restore Default Order",()=>{resetOrder=true;reset.textContent="Default order will apply";});help(reset,"Restore the default processing order when Apply is clicked. Does not change visibility or execution toggles.");panel.append(reset);
    }
    if(focus)buttons[name]?.focus();
  }
  for(const [name,label] of names){const tab=button(label,()=>show(name));tab.id=`dx-settings-${name}-${node.id}`;tab.setAttribute("role","tab");tab.setAttribute("aria-controls",panel.id);help(tab,`Open ${label} node-wide settings.`);buttons[name]=tab;tabs.append(tab);}
  tabs.addEventListener("keydown",event=>{const index=names.findIndex(([name])=>name===node._dx.settingsTab);let next;if(event.key==="ArrowRight")next=(index+1)%names.length;else if(event.key==="ArrowLeft")next=(index-1+names.length)%names.length;else if(event.key==="Home")next=0;else if(event.key==="End")next=names.length-1;else return;event.preventDefault();show(names[next][0],true);});
  show(names.some(([name])=>name===node._dx.settingsTab)?node._dx.settingsTab:"flow");
  footer.append(button("Cancel",()=>d.close()),button("Apply",()=>{if(!form.reportValidity())return;applyVisibility(state,visible);state.entry=entry;state.global_seed=globalSeed;state.global_prompts=globalPrompts;state.sam=shared;if(resetOrder)state.order=defaultPassOrder(state);node._dx.state=state;persist(node);render(node);d.close();},"dx-primary"));
}
function catalogDetailerSettings(state,concept){
  if(!concept)throw new Error("This catalog detailer is unavailable. Reinstall its detector asset or remove and re-add the detailer.");
  const preferred=structuredClone(concept.detailer_defaults||{}),preferredIds=preferred.class_ids||[];
  const options=concept.models||[];
  const choice=options.find(item=>item.id===preferred.detector&&(item.manual||!preferredIds.length||preferredIds.includes(item.class_id)))||options[0];
  const matches=choice?.manual?options.filter(item=>item.id===choice.id):choice?[choice]:[];
  const classIds=matches.map(item=>item.class_id),classLabels=matches.map(item=>item.class_label);
  return {...structuredClone(metadata.defaults.anything),...structuredClone(state.preset?.values?.anything||state.preset?.values?.hand||{}),
    ...preferred,label:`${concept.label} detailer`,catalog_id:concept.id,catalog_revision:concept.detailer_revision||0,
    detector:choice?.id||"",class_ids:classIds,class_labels:classLabels,
    prompt:concept.prompt,mask_concept:concept.mask_concept,enabled:false};
}
function additionalDetailers(node,state,visible,onApply){
  const catalog=metadata.detector_catalog?.concepts||[],selected=new Set(Object.keys(state.extra_detailers||{}).filter(id=>visible[id])),created={};
  const {d,body,footer}=dialog("Additional Detailers","Select catalogued concepts or create repeatable custom detailers. Newly shown rows start disabled.");
  const customName=el("input");customName.placeholder="Custom detailer name";customName.maxLength=120;customName.setAttribute("aria-label","Custom detailer name");
  const add=button("Create Custom Detailer",()=>{const label=customName.value.trim();if(!label){customName.setCustomValidity("Enter a display name");customName.reportValidity();return;}customName.setCustomValidity("");const id=`detailer:custom:${crypto.randomUUID()}`,copy=structuredClone(state.anything);copy.label=label;copy.catalog_id="custom";copy.enabled=false;created[id]=copy;selected.add(id);customName.value="";draw();});
  help(add,"Create an independent detailer by copying this node's current Anything detailer settings. The new row starts disabled.");
  function choice(id,label,description){const row=el("label","dx-field"),input=el("input");input.type="checkbox";input.checked=selected.has(id);help(input,description);input.addEventListener("change",()=>input.checked?selected.add(id):selected.delete(id));row.append(el("span","",label),input);return row;}
  function draw(){body.replaceChildren(el("h3","","Create custom detailer"),customName,add);const customs=[...Object.entries(state.extra_detailers||{}),...Object.entries(created)].filter(([id])=>id.startsWith("detailer:custom:"));if(customs.length){body.append(el("h3","","Custom detailers"));for(const [id,item] of customs)body.append(choice(id,item.label,"Show this saved custom detailer. Hiding retains its configuration and order."));}for(const group of metadata.detector_catalog?.groups||[]){body.append(el("h3","",group));for(const concept of catalog.filter(c=>c.group===group&&!c.builtin)){const id=`detailer:${concept.id}`;body.append(choice(id,concept.label,`${concept.prompt}${concept.broad?" Broad detections may create large crops.":""}`));}}}
  draw();
  footer.append(button("Cancel",()=>d.close()),button("Apply",()=>{state.extra_detailers??={};Object.assign(state.extra_detailers,created);for(const id of selected){if(!state.extra_detailers[id]){const concept=catalog.find(c=>`detailer:${c.id}`===id);state.extra_detailers[id]=catalogDetailerSettings(state,concept);}if(!state.order.includes(id))state.order.splice(Math.max(0,state.order.findIndex(n=>REALISM.includes(n))),0,id);visible[id]=true;}for(const id of Object.keys(state.extra_detailers))if(!selected.has(id))visible[id]=false;d.close();onApply?.();},"dx-primary"));
}
function dragHandle(node,name,row){
  const x=node._dx,label=labelFor(x.state,name),handle=button("⠿",()=>{},"dx-drag");handle.draggable=true;handle.setAttribute("aria-label",`Move ${label}`);
  help(handle,"Drag to reorder processing. Keyboard: Arrow Up / Arrow Down moves this processor. Hidden positions are retained.");
  const move=target=>{moveVisible(x.state,name,target);persist(node);render(node);x.root.querySelector(`[data-stage="${name}"] .dx-drag`)?.focus();};
  handle.addEventListener("keydown",e=>{if(!["ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();e.stopPropagation();const list=rows(x.state),i=list.indexOf(name)+(e.key==="ArrowUp"?-1:1);if(list[i])move(list[i]);});
  handle.addEventListener("dragstart",e=>{x.dragStage=name;e.dataTransfer.setData("text/plain",name);e.dataTransfer.effectAllowed="move";e.stopPropagation();});
  handle.addEventListener("dragend",()=>{x.dragStage=null;for(const r of x.root.querySelectorAll('[data-drop]'))r.removeAttribute('data-drop');});
  row.addEventListener("dragover",e=>{if(!x.dragStage)return;e.preventDefault();e.stopPropagation();row.setAttribute('data-drop','true');});
  row.addEventListener("dragleave",()=>row.removeAttribute('data-drop'));
  row.addEventListener("drop",e=>{if(!x.dragStage)return;e.preventDefault();e.stopPropagation();const source=x.dragStage;x.dragStage=null;moveVisible(x.state,source,name);persist(node);render(node);});
  return handle;
}
function optionsFor(section,key){if(section==="denoiser"&&key==="apply_to")return ["Whole image","Face","Subject","Background"];if(key==="sampler_name")return metadata.samplers;if(key==="scheduler")return metadata.schedulers;if(section==="grain"&&key==="seed_mode")return ["time","fixed"];if(section==="global_seed"&&key==="mode")return ["fixed","random"];if(section==="sam"&&key==="backend")return ["sam1","sam2.1","sam3.1"];return metadata.choices[key];}
function optionLabel(key,value){
  const labels={
    sam_strategy:{inherit:"Inherit global SAM",detector_only:"Detector only",override:"Override SAM"},
    sam3_mode:{refine_detector:"Refine detector",concept_with_detector:"Hybrid — detector + concept",bbox_controlled:"BBox controlled",concept_only:"Fully text-guided"},
    sam3_constraint:{bounding_box:"Bounding box",detector_mask:"Detector mask",none:"No post-constraint"},
    detector_proposal:{native:"Native — use SEGM shape",bbox:"Bounding box — force rectangle"},
    color_correction:{lab:"LAB",wavelet:"Wavelet",wavelet_adaptive:"Adaptive Wavelet",hsv:"HSV",adain:"AdaIN",none:"None"},
    preset:{0:"Default",1:"Preset #1",2:"Preset #2",3:"Preset #3"},
    model_preset:{Default:"Default — runtime choice",J:"J — softer / less ghosting",K:"K — quality-oriented",L:"L — stronger reconstruction",M:"M — texture-oriented"},
    sam_detection_hint:{"center-1":"center-1 — general default","horizontal-2":"horizontal-2 — wide target","vertical-2":"vertical-2 — tall target","rect-4":"rect-4 — broad coverage","diamond-4":"diamond-4 — interior coverage","mask-area":"mask-area — use SEGM shape","mask-points":"mask-points — combine detections","mask-point-bbox":"mask-point-bbox — small target","none":"none — box only"},
  };
  return labels[key]?.[value]||value;
}
function seedPicker(object, onEdit) {
  const titleFor = () => metadata.seedvr_models?.find(m=>m.id===object.seedvr_model)?.title || object.seedvr_model;
  const tip = helpText("seedvr2","seedvr_model");
  const picker = button(titleFor(), async () => {
    try {
      const response = await api.fetchApi("/workflowx_configurator/detailer_x/seedvr_models");
      if (response.ok) metadata.seedvr_models = await response.json();
    } catch (error) { console.warn("Unable to refresh SeedVR2 inventory",error); }
    searchable("SeedVR2 model",metadata.seedvr_models||[],object.seedvr_model,id=>{
      object.seedvr_model=id;
      picker.textContent=titleFor();
      help(picker,tip+" "+id);
      onEdit?.();
    },tip);
  },"dx-model");
  picker.setAttribute("aria-label","SeedVR2 model");
  return help(picker,tip+" "+object.seedvr_model);
}
function field(section,key,object,onEdit){
  const display=section==="global_prompts"?(key==="enabled"?"Enable Global Prompts":`Global ${title(key)} Prompt`):title(key),row=el("label","dx-field"),caption=el("span","",display);row.append(caption);
  const kind=assetKind(section,key);let control;
  if(key==="seedvr_model")control=seedPicker(object,onEdit);
  else if(kind){
    control=button(object[key],()=>{
      let choices=section==="sam"&&key==="model"&&object.backend==="sam3.1"
        ?(metadata.sam3_checkpoints||[]):metadata.assets[kind];
      const concept=key==="detector"&&object.catalog_id!=="anything"&&object.catalog_id!=="custom"
        ?metadata.detector_catalog?.concepts?.find(item=>item.id===object.catalog_id):null;
      if(concept){
        const ids=new Set(concept.models.map(item=>item.id));
        const overrides=metadata.detector_catalog.overrides?.[concept.id]||{};
        choices=choices.filter(item=>ids.has(item.id)||(item.id===object.detector&&!Object.hasOwn(overrides,item.id)));
      }
      searchable(title(key),choices,object[key],async value=>{
        if(key==="detector"&&(value!==object.detector||concept?.models.some(item=>item.id===value&&item.manual))){
          let classes;
          try{
            if(concept){
              const matches=concept.models.filter(item=>item.id===value);
              classes=(matches[0]?.discovered||matches[0]?.manual?matches:matches.slice(0,1))
                .map(item=>({id:item.class_id,label:item.class_label}));
            }else{
              const model=await detectorInfo(value);
              classes=model?.classes||[];
            }
          }catch(error){
            control.title=error.message||String(error);
            return;
          }
          object.class_ids=classes.map(item=>item.id);
          object.class_labels=classes.map(item=>item.label);
        }
        object[key]=value;
        control.textContent=value;
        onEdit?.(key,value);
      });
    },"dx-model");
  }
  else if(optionsFor(section,key)){control=el("select");for(const v of optionsFor(section,key)){const o=el("option","",optionLabel(key,v));o.value=v;control.append(o);}control.value=object[key];control.addEventListener("change",()=>{object[key]=typeof object[key]==="number"?Number(control.value):control.value;control.setAttribute("aria-description",helpText(section,key,object[key]));});}
  else if(typeof object[key]==="boolean"){control=el("input");control.type="checkbox";control.checked=object[key];control.addEventListener("change",()=>object[key]=control.checked);}
  else if(["blend_strength","restoration_strength","upscale_strength","detail_strength","edge_protection"].includes(key)){
    const slider=el("div","dx-range"),readout=el("output");
    control=el("input");
    const [min,max,step]=metadata.ranges[key];
    Object.assign(control,{type:"range",min,max,step,value:object[key]});
    const updateReadout=()=>{
      const percent=`${control.value}%`;
      readout.textContent=percent;
      control.setAttribute("aria-valuetext",percent);
    };
    control.addEventListener("input",()=>{
      object[key]=Number(control.value);
      updateReadout();
    });
    updateReadout();
    slider.append(control,readout);
    help(control,helpText(section,key,object[key]));
    control.setAttribute("aria-label",display);
    row.append(slider);
    return row;
  }
  else if(typeof object[key]==="number"){control=el("input");control.type="number";const [min,max,step]=metadata.ranges[key]||[0,Number.MAX_SAFE_INTEGER,1];Object.assign(control,{min,max,step,value:object[key],required:true});control.addEventListener("input",()=>{if(control.value!==""&&control.checkValidity())object[key]=Number(control.value);});}
  else {control=el(["prompt","negative_prompt"].includes(key)||section==="global_prompts"?"textarea":"input");control.value=object[key];control.addEventListener("input",()=>object[key]=control.value);}
  help(control,helpText(section,key,object[key])+(kind?` Current asset: ${object[key]}`:""));help(caption,helpText(section,key));
  if(onEdit)for(const event of ["input","change"])control.addEventListener(event,()=>{if(control.checkValidity?.()!==false)onEdit(key,object[key]);});
  control.setAttribute("aria-label",display);row.append(control);return row;
}
function presetGear(node){
  const state=node._dx.state,draft={...structuredClone(state.preset),values:presetValues(state)};
  const baseline=structuredClone(state.preset);
  const {d,form,body,footer}=dialog("Model preset defaults","Save and Apply updates this node and the reusable local library. Other nodes keep their own saved snapshots. Only model-related detailer settings are changed.");
  const name=el("input");name.value=draft.label;name.required=true;name.maxLength=120;name.setAttribute("aria-label","Preset name");help(name,"Name used in the model preset selector. Save As creates an independent preset.");
  const family=el("select");for(const v of ["sdxl","qwen","flux","klein","zimage","krea2","custom"]){const o=el("option","",v);o.value=v;family.append(o);}family.value=draft.family;family.setAttribute("aria-label","Preset family");help(family,"Family used for mismatch warnings. Does not load or modify the connected model.");
  const scope=el("select");for(const v of ["all",...profileStages(state)]){const o=el("option","",v==="all"?"All detailers — edit shared values":labelFor(state,v));o.value=v;scope.append(o);}scope.value="all";scope.setAttribute("aria-label","Edit detailer defaults");help(scope,"All detailers changes only fields you edit. Choose a detailer to view or edit its individual preset values.");
  const fields=el("div"),error=el("p","dx-error");error.setAttribute("role","alert");
  body.append(el("p","dx-help","Preset name"),name,el("p","dx-help","Family"),family,el("p","dx-help","Values to edit"),scope,fields,error);
  function populate(){fields.replaceChildren();const selected=scope.value;const object=selected==="all"?structuredClone(draft.values.face):draft.values[selected];for(const key of PRESET_FIELDS){const row=field("face",key,object,(k,v)=>{if(selected==="all")for(const n of profileStages(state))draft.values[n][k]=v;});if(selected==="all"&&profileStages(state).some(n=>draft.values[n][key]!==object[key]))row.append(el("small","dx-help","Mixed values — editing applies to all"));fields.append(row);}}
  scope.addEventListener("change",populate);populate();
  async function save(asNew){
    if(!form.reportValidity())return;
    const next={...draft,label:name.value.trim(),family:family.value};
    const newItem=asNew||["custom","legacy"].includes(next.id);
    if(newItem)next.id=`user-${crypto.randomUUID()}`;
    const revision=newItem?0:baseline.revision;
    for(const b of footer.children)b.disabled=true;
    try{const response=await api.fetchApi("/workflowx_configurator/detailer_x/presets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({preset:next,expected_revision:revision})});const saved=await response.json();if(!response.ok)throw new Error(saved.error||"Unable to save preset");metadata.presets=[...(metadata.presets||[]).filter(p=>p.id!==saved.id),saved];applyPreset(state,saved);persist(node);render(node);d.close();}
    catch(e){error.textContent=e.message;}finally{for(const b of footer.children)b.disabled=false;}
  }
  const builtin=(metadata.builtins||[]).find(p=>p.id===draft.id);
  footer.append(button(builtin?"Restore Built-in Defaults":"Reset to Saved Baseline",()=>{draft.values=Object.fromEntries(profileStages(state).map(id=>{const values=(builtin||baseline).values;return [id,structuredClone(values[id]||values[stageType(state,id)]||values.anything)];}));draft.family=(builtin||baseline).family;family.value=draft.family;populate();}),button("Cancel",()=>d.close()),button("Save As",()=>save(true)),button("Save and Apply",()=>save(false),"dx-primary"));
}
function maskGear(draft, region, trigger) {
  trigger.focus();
  const {d, form, body, footer} = dialog(`${region} mask settings`);
  d.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    d.close();
  });
  const fields = [
    ["detector_size", "Detector size (px)", 32, 2048, 32, "Sets the size of the preview used to find the region. Try 416 or 512 if 640 misses an area. Your output keeps its original size."],
    ["confidence", "Detection confidence", 0, 1, 0.01, "Lower this to include weaker matches. Raise it if the wrong areas are being selected."],
    ["iou", "Overlap threshold (IoU)", 0, 1, 0.01, "Lower this to remove more overlapping matches. Raise it to keep more of them."],
    ["grow", "Grow/shrink mask (px)", -100, 100, 1, "Use a positive number to extend the effect past the edge. Use a negative number to bring it inward."],
    ["feather", "Feather (px)", 0, undefined, 1, "Increase this to blend the effect gradually at the edges. Zero keeps the edge sharp."],
  ];
  const controls = fields.map(([key, label, min, max, step, description]) => {
    const row = el("label", "dx-field");
    const control = el("input");
    Object.assign(control, {type:"number", min, step, required:true, value:draft.region_masks[region][key]});
    if (max !== undefined) control.max = max;
    help(control, description);
    row.append(help(el("span", "", label), description), control);
    body.append(row);
    return [key, control];
  });
  footer.append(help(button("Cancel", () => d.close()), "Discard the changes made in this mask window."), help(button("Apply", () => {
    if (!form.reportValidity()) return;
    draft.region_masks[region] = Object.fromEntries(controls.map(([key, control]) => [key, control.valueAsNumber]));
    d.close();
  }, "dx-primary"), "Keep these mask settings. Choose Apply in the processor window to save them."));
  controls[0][1].focus();
}

function gear(node,section){
  const kind=stageType(node._dx.state,section),pass=node._dx.state.passes?.[section];
  const source=stage(node._dx.state,section),draft=structuredClone(source),detailer=kind==="denoiser"||isDetailer(node._dx.state,section);
  const label=labelFor(node._dx.state,section),{d,form,body,footer}=dialog(`${label} settings`,kind==="denoiser"?"Refine at the current image size. Choose where to apply changes in Region / Blend.":detailer?"Configure detection, masking and enhancement. Global SAM is the inherited default; this detailer may use detector-only masking or a complete override.":"Changes apply to this processor when you choose Apply.");
  const effectiveBackend=()=>draft.sam_strategy==="detector_only"||draft.sam_strategy==="inherit"&&!node._dx.state.sam.enabled?null:draft.sam_strategy==="override"?draft.sam_override.backend:node._dx.state.sam.backend;
  function samPanel(target){
    const box=el("fieldset"),legend=el("legend","","Masking strategy");box.append(legend,field(kind,"sam_strategy",draft,()=>populate()));
    if(draft.sam_strategy==="inherit")box.append(el("p","dx-help",node._dx.state.sam.enabled?`Using global ${node._dx.state.sam.backend} · ${node._dx.state.sam.model}`:"Global SAM is disabled; this detailer will use its detector mask."));
    else if(draft.sam_strategy==="detector_only")box.append(el("p","dx-help","Use the selected Ultralytics BBOX or SEGM proposal directly; no SAM checkpoint is loaded."));
    else{
      draft.sam_override??=structuredClone(metadata.defaults.anything.sam_override);
      for(const key of Object.keys(draft.sam_override))box.append(field("sam",key,draft.sam_override,(changed)=>{if(changed==="backend"){draft.sam_override.model=samModelFor(draft.sam_override.backend,draft.sam_override.model);populate();}}));
    }
    const backend=effectiveBackend();
    if(backend==="sam3.1"){
      box.append(field(kind,"sam3_mode",draft,()=>populate()));
      if(!["concept_only","bbox_controlled"].includes(draft.sam3_mode))box.append(field(kind,"sam3_constraint",draft));
      if(draft.sam3_mode!=="refine_detector"){
        box.append(field(kind,"mask_concept",draft));
        const useClass=button("Use selected class concept",()=>{const concept=metadata.detector_catalog?.concepts?.find(c=>c.id===draft.catalog_id)?.mask_concept,labels=[...new Set(draft.class_labels||[])].filter(Boolean);draft.mask_concept=concept||labels.join(" or ");populate();});
        useClass.disabled=!(metadata.detector_catalog?.concepts?.find(c=>c.id===draft.catalog_id)?.mask_concept||(draft.class_labels||[]).length);help(useClass,"Replace the draft mask concept with the catalog's canonical concept, or the currently selected detector class label when no catalog mapping exists.");box.append(useClass);
      }
      box.append(field(kind,"sam3_threshold",draft),field(kind,"sam3_refine_iterations",draft));
    }
    target.append(box);
  }
  const detailerInternal=new Set(["enabled","label","catalog_id","catalog_revision","class_labels","sam_strategy","sam_override","mask_concept"]);
  const detailControls=["detail_strength","detail_radius","edge_protection"];
  const detailerKnown=new Set([...DETAILER_GEAR_TABS.flatMap(tab=>tab.keys),"detail_only",...detailControls]);
  function blendGroup(target){
    const normal=field(kind,"blend_strength",draft);
    const group=el("fieldset"),legend=el("legend"),controls=el("div");
    const label="Detail-only blending";
    const description=helpText(kind,"detail_only");
    const enabled=el("input");
    enabled.type="checkbox";
    enabled.setAttribute("role","switch");
    enabled.checked=draft.detail_only;
    const caption=el("label","dx-detail-switch");
    caption.append(enabled,document.createTextNode(" "+label));
    help(caption,description);
    help(enabled,description);
    legend.append(caption);
    for(const key of detailControls)controls.append(field(kind,key,draft));
    const sync=()=>{
      draft.detail_only=enabled.checked;
      normal.style.display=enabled.checked?"none":"";
      controls.hidden=!enabled.checked;
      for(const input of controls.querySelectorAll("input"))input.disabled=!enabled.checked;
    };
    enabled.addEventListener("change",sync);
    sync();
    group.append(legend,el("p","dx-section-note","Keep the original colour and shading while adding fine texture."),controls);
    target.append(normal,group);
  }
  function appendDetailerField(target,key){
    if(!Object.hasOwn(draft,key))return;
    if(key==="blend_strength"){blendGroup(target);return;}
    if(key==="class_ids"){target.append(classSelector(draft));return;}
    target.append(field(kind,key,draft,key==="detector"?()=>populate():undefined));
  }
  function detailerEditor(){
    const groups = kind==="denoiser" ? DETAILER_GEAR_TABS.filter(tab=>tab.id!=="sam").map(tab=>
      tab.id==="region" ? {...tab,label:"Region / Blend"} : tab) : DETAILER_GEAR_TABS;
    const tabs=el("div","dx-tabs"),panel=el("section","dx-tab-panel"),buttons={};
    const safe=String(section).replace(/[^a-z0-9_-]/gi,"-");tabs.setAttribute("role","tablist");tabs.setAttribute("aria-label",`${label} setting groups`);
    panel.id=`dx-detailer-panel-${safe}-${node.id}`;panel.setAttribute("role","tabpanel");
    node._dx.detailerSettingsTabs??={};
    function show(id,focus=false){
      const selected=groups.some(tab=>tab.id===id)?id:kind==="denoiser"?"region":"prompt";node._dx.detailerSettingsTabs[section]=selected;
      for(const tab of groups){const active=tab.id===selected;buttons[tab.id].setAttribute("aria-selected",String(active));buttons[tab.id].tabIndex=active?0:-1;}
      panel.replaceChildren();panel.setAttribute("aria-labelledby",buttons[selected].id);
      if(selected==="prompt"&&Number(draft.cfg)===1)panel.append(el("p","dx-section-note","CFG is 1, so positive conditioning remains active but all incoming and local negative conditioning is currently ignored by sampling."));
      if(selected==="sampling"&&node._dx.state.global_seed?.enabled&&Object.hasOwn(draft,"seed"))panel.append(el("p","dx-section-note",`Global seed override is active (${node._dx.state.global_seed.mode}). Local seed values are retained but are not currently used.`));
      if(selected==="sam")samPanel(panel);
      if(selected==="region" && kind==="denoiser"){
        regionSelector(panel,()=>show("region"));
        blendGroup(panel);
        if(draft.apply_to!=="Whole image"){
          appendDetailerField(panel,"noise_mask");
          appendDetailerField(panel,"noise_mask_feather");
        }
        appendDetailerField(panel,"tiled_encode");
        appendDetailerField(panel,"tiled_decode");
        if(focus)buttons[selected].focus();
        return;
      }
      const definition=groups.find(tab=>tab.id===selected);for(const key of definition.keys)appendDetailerField(panel,key);
      if(selected==="region"){
        const extra=Object.keys(draft).filter(key=>!detailerKnown.has(key)&&!detailerInternal.has(key)&&!key.startsWith("sam3_"));
        if(extra.length){const box=el("fieldset"),legend=el("legend","","Additional");box.append(legend);for(const key of extra)appendDetailerField(box,key);panel.append(box);}
      }
      if(focus)buttons[selected].focus();
    }
    for(const tab of groups){const control=button(tab.label,()=>show(tab.id));control.id=`dx-detailer-tab-${safe}-${tab.id}-${node.id}`;control.setAttribute("role","tab");control.setAttribute("aria-controls",panel.id);buttons[tab.id]=control;tabs.append(control);}
    tabs.addEventListener("keydown",event=>{const current=node._dx.detailerSettingsTabs[section],index=groups.findIndex(tab=>tab.id===current);let next;if(event.key==="ArrowRight")next=(index+1)%groups.length;else if(event.key==="ArrowLeft")next=(index-1+groups.length)%groups.length;else if(event.key==="Home")next=0;else if(event.key==="End")next=groups.length-1;else return;event.preventDefault();show(groups[next].id,true);});
    body.append(tabs,panel);show(node._dx.detailerSettingsTabs[section]);
  }
  function populate(){body.replaceChildren();if(detailer){detailerEditor();return;}if(node._dx.state.global_seed?.enabled&&Object.hasOwn(draft,"seed"))body.append(el("p","dx-help",`Global seed override is active (${node._dx.state.global_seed.mode}). Local seed values are retained but are not currently used.`));for(const key of Object.keys(draft)){if(key==="apply_to"||key==="region_masks"||key==="enabled"||key==="label"||key==="catalog_id"||key==="class_labels"||key==="sam_strategy"||key==="sam_override"||key.startsWith("sam3_")||key==="mask_concept"||(kind==="dlss5"&&(key==="detail"||key==="color")))continue;if(kind==="dlss5"&&key==="enable_dlaa_reconstruction"&&!String(draft.upscaling_mode).startsWith("1x"))continue;if(key==="class_ids"){body.append(classSelector(draft));continue;}const refresh=kind==="dlss5"&&["upscaling_mode","enable_dlaa_reconstruction"].includes(key)?()=>populate():key==="detector"?()=>populate():undefined;const row=field(kind,key,draft,refresh);if(kind==="dlss5"&&key==="model_preset"&&String(draft.upscaling_mode).startsWith("1x")&&!draft.enable_dlaa_reconstruction){const control=row.querySelector("select,button,input");if(control)control.disabled=true;row.append(el("small","dx-help","Retained but inactive while 1x DLAA reconstruction is disabled."));}body.append(row);}if(kind==="dlss5"){const composite=el("fieldset"),legend=el("legend","","Post-composite");composite.append(legend,el("p","dx-section-note","These controls blend the completed DLSS result with the source after neural rendering. They are not additional DLSS model parameters."),field(kind,"detail",draft),field(kind,"color",draft));body.append(composite);}
    if(kind==="temperature"){
      const presets=[[2000,"Candlelight"],[2700,"Warm Bulb"],[3200,"Tungsten"],[4000,"Warm White"],[5000,"Daylight"],[5500,"Flash"],[6500,"Neutral"],[7500,"Cloudy"],[9000,"Shade"]];
      const selector=el("select");selector.setAttribute("aria-label","Source temperature preset");
      for(const [v,label] of [...presets,["custom","Custom"]]){const o=el("option","",v==="custom"?label:`${v} K — ${label}`);o.value=v;selector.append(o);}
      selector.value=presets.some(([v])=>v===draft.kelvin)?String(draft.kelvin):"custom";
      help(selector,"Correct the source lighting toward neutral daylight. Lower source Kelvin cools the image. Custom allows 2000–12000 K; 6500 K is neutral. Not automatic white balance or tint correction.");
      const numeric=body.querySelector('input');selector.addEventListener('change',()=>{if(selector.value!=="custom"){draft.kelvin=Number(selector.value);numeric.value=draft.kelvin;}numeric.focus();});
      numeric.addEventListener('input',()=>selector.value='custom');body.prepend(selector);
    }
    if(REALISM.includes(kind))regionSelector(body);
  }
  function regionSelector(target, onChange){
      const fieldRow = field(kind, "apply_to", draft);
      const select = fieldRow.querySelector("select");
      select.setAttribute("aria-label", "Apply to");
      const regionTip = kind==="denoiser" ? "Whole image uses no mask. Face selects all detected faces. Subject selects people. Background selects the area around them." : "Choose which part of the image receives this effect. Background selects the area outside detected people.";
      help(select, regionTip);
      help(fieldRow.firstElementChild, regionTip);
      // Keep the gear outside the select's label so both are independent controls.
      const row = el("div", "dx-field");
      const controls = el("div", "dx-region-controls");
      const maskButton = button("\u2699", () => maskGear(draft, draft.apply_to, maskButton), "dx-gear");
      const updateGear = () => {
        maskButton.disabled = draft.apply_to === "Whole image";
        const label = maskButton.disabled ? "Mask settings" : `${draft.apply_to} mask settings`;
        maskButton.setAttribute("aria-label", label);
        help(maskButton, maskButton.disabled ? "Choose a region to adjust the mask." : `Adjust how the ${draft.apply_to.toLowerCase()} is selected and soften or move its edges.`);
      };
      select.addEventListener("change", updateGear);
      updateGear();
      controls.append(select, maskButton);
      row.append(fieldRow.firstElementChild, controls);
      if(onChange)select.addEventListener("change",onChange);
      target.append(row);
  }
  populate();
  if(kind==="neural_grain"){
    const note=el("div","dx-citation","Neural Film Grain Rendering — Gwilherm Lesné, Yann Gousseau, Saïd Ladjal, Alasdair Newson. ");
    for(const [label,url] of [["Paper","https://doi.org/10.1111/cgf.70076"],["Project repository","https://github.com/Gwilherm-LESNE/Neural_Film_Grain_Rendering"]]){const a=el("a","",label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";note.append(a,document.createTextNode(" · "));}footer.append(note);
  }
  const hide=button("Hide processor",()=>{const saved=stage(node._dx.state,section);saved.enabled=false;node._dx.state.visible[section]=false;persist(node);render(node);d.close();});help(hide,"Disable and hide this processor without applying dialog drafts. Its saved settings and processing-order position are retained.");footer.append(hide);
  if(pass||section.startsWith("detailer:custom:")){
    const remove=button(pass?"Delete pass":"Delete custom",()=>{if(!confirm(`Delete ${label}? Its saved settings will be permanently removed.`))return;if(pass)delete node._dx.state.passes[section];else delete node._dx.state.extra_detailers[section];delete node._dx.state.visible[section];node._dx.state.order=node._dx.state.order.filter(name=>name!==section);node._dx.state.cache_epoch=(node._dx.state.cache_epoch||0)+1;persist(node);render(node);d.close();});help(remove,"Permanently delete this custom detailer after confirmation. Other processors are unaffected.");footer.append(remove);
  }
  footer.append(button("Restore workflow defaults",()=>{try{const enabled=draft.enabled;let restored;if(pass && pass.origin.startsWith("detailer:") && !pass.origin.startsWith("detailer:custom:")){restored=catalogDetailerSettings(node._dx.state,metadata.detector_catalog?.concepts?.find(c=>`detailer:${c.id}`===pass.origin));}else if((pass?.origin??section).startsWith("detailer:custom:")){const identity=Object.fromEntries(["label","catalog_id","detector","class_ids","class_labels","prompt","prompt_mode","negative_prompt","negative_prompt_mode","mask_concept"].map(key=>[key,structuredClone(draft[key])]));restored={...structuredClone(metadata.defaults.anything),...identity};}else if(section.startsWith("detailer:")){const concept=metadata.detector_catalog?.concepts?.find(item=>`detailer:${item.id}`===section);restored=catalogDetailerSettings(node._dx.state,concept);}else restored=structuredClone(metadata.defaults[kind]);Object.assign(draft,restored,{enabled});populate();}catch(error){report(node,error);}}),button("Cancel",()=>d.close()),button("Apply",()=>{if(!form.reportValidity())return;if(pass)pass.settings=draft;else if(section.startsWith("detailer:"))node._dx.state.extra_detailers[section]=draft;else node._dx.state[section]=draft;persist(node);render(node);d.close();},"dx-primary"));
}
function classSelector(draft){const row=el("div","dx-field"),wrap=el("div"),model=metadata.detector_catalog?.models?.find(m=>m.id===draft.detector),classes=model?.classes||[];row.append(el("span","","Detector classes"));for(const item of classes){const label=el("label",""),input=el("input");input.type="checkbox";input.checked=(draft.class_ids||[]).includes(item.id);input.addEventListener("change",()=>{const chosen=new Set(draft.class_ids||[]);input.checked?chosen.add(item.id):chosen.delete(item.id);draft.class_ids=[...chosen];draft.class_labels=draft.class_ids.map(id=>classes.find(c=>c.id===id)?.label||String(id));});label.append(input,document.createTextNode(` ${item.id}: ${item.label}`));wrap.append(label,el("br"));}if(!classes.length)wrap.append(el("small","dx-help","No class metadata is available. The detector will use all returned classes."));row.append(wrap);return row;}
function toggle(state,key,callback,label,description){const b=button(state[key]?"✓":"",()=>{state[key]=!state[key];callback();},"dx-toggle");help(b,description);b.setAttribute("role","switch");b.setAttribute("aria-checked",String(state[key]));b.setAttribute("aria-label",label);return b;}
function render(node){
  const x=node._dx;if(!x)return;const {root,state}=x;root.replaceChildren();x.refineButtons=[];
  renderEntry(node);
  const presetRow=el("div","dx-row dx-preset");presetRow.append(el("span","dx-label","Model preset"));
  x.presetButton=button(presetLabel(state),async()=>{
    try{const response=await api.fetchApi("/workflowx_configurator/detailer_x/config");if(!response.ok)throw new Error("Unable to refresh preset library");const latest=await response.json();metadata.presets=latest.presets||metadata.presets;metadata.preset_error=latest.preset_error;
      if(metadata.preset_error)throw new Error(metadata.preset_error);
      const options=[...(metadata.presets||[]),{id:"custom",label:"Custom — copy current settings"}];
      searchable("Model preset",options,state.preset.id,id=>{const selected=id==="custom"?customPreset(state):options.find(p=>p.id===id);applyPreset(state,selected);persist(node);render(node);},helpText("node","preset"));
    }catch(e){report(node,e);}
  },"dx-model");help(x.presetButton,`${helpText("node","preset")} Selected: ${presetLabel(state)}`);x.presetButton.setAttribute("aria-label","Model preset");
  const pg=button("⚙",()=>presetGear(node),"dx-gear");help(pg,"Edit model preset defaults, save a new preset, or restore its original defaults.");pg.setAttribute("aria-label","Model preset settings");presetRow.append(x.presetButton,pg);root.append(presetRow);
  for(const name of rows(state)){
    const s=stage(state,name),label=labelFor(state,name),row=el("div",`dx-row${!s.enabled?" dx-off":""}`);
    row.setAttribute("data-stage",name);if(x.progress?.stage===name)row.setAttribute("data-run-state",x.progress.state);
    const description=stageDescription(state,name);
    row.append(dragHandle(node,name,row),toggle(s,"enabled",()=>{persist(node);render(node);},`${label} enabled`,description));
    row.append(help(el("span","dx-label",label),description));
    if(stageType(state,name)==="upscaler"){
      const b=button(s.model.split("/").at(-1),()=>searchable("Upscale model",metadata.assets.upscale_models,s.model,v=>{s.model=v;persist(node);render(node);}),"dx-model");help(b,`${helpText(name,"model")} Current: ${s.model}`);row.append(b);
    }else if(stageType(state,name)==="seedvr2"){
      row.append(seedPicker(s,()=>{persist(node);render(node);}));
    }else if(stageType(state,name)==="kandinsky"){
      const wrap=el("label","dx-number"),input=el("input");
      Object.assign(input,{type:"number",min:0,max:8,step:1,value:s.creativity,required:true});
      input.setAttribute("aria-label",label+" creativity");
      help(input,helpText("kandinsky","creativity"));
      input.addEventListener("input",()=>{if(input.checkValidity()){s.creativity=Number(input.value);persist(node);}});
      input.addEventListener("change",()=>{input.value=s.creativity;});
      wrap.append(help(el("span","","Creativity"),helpText("kandinsky","creativity")),input);row.append(wrap);
    }else if(stageType(state,name)==="denoiser"||isDetailer(state,name)){
      const wrap=el("label","dx-number"),input=el("input");input.type="number";Object.assign(input,{min:0,max:1,step:0.01,value:s.denoise});help(input,helpText(stageType(state,name),"denoise"));input.setAttribute("aria-label",`${label} denoise`);input.addEventListener("input",()=>{if(input.checkValidity()&&input.value!==""){s.denoise=Number(input.value);persist(node);}});input.addEventListener("change",()=>{if(!input.checkValidity()||input.value==="")input.value=s.denoise;});wrap.append(el("span","","Denoise"),input);row.append(wrap);
    }else if(stageType(state,name)==="dlss5"){
      const b=button(s.upscaling_mode,()=>searchable("DLSS5 upscaling mode",metadata.choices.upscaling_mode.map(v=>({id:v,label:v})),s.upscaling_mode,v=>{s.upscaling_mode=v;persist(node);render(node);}),"dx-model");help(b,helpText(name,"upscaling_mode"));row.append(b);
    }else row.append(el("span"));
    const refine=button("▶",()=>selectiveMenu(node,name,refine),"dx-refine");help(refine,`Choose how to run only ${label}: use the original input, reuse its previous output mask when available, or remask the latest output. Other DetailerX processors do not run. If no input is retained, Original evaluates only the connected ancestors required to supply the image.`);refine.setAttribute("aria-label",`Selectively refine with ${label}`);x.refineButtons.push(refine);row.append(refine);
    if(name!=="realism"){const b=button("⚙",()=>gear(node,name),"dx-gear");help(b,stageType(state,name)==="kandinsky"?"Adjust texture, strength and output size. Use 1× to keep the current dimensions.":stageType(state,name)==="seedvr2"?"Choose a model, set the output size and adjust strength, color and noise.":`${label} advanced settings. Changes apply to this node only.`);b.setAttribute("aria-label",`${label} advanced settings`);row.append(b);}else row.append(el("span"));
    root.append(row);
  }
  const footer=el("div","dx-footer");x.status=el("span","dx-status",x.message||"Ready · final image + processor preview bundle");x.status.setAttribute("role","status");footer.append(x.status,help(button("Clear cache",()=>{state.cache_epoch=(state.cache_epoch||0)+1;persist(node);x.message="Fresh processing on next queue";render(node);}),"Invalidate this node's cached stages on the next queue, including realized time-based grain. Does not affect other nodes."));root.append(footer);
  updateStatus(node);updateRefineButtons(node);fit(node);
}
function setup(node){
  const widget=node.widgets?.find(w=>w.name==="settings");if(!widget)return;
  widget.type="converted-widget";widget.computeSize=()=>[0,-4];if(widget.inputEl)widget.inputEl.style.display="none";
  const root=el("div","dx-root");
  for(const event of ["pointerdown","keydown","wheel"])root.addEventListener(event,e=>e.stopPropagation());
  node._dx={root,widget,state:restore(node.properties?.detailer_x??widget.value,metadata.defaults,metadata.detector_catalog?.concepts)};
  // The native STRING widget may serialize its original textarea, not .value.
  // Both workflow serialization and API submission must use our single state.
  widget.serializeValue=()=>metadata.entry_controls?JSON.stringify({...node._dx.state,_control:{owner:entryOwner(node)}}):serialize(node._dx.state);
  const dom=node.addDOMWidget("detailer_x_controls","DetailerX",root,{serialize:false,hideOnZoom:false,margin:0,getMinHeight:()=>bodyHeight(node._dx.state),getMaxHeight:()=>bodyHeight(node._dx.state)});
  dom.computeSize=()=>[MIN_WIDTH,bodyHeight(node._dx.state)];dom.options.serialize=false;
  node.resizable=true;
  node.serialize_widgets=true;instances.add(node);render(node);
  if(typeof window!=="undefined")setTimeout(()=>{if(instances.has(node))void pollEntry(node);},0);
}
function reconcileNodeOutputs(node){
  const migration=reconcileOutputSlots(node.outputs);
  node.outputs=migration.outputs;
  // Old workflows serialized links for the removed cumulative sockets. They
  // cannot be remapped to the new structured history, so remove them after
  // graph configuration has finished and leave final_image ready to rewire.
  if(migration.staleLinks.length||migration.keptLinks.length)setTimeout(()=>{
    for(const {id,slot} of migration.keptLinks){const links=node.graph?.links,link=links?.get?.(id)??links?.[id];if(link){link.origin_id=node.id;link.origin_slot=slot;}}
    for(const id of migration.staleLinks)node.graph?.removeLink?.(id);
    node.setDirtyCanvas?.(true,true);
  },0);
}

app.registerExtension({
  name:"workflowx.detailer_x",
  async beforeRegisterNodeDef(nodeType,nodeData){
    if(nodeData.name!==TYPE)return;
    if(!document.getElementById("workflowx-detailer-style")){const style=el("style");style.id="workflowx-detailer-style";style.textContent=STYLE;document.head.append(style);}
    const response=await api.fetchApi("/workflowx_configurator/detailer_x/config");if(!response.ok)throw new Error("DetailerX configuration could not be loaded");metadata=await response.json();
    const created=nodeType.prototype.onNodeCreated;nodeType.prototype.onNodeCreated=function(){created?.apply(this,arguments);reconcileNodeOutputs(this);setup(this);};
    const configured=nodeType.prototype.onConfigure;nodeType.prototype.onConfigure=function(info){const result=configured?.apply(this,arguments);reconcileNodeOutputs(this);if(this._dx){try{const index=this.widgets.indexOf(this._dx.widget);this._dx.state=restore(info?.properties?.detailer_x??info?.widgets_values?.[index]??this._dx.widget.value,metadata.defaults,metadata.detector_catalog?.concepts);this._dx.widget.value=serialize(this._dx.state);render(this);}catch(e){report(this,e);}}return result;};
    const restoreCompact=nodeType.prototype.onConfigure;nodeType.prototype.onConfigure=function(info){const result=restoreCompact?.apply(this,arguments);const layout=info?.properties?.detailer_x_compact_entry;if(this._dx&&layout!==3&&Array.isArray(info?.size)){const min=minimumSize(this._dx.state,Math.max(this.inputs?.length||0,this.outputs?.length||0));const reduction=(layout===2?0:layout?36:186)+6*(rows(this._dx.state).length+1);this.setSize([Math.max(min[0],this.size[0]),Math.max(min[1],info.size[1]-reduction)]);}return result;};
    const serialized=nodeType.prototype.onSerialize;nodeType.prototype.onSerialize=function(info){serialized?.apply(this,arguments);if(this._dx){info.widgets_values??=[];info.widgets_values[this.widgets.indexOf(this._dx.widget)]=serialize(this._dx.state);info.properties??={};info.properties.detailer_x_compact_entry=3;info.properties.detailer_x=JSON.parse(serialize(this._dx.state));}};
    const resized=nodeType.prototype.onResize;nodeType.prototype.onResize=function(size){resized?.apply(this,arguments);if(this._dx){const min=minimumSize(this._dx.state,Math.max(this.inputs?.length||0,this.outputs?.length||0));size[0]=Math.max(min[0],size[0]);size[1]=Math.max(min[1],size[1]);}};
    const removed=nodeType.prototype.onRemoved;nodeType.prototype.onRemoved=function(){instances.delete(this);this._dx?.root.remove();removed?.apply(this,arguments);};
  },
});
// Countdown is display-only. Only backend events/commands can release the gate.
if(typeof window!=="undefined")window.setInterval(()=>{
  if(!metadata?.entry_controls)return;
  for(const node of instances)if(node._dx.entry?.state==="paused")updateEntry(node);
},1000);
function recoverEntries(){for(const node of instances)void pollEntry(node);}
api.addEventListener("reconnected",recoverEntries);
api.addEventListener("execution_start",recoverEntries);
// Completion is announced before the queue releases the job. Recover availability
// once afterward so retained-input Rerun becomes available without continuous polling.
api.addEventListener("execution_success",()=>setTimeout(recoverEntries,300));
api.addEventListener("execution_interrupted",()=>setTimeout(recoverEntries,300));
api.addEventListener("reconnecting",()=>{
  for(const node of instances){node._dx.entryConnectionError="Connection lost — reconnecting";updateEntry(node);}
});
api.addEventListener("workflowx.detailer_x.entry",event=>{
  for(const node of instances){
    if(event.detail?.owner&&entryOwners(node).includes(event.detail.owner)){
      node._dx.entryEventVersion=(node._dx.entryEventVersion||0)+1;
      acceptEntry(node,event.detail);
    }
  }
});
api.addEventListener("workflowx.detailer_x.progress",event=>{
  for(const node of instances){
    if(String(node.id)!==event.detail.node||!node._dx)continue;
    const x=node._dx,data=event.detail;
    acceptProgress(node,data);
    for(const row of x.root.querySelectorAll?.("[data-stage]")||[]){
      const stage=row.getAttribute("data-stage");
      const active=stage===data.stage;
      row.setAttribute("data-run-state",active?data.state:"");
    }
  }
});
