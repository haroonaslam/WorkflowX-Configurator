export const OUTPUT_DETAILERS = ["face", "breast", "pussy", "hand", "foot"];
export const DETAILERS = [...OUTPUT_DETAILERS,"hair","anything"];
export {helpText} from "./detailer_x_help.mjs?v=23";
export const LEGACY_REALISM = ["brightness", "grain", "hsv", "levels", "sharpen"];
const RESTORATION_PASSES = ["deband_esrgan","fs_lf_smoother","fs_edge_blend"];
export const ADVANCED = [...RESTORATION_PASSES,"rgb","gamma","highlights_shadows","color_balance","temperature","lens","pixel_perturb","neural_grain","lut","camera","compression"];
export const REALISM = [...LEGACY_REALISM.slice(0, -1), ...RESTORATION_PASSES, "sharpen",
  ...ADVANCED.filter(kind => !RESTORATION_PASSES.includes(kind))];
const SR = ["kandinsky","seedvr2"];
export const ORDER = ["upscaler",...SR,...DETAILERS,"denoiser",...REALISM,"dlss5"];
export const MIN_WIDTH = 520;
export const DETAILERX_OUTPUTS = [
  {name:"final_image",type:"IMAGE"},
  {name:"processor_images",type:"DETAILERX_PROCESSOR_IMAGES"},
  {name:"detailer_masks",type:"DETAILERX_MASKS"},
];
export function reconcileOutputSlots(outputs=[]){
  const source=Array.isArray(outputs)?outputs:[];
  const keep=new Set(DETAILERX_OUTPUTS.map(item=>item.name));
  const staleLinks=source.filter(item=>!keep.has(item?.name)).flatMap(item=>Array.isArray(item?.links)?item.links:[]);
  const canonical=DETAILERX_OUTPUTS.map(definition=>{
    const existing=source.find(item=>item?.name===definition.name);
    return {...(existing||{}),...definition,links:Array.isArray(existing?.links)?[...existing.links]:[]};
  });
  const keptLinks=canonical.flatMap((item,slot)=>(item.links||[]).map(id=>({id,slot})));
  return {outputs:canonical,staleLinks,keptLinks};
}
export const PRESET_FIELDS = ["steps","cfg","guidance_mode","guidance","sampler_name","scheduler","guide_size","guide_size_for","max_size","cycle"];
export const DETAILER_GEAR_TABS = [
  {id:"prompt",label:"Prompt",keys:["prompt_mode","prompt","negative_prompt_mode","negative_prompt","guidance_mode","guidance"]},
  {id:"sampling",label:"Sampling",keys:["seed","seed_mode","steps","cfg","sampler_name","scheduler","denoise","cycle"]},
  {id:"region",label:"Region / Inpaint",keys:["guide_size","guide_size_for","max_size","detector","class_ids","bbox_threshold","bbox_dilation","bbox_crop_factor","detector_proposal","drop_size","feather","blend_strength","noise_mask","force_inpaint","inpaint_model","noise_mask_feather","tiled_encode","tiled_decode"]},
  {id:"sam",label:"SAM",keys:["sam_detection_hint","sam_dilation","sam_threshold","sam_bbox_expansion","sam_mask_hint_threshold","sam_mask_hint_use_negative"]},
];
export function stageType(state,name) {
  return state.passes?.[name]?.type ?? (name.startsWith("detailer:") ? "anything" : name);
}
export function duplicatePass(state,source) {
  const parent=state.passes?.[source], origin=parent?.origin??source;
  const baseLabel=parent?parent.label.replace(/ \d+$/,""):labelFor(state,source);
  const labels=new Set(Object.values(state.passes||{}).map(pass=>pass.label));
  let number=2;
  while(labels.has(`${baseLabel} ${number}`)) number++;
  const id=`pass:${crypto.randomUUID()}`;
  const settings=structuredClone(stage(state,source));
  settings.enabled=false;
  state.passes??={};
  state.passes[id]={type:stageType(state,source),origin,label:`${baseLabel} ${number}`,settings};
  state.order.splice(state.order.indexOf(source)+1,0,id);
  state.visible[id]=true;
  return id;
}
export function defaultPassOrder(state) {
  const originals=["upscaler",...SR,...DETAILERS,...Object.keys(state.extra_detailers||{}),"denoiser",...REALISM,"dlss5"];
  const ordered=originals.filter(name=>state.order.includes(name)).flatMap(name=>[name,...state.order.filter(id=>state.passes?.[id]?.origin===name)]);
  return [...ordered,...state.order.filter(id=>!ordered.includes(id))];
}
export function detailerNames(state) { return [...DETAILERS,...Object.keys(state?.extra_detailers||{}),...Object.keys(state.passes||{}).filter(id=>isDetailer(state,id))]; }
export function isDetailer(state,name) { return DETAILERS.includes(stageType(state,name)); }
export function stage(state,name) { return state.passes?.[name]?.settings ?? (name.startsWith("detailer:")?state.extra_detailers?.[name]:state[name]); }
export function labelFor(state,name) { return state.passes?.[name]?.label||stage(state,name)?.label||LABELS[name]||name.replace(/^detailer:/,"").replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase())+" detailer"; }
export function profileStages(state) {
  return [...DETAILERS,...Object.keys(state.passes||{}).filter(id=>isDetailer(state,id))];
}
export function presetValues(state) {
  return Object.fromEntries(profileStages(state).map(id=>{
    const settings=stage(state,id);
    const fields=PRESET_FIELDS.filter(key=>settings?.[key]!==undefined);
    return [id,Object.fromEntries(fields.map(key=>[key,structuredClone(settings[key])]))];
  }));
}
function profileForStage(state,preset,id) {
  const values=preset?.values||{};
  return values[id]||values[stageType(state,id)]||values.anything||values.hand||values.face;
}
export function modified(state) {
  return profileStages(state).some(id=>{
    const expected=profileForStage(state,state.preset,id);
    return PRESET_FIELDS.some(key=>stage(state,id)?.[key]!==expected?.[key]);
  });
}
export function applyPreset(state,preset) {
  state.preset=structuredClone(preset);
  for(const id of detailerNames(state)){
    const target=stage(state,id),values=profileForStage(state,preset,id);
    if(target&&values)for(const key of PRESET_FIELDS)if(values[key]!==undefined)target[key]=structuredClone(values[key]);
  }
  return state;
}
export function customPreset(state) { return {id:"custom",label:"Custom",family:"custom",revision:1,values:presetValues(state)}; }
export const LABELS = {upscaler:"Upscaler", kandinsky:"Kandinsky ImageSR", seedvr2:"SeedVR2", face:"Face detailer", breast:"Breast detailer", pussy:"Pussy detailer", hand:"Hand detailer", foot:"Foot detailer",hair:"Hair detailer",anything:"Anything detailer",denoiser:"Image Denoiser", realism:"Realism helpers", brightness:"Brightness / Contrast", grain:"Grain", hsv:"HSV", levels:"Levels", sharpen:"Lucy Sharpen", dlss5:"DLSS5"};
Object.assign(LABELS,{deband_esrgan:"Deband ESRGAN",fs_lf_smoother:"FS LF Smoother",fs_edge_blend:"FS Edge-Centered Blend",rgb:"RGB",gamma:"Gamma",highlights_shadows:"Highlights / Shadows",color_balance:"Color Balance",temperature:"Kelvin White Balance",lens:"Lens Optic Axis",pixel_perturb:"Pixel Perturb",neural_grain:"Neural Grain",lut:"LUT",camera:"Camera Simulator",compression:"Multi-Compression"});
const STAGE_DESCRIPTIONS = {
  face: "Finds faces and redraws those regions to refine facial features.",
  breast: "Finds breasts and redraws those regions to refine their shape and detail.",
  pussy: "Finds the vulva and redraws that region to refine its detail.",
  hand: "Finds hands and redraws those regions to refine fingers and hand detail.",
  foot: "Finds feet and redraws those regions to refine toes and foot detail.",
  hair: "Finds hair and redraws that region to refine strands and texture.",
  denoiser: "Refine the whole image at its current size, or limit changes to faces, people or the background.",
  anything: "Finds the regions targeted by your detector or mask settings and redraws their details.",
  kandinsky: "Bring out skin and hair texture at the same size or enlarge the image. Missing weights download on the first active run.",
  seedvr2: "Restore each photo separately. Pick 7B Sharp for detail or 3B to save memory. Only missing weights download on first use.",
  upscaler: "Enlarges the image with the selected upscale model.",
  brightness: "Adjusts overall brightness, contrast, and color intensity.",
  grain: "Adds a grain texture across the image.",
  hsv: "Shifts colors and adjusts their intensity and brightness.",
  levels: "Adjusts how dark the shadows are, how bright the highlights are, and how light or dark the midtones look.",
  sharpen: "Makes edges and fine textures look sharper.",
  deband_esrgan: "Reduces banding with a restoration model and keeps the input dimensions.",
  fs_lf_smoother: "Smooths broad luminance transitions while retaining fine detail.",
  fs_edge_blend: "Softens both sides of a detected tonal transition while retaining fine texture.",
  rgb: "Adds or removes red, green, or blue across the image.",
  highlights_shadows: "Lift dark areas and reduce bright areas independently.",
  gamma: "Lightens or darkens the midtones while keeping pure black and white fixed.",
  color_balance: "Shifts the color of the shadows, midtones, or highlights.",
  temperature: "Corrects a warm or cool color cast based on the lighting temperature you choose.",
  lens: "Warps and softens the image toward the edges to mimic a camera lens.",
  pixel_perturb: "Adds small random color changes to individual pixels for a fine noise texture.",
  neural_grain: "Adds film-like grain using a trained grain model.",
  lut: "Applies the colors and tones of a selected look-up table to the image.",
  camera: "Simulates camera artifacts such as sensor noise, color fringes, and darkened corners.",
  compression: "Repeatedly JPEG-compresses the image to mimic the quality loss of a file saved several times.",
  dlss5: "Uses NVIDIA neural rendering to refine the image at its current size or upscale it.",
};

export function stageDescription(state, name) {
  if(state.passes?.[name]) return STAGE_DESCRIPTIONS[stageType(state,name)];
  if (!name.startsWith("detailer:")) return STAGE_DESCRIPTIONS[name];
  if (name.startsWith("detailer:custom:")) return STAGE_DESCRIPTIONS.anything;
  const target = labelFor(state, name).replace(/ detailer$/i, "");
  return `Finds regions matching “${target}” and redraws their details.`;
}

export function applyVisibility(state,visible){
  for(const name of state.order){
    if(!visible[name]||!state.visible[name]){const target=stage(state,name);if(target)target.enabled=false;}
  }
  state.visible={...visible};
}
export function moveVisible(state,name,target){
  const visible=rows(state),from=visible.indexOf(name),to=visible.indexOf(target);
  if(from<0||to<0||from===to)return;
  visible.splice(from,1);visible.splice(to,0,name);
  let i=0;state.order=state.order.map(n=>state.visible[n]?visible[i++]:n);
}
function signedTones(saved) {
  const {shadow_lift, highlight_reduction, ...settings} = saved || {};
  settings.shadows ??= shadow_lift ?? 0;
  settings.highlights ??= highlight_reduction ? -highlight_reduction : 0;
  return settings;
}

export function restore(value, defaults, catalog=[]) {
  const input = typeof value === "string" ? JSON.parse(value || "{}") : value || {};
  if (input.version != null && ![1,2,3,4,5,6,7,8,9].includes(input.version)) throw new Error("Unsupported DetailerX configuration version");
  const result = structuredClone(defaults);
  for (const [key, fallback] of Object.entries(defaults)) {
    if (fallback && typeof fallback === "object") result[key] = {...fallback, ...(input[key] || {})};
    else if (input[key] !== undefined) result[key] = input[key];
  }
  result.version=9;
  const concepts=new Map((catalog||[]).map(concept=>[concept.id,concept]));
  result.extra_detailers=Object.fromEntries(Object.entries(input.extra_detailers||{}).map(([name,item])=>{
    const merged={...structuredClone(defaults.anything||{}),...structuredClone(item||{})};
    const concept=concepts.get(merged.catalog_id||name.split(":",2)[1]);
    const revision=Number(concept?.detailer_revision||0),current=Number(merged.catalog_revision||0);
    if(concept&&revision>current)Object.assign(merged,structuredClone(concept.detailer_defaults||{}),{
      prompt:concept.prompt,mask_concept:concept.mask_concept,catalog_revision:revision,
    });
    return [name,merged];
  }));
  // A running server can still be serving the previous processor set after an extension update.
  const builtins = Array.isArray(defaults.order) ? defaults.order : ORDER;
  result.order=[...(input.order||builtins)];
  if((input.version||1)<4){result.order=result.order.filter(n=>builtins.includes(n));const at=Math.max(0,result.order.indexOf("foot")+1);for(const n of ["anything","hair"])if(!result.order.includes(n))result.order.splice(at,0,n);}
  if (builtins.includes("denoiser") && !result.order.includes("denoiser") && result.order.includes("anything")) {
    result.order.splice(result.order.indexOf("anything") + 1, 0, "denoiser");
  }
  if (!Object.hasOwn(input, "highlights_shadows") && !result.order.includes("highlights_shadows") && result.order.includes("gamma")) {
    result.order.splice(result.order.indexOf("gamma") + 1, 0, "highlights_shadows");
  }
  const sharpen = result.order.indexOf("sharpen");
  if (sharpen >= 0) {
    const missing = RESTORATION_PASSES.filter(kind => !Object.hasOwn(input, kind) && !result.order.includes(kind));
    result.order.splice(sharpen, 0, ...missing);
  }
  if ((input.version||1)<9 && result.order.includes("upscaler")) {
    result.order.splice(result.order.indexOf("upscaler")+1,0,...SR.filter(kind=>!result.order.includes(kind)));
  }
  result.passes=structuredClone(input.passes||{});
  for (const pass of Object.values(result.passes)) {
    if (DETAILERS.includes(pass.type) && pass.settings) {
      for (const key of ["detail_only","detail_strength","detail_radius","edge_protection"]) {
        pass.settings[key] ??= defaults[pass.type]?.[key];
      }
    }
    if (pass.type === "upscaler" && pass.settings) pass.settings.upscale_strength ??= 100;
  }
  if (defaults.highlights_shadows) {
    result.highlights_shadows = {...defaults.highlights_shadows, ...signedTones(input.highlights_shadows)};
    for (const pass of Object.values(result.passes)) {
      if (pass.type === "highlights_shadows") pass.settings = signedTones(pass.settings);
    }
  }
  for (const [target, fallback, saved] of [
    ...["denoiser", ...REALISM].map(kind => [result[kind], defaults[kind], input[kind]]),
    ...Object.values(result.passes).map(pass => [pass.settings, defaults[pass.type], pass.settings]),
  ]) {
    if (!target || !fallback?.region_masks) continue;
    target.region_masks = Object.fromEntries(Object.entries(fallback.region_masks).map(([region, settings]) => [
      region, {...settings, ...(saved?.region_masks?.[region] ?? {feather: saved?.mask_feather ?? settings.feather})},
    ]));
    delete target.mask_feather;
  }
  const expected=[...builtins,...Object.keys(result.extra_detailers),...Object.keys(result.passes)];
  if(result.order.length!==expected.length||new Set(result.order).size!==expected.length||result.order.some(n=>!expected.includes(n)))throw new Error("Invalid processor order");
  result.visible={...Object.fromEntries(builtins.map(n=>[n,(n!=="denoiser"&&!ADVANCED.includes(n)&&!SR.includes(n))])),...Object.fromEntries(Object.keys(result.extra_detailers).map(n=>[n,false])),...input.visible};
  if((input.version||1)<3&&input.realism?.enabled===false)for(const n of LEGACY_REALISM)if(result[n])result[n].enabled=false;
  for(const n of expected){const target=stage(result,n);if(!result.visible[n]&&target)target.enabled=false;}
  for(const n of detailerNames(result)){
    const target=stage(result,n);if(!target)continue;
    const fallback=defaults[n]?.sam_override||defaults.anything?.sam_override||{};
    target.sam_strategy=target.sam_strategy||"inherit";
    target.sam3_constraint=target.sam3_constraint||"bounding_box";
    target.sam_override={...structuredClone(fallback),...(target.sam_override||{})};
  }
  delete result.realism;
  result.entry={pause:false,skip:false,pause_minutes:5,wait_indefinitely:false,...(input.entry||result.entry||{})};
  if(input.preset){
    result.preset=structuredClone(input.preset);
    result.preset.values??={};
    // v1-v3 preset snapshots contain only the original five detailers. Seed
    // new v4 detailers from the closest existing sampling profile without
    // copying execution toggles, detectors, prompts, masks, or seeds.
    for(const name of DETAILERS)if(!result.preset.values[name])result.preset.values[name]=structuredClone(result.preset.values.hand||result.preset.values.face||{});
    if((input.version||1)<4)for(const name of ["hair","anything"])if(result[name]&&!input[name])Object.assign(result[name],structuredClone(result.preset.values[name]||{}));
  }
  else if(!result.preset || JSON.stringify(presetValues(result))!==JSON.stringify(result.preset.values))result.preset={...customPreset(result),id:"legacy",label:"Legacy — Modified settings"};
  if(result.preset?.id==="qwen21" && result.preset.label==="Qwen 2.1 — Current workflow")result.preset.label="Qwen 2.1";
  return result;
}
export function serialize(state) { return JSON.stringify(state); }
export function rows(state) {
  return (state.order||ORDER).filter(n=>state.visible?.[n]??(n!=="denoiser"&&!ADVANCED.includes(n)&&!SR.includes(n)));
}
// ComfyUI reserves widget padding inside the requested height.
export function bodyHeight(state) { return 36 * (rows(state).length + 1) + 132; }
export function minimumSize(state, slots=6) { return [MIN_WIDTH, slots*20 + bodyHeight(state) + 48]; }
