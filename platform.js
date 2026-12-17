// What differs between the Android app, the hosted link and a file opened in a browser:
// saving files, sharing them and keeping a copy in the account.
export const hosted = !!(window.claude && window.claude.use);
export const native = window.RoyoNative || null;
const use = n => hosted ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
export const downloads = use('downloads');

const BROWSER = 'Open this link in Chrome or Safari and try again.';
const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };

// The app file writes to the tablet's Downloads folder in pieces, so large packs do not fill the memory.
async function writeNative(token, blob, onStep) {
  const STEP = 3 * 128 * 1024; // a multiple of 3, so the pieces join cleanly
  for (let i = 0; i < blob.size; i += STEP) {
    const piece = new Uint8Array(await blob.slice(i, i + STEP).arrayBuffer());
    if (!native.chunk(token, b64(piece))) { native.end(token, false); return false; }
    onStep?.(Math.min(1, (i + STEP) / blob.size));
    await new Promise(r => setTimeout(r));
  }
  return true;
}
async function saveNative(filename, blob, onStep) {
  const token = native.begin(filename, blob.type || 'application/octet-stream');
  if (!token) return { ok: false, msg: 'Could not create the file. Allow storage access for the app and try again.' };
  if (!await writeNative(token, blob, onStep)) return { ok: false, msg: 'Could not write the file. Check the free space.' };
  const where = native.end(token, true);
  if (!where) return { ok: false, msg: 'Could not finish the file.' };
  return { ok: true, msg: `Saved to ${where}`, token };
}

const MIME = { pdf: 'application/pdf', zip: 'application/zip', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', dxf: 'application/dxf', ifc: 'application/x-step', obj: 'text/plain', jpg: 'image/jpeg', png: 'image/png', json: 'application/json', mp4: 'video/mp4', webm: 'video/webm', csv: 'text/csv', txt: 'text/plain' };
export async function saveFile(filename, data, onStep) {
  const type = MIME[filename.split('.').pop().toLowerCase()] || 'application/octet-stream';
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (native) return saveNative(filename, blob.type ? blob : new Blob([blob], { type }), onStep);
  if (!hosted) {
    const a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    return { ok: true, msg: `Saved ${filename}` };
  }
  const d = await downloads;
  if (!d) return { ok: false, msg: 'Files cannot be saved in this view. ' + BROWSER };
  try { await d.save({ filename, data: blob }); return { ok: true, msg: `Saved ${filename}` }; }
  catch (e) {
    const msg = { declined: 'Not saved.', rate_limited: 'A save is already waiting. Finish it, then tap again.', host_unavailable: 'This app cannot save files. ' + BROWSER, rejected_extension: 'This kind of file cannot be saved from the link. Make the project pack, which includes it.', too_large: 'The file is too large to save here.' }[e?.code];
    return { ok: false, msg: msg || 'Could not save the file. ' + BROWSER };
  }
}

// Sending to Royo Data Centre works only inside the Android app.
export const canSend = !!(native && native.beginShare);
// files: [{ name, data }]. info: { client, location, folder, note }. They wait in Data Centre for approval.
export async function sendToDataCentre(files, info, onStep) {
  if (!canSend) return { ok: false, msg: 'Sending to Data Centre works in the Android app.' };
  const names = [];
  for (const [i, f] of files.entries()) {
    const type = MIME[f.name.split('.').pop().toLowerCase()] || 'application/octet-stream', blob = f.data instanceof Blob ? f.data : new Blob([f.data], { type });
    const token = native.beginShare(f.name);
    if (!token || !await writeNative(token, blob, p => onStep?.((i + p) / files.length))) return { ok: false, msg: 'Could not prepare the file. Check the free space.' };
    const made = native.end(token, true);
    if (!made) return { ok: false, msg: 'Could not prepare the file.' };
    names.push(made);
  }
  const problem = native.send(JSON.stringify(names), String(info.client || ''), String(info.location || ''), info.folder || 'other', String(info.note || ''));
  return problem ? { ok: false, msg: problem } : { ok: true, msg: `Sent to Data Centre. Approve ${files.length === 1 ? 'it' : 'them'} there.` };
}

// A private copy of every project in the viewer's account (hosted link only).
// One document for the settings and one for each project; the newer copy wins.
export function cloudSync({ list, apply, status }) {
  if (!hosted) return null;
  let col = null, ready = false, timer = 0, busy = false;
  const remote = new Map();
  async function push() {
    clearTimeout(timer);
    if (!col || !ready || busy) return;
    busy = true;
    try {
      for (const d of list()) {
        if ((d.updatedAt || 0) <= (remote.get(d.key) || 0)) continue;
        status('saving'); await col.doc(d.key).set(JSON.parse(JSON.stringify(d.value))); remote.set(d.key, d.updatedAt);
      }
      status('cloud');
    } catch (e) { status('local'); if (e?.code === 'unavailable') timer = setTimeout(push, 6000); }
    busy = false;
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(push, 2000); };
  (async () => {
    const [db, user] = await Promise.all([use('db'), use('user')]);
    const id = db && user ? await user.id() : null;
    if (!id) return status('local');
    col = db.collection(`data/users/${id}`);
    col.onSnapshot(snap => {
      if (snap.metadata?.hasPendingWrites) return;
      const incoming = [];
      snap.docs.forEach(doc => { const d = doc.data(); if (!d) return; remote.set(doc.id, +d.updatedAt || 0); incoming.push({ key: doc.id, value: d }); });
      apply(incoming);
      if (!snap.metadata?.fromCache) { ready = true; schedule(); status('cloud'); }
    }, () => status('local'));
  })().catch(() => status('local'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') push(); });
  return { changed: () => { if (ready) schedule(); } };
}
