// The networks, in a worker of their own, one for as long as the page is open: the library sets aside 4 GB of addresses each time it
// begins, which a tablet allows once. The memory of the graphics card is given back by ending the card's device after every part of the ground.
let ort, setup, device;
const sessions = {};
const begin = ({library, folder}) => setup = setup || import(library).then(m => { ort = m; ort.env.wasm.wasmPaths = folder; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error'; });
const LIMITS = ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxComputeWorkgroupStorageSize', 'maxComputeInvocationsPerWorkgroup', 'maxComputeWorkgroupSizeX', 'maxComputeWorkgroupSizeY', 'maxComputeWorkgroupSizeZ', 'maxStorageBuffersPerShaderStage', 'maxComputeWorkgroupsPerDimension', 'maxBindGroups'];
const FEATURES = ['shader-f16', 'subgroups'];
async function card() {
  const a = await navigator.gpu.requestAdapter({powerPreference: 'high-performance'});
  if (!a) throw new Error('no graphics card');
  return a.requestDevice({requiredFeatures: FEATURES.filter(f => a.features.has(f)), requiredLimits: Object.fromEntries(LIMITS.filter(n => a.limits[n] !== undefined).map(n => [n, a.limits[n]]))});
}
async function session(key, where, model) {
  if (sessions[key]) return sessions[key];
  const on = where === 'webgpu' ? {name: where, storageBufferCacheMode: 'bucket', device: device = device || await card()} : {name: where};
  return sessions[key] = await ort.InferenceSession.create(model, {executionProviders: [on]});
}
async function rest() {
  for (const key of Object.keys(sessions).filter(k => k.endsWith('webgpu'))) { const s = sessions[key]; delete sessions[key]; await s.release(); }
  if (device) { device.destroy(); device = null; }
}
let last = Promise.resolve();                                                 // one thing at a time, in the order asked
onmessage = ({data}) => { last = last.then(() => data.rest ? rest().catch(e => console.warn(e)) : answer(data)); };
async function answer({id, key, where, model, data, count, dims, ...from}) {
  try {
    await begin(from);
    const s = await session(key, where, model), out = await s.run({[s.inputNames[0]]: new ort.Tensor('float32', data.subarray(0, count), dims)}), t = out[s.outputNames[0]], v = (await t.getData()).slice(), shape = [...t.dims];
    t.dispose();
    postMessage({id, room: data, data: v, dims: shape}, [data.buffer, v.buffer]);
  } catch (e) { postMessage({id, room: data, error: String(e.message || e)}, [data.buffer]); }
}
