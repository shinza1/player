// Вход через Google, общая музыка и модерация
import { firebaseConfig, ADMIN_EMAIL } from './firebase-config.js';

const V = 'https://www.gstatic.com/firebasejs/13.5.1/';
const CHUNK = 900 * 1024, MAX = 10 * 1024 * 1024;
const ready = !String(firebaseConfig.apiKey).startsWith('ВСТАВЬ');
let A, F, auth, db, user = null, tab = 'lib', gen = 0;

const q = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const isAdmin = () => !!user && user.emailVerified && user.email === ADMIN_EMAIL;
const errText = e => ({
  'permission-denied': 'нет доступа (проверь правила Firestore)',
  'resource-exhausted': 'кончился бесплатный лимит на сегодня',
  'auth/unauthorized-domain': 'добавь домен сайта в Firebase → Authentication → Settings → Authorized domains',
  'auth/popup-blocked': 'браузер заблокировал окно входа — разреши всплывающие окна',
  'auth/operation-not-allowed': 'включи Google в Firebase → Authentication → Sign-in method'
}[e && e.code] || (e && e.message) || String(e));

// ---------- интерфейс ----------
document.head.append(el('style', { textContent: `
#cl{position:fixed;inset:0;z-index:45;background:rgba(0,0,0,.65);display:none;place-items:center;text-transform:none}
#cl.on{display:grid}
#cl .box{background:var(--bg2);color:var(--tx);border:1px solid var(--line);border-radius:22px;padding:18px;width:min(560px,94vw);height:min(720px,88vh);display:flex;flex-direction:column;gap:10px}
#cl .hd,#cl .tabs,#cl .it .bt{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#cl .hd b{flex:1;font-size:18px}
#cl .body{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
#cl .it{display:flex;gap:10px;align-items:center;padding:8px;border-radius:14px;background:var(--glass);flex-wrap:wrap}
#cl .it img,#cl .it .ph{width:44px;height:44px;border-radius:10px;object-fit:cover;background:var(--trk);display:grid;place-items:center}
#cl .it .tx{flex:1;min-width:120px;overflow-wrap:anywhere}
#cl .sm{font-size:12px;color:var(--mu)}
#cl input[type=text],#cl input[type=file]{width:100%;flex:none}
#cl .tabs .on{background:var(--a);color:var(--on)}
` }));

const body = el('div', { className: 'body' });
const tabsBox = el('div', { className: 'tabs' });
const who = el('b');
const inBtn = el('button', { onclick: toggleAuth });
const modal = el('div', { id: 'cl' }, el('div', { className: 'box' },
  el('div', { className: 'hd' }, who, inBtn, el('button', { textContent: '✕', onclick: () => modal.classList.remove('on') })),
  tabsBox, body));
document.body.append(modal);

const open = () => { modal.classList.add('on'); show(tab); };
const all = c => document.querySelectorAll(c);
all('.js-lib').forEach(x => x.onclick = open);
all('.js-auth').forEach(x => x.onclick = toggleAuth);

function paintAuth() {
  const name = user && (user.displayName || user.email);
  inBtn.textContent = user ? 'выйти' : 'войти через Google';
  all('#acct .js-auth').forEach(x => x.textContent = user ? name + ' · Выйти' : 'Войти через Google');
  all('#v2h .js-auth').forEach(x => x.textContent = user ? 'Выйти' : 'Войти');
  who.textContent = user ? name + (isAdmin() ? ' · модератор' : '') : 'Общая музыка';
}

async function toggleAuth() {
  if (!ready) return toast('сначала вставь ключи в firebase-config.js', 4000);
  if (!auth) return toast('Firebase ещё загружается или не загрузился');
  try {
    if (user) await A.signOut(auth);
    else await A.signInWithPopup(auth, new A.GoogleAuthProvider());
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user') toast(errText(e), 6000);
  }
}

function show(name) {
  tab = name;
  if (((name === 'send' || name === 'mine') && !user)) tab = 'lib';
  const list = [['lib', 'Все треки']];
  if (user) list.push(['send', 'Отправить'], ['mine', 'Мои заявки']);
  tabsBox.replaceChildren(...list.map(([k, n]) => el('button', { textContent: n, className: k === tab ? 'on' : '', onclick: () => show(k) })));
  const my = ++gen;
  body.replaceChildren();
  if (!ready) return body.append(el('div', { textContent: 'Firebase ещё не подключён: вставь ключи в firebase-config.js' }));
  if (!db) return body.append(el('div', { textContent: 'Подключаюсь…' }));
  if (tab === 'send') return sendForm();
  listTracks(my);
}

// ---------- списки ----------
async function listTracks(my) {
  body.append(el('div', { textContent: 'Загружаю…' }));
  try {
    const cond = tab === 'mine' ? F.where('uid', '==', user.uid) : F.where('status', '==', 'approved');
    const snap = await F.getDocs(F.query(F.collection(db, 'tracks'), cond, F.limit(200)));
    if (my !== gen) return;
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    body.replaceChildren(...docs.map(item));
    if (!docs.length) body.append(el('div', { textContent: 'Пока пусто' }));
    if (user) body.append(el('div', { className: 'sm', textContent: 'Ты вошёл как ' + user.email }));
    if (!user && tab === 'lib') body.append(el('div', { className: 'sm', textContent: 'Войди через Google, чтобы отправить свой трек.' }));
  } catch (e) { if (my === gen) body.replaceChildren(el('div', { textContent: 'Ошибка: ' + errText(e) })); }
}

function item(t) {
  const pic = t.cover
    ? el('img', { src: URL.createObjectURL(new Blob([t.cover.toUint8Array()], { type: 'image/jpeg' })), alt: '' })
    : el('div', { className: 'ph', textContent: '♪' });
  const info = el('div', { className: 'tx' }, el('div', { textContent: t.title }),
    el('div', { className: 'sm', textContent: t.artist + ' · ' + (t.size / 1048576).toFixed(1) + ' МБ · от ' + t.by
      + (tab === 'mine' ? (t.status === 'approved' ? ' · одобрен' : ' · на модерации') : '') }));
  const btns = el('div', { className: 'bt' });
  const btn = (text, fn) => {
    const b = el('button', { textContent: text });
    b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(errText(e), 5000); } b.disabled = false; };
    btns.append(b);
  };
  if (tab !== 'mine') btn('▶ слушать', b => listen(t, b));
  if (tab === 'lib' && isAdmin()) btn('удалить', async () => { if (await remove(t)) show(tab); });
  return el('div', { className: 'it' }, pic, info, btns);
}

async function remove(t) {
  if (!confirm('Удалить «' + t.title + '» насовсем?')) return false;
  for (let i = 0; i < t.chunks; i++) await F.deleteDoc(F.doc(db, 'tracks', t.id, 'chunks', String(i)));
  await F.deleteDoc(F.doc(db, 'tracks', t.id));
  toast('удалено');
  return true;
}

// скачать части, склеить и добавить в плеер (дальше трек лежит в браузере)
async function download(t) {
  const missing = [];
  const parts = await Promise.all(Array.from({ length: t.chunks }, async (_, i) => {
    const s = await F.getDoc(F.doc(db, 'tracks', t.id, 'chunks', String(i)));
    if (!s.exists()) { missing.push(i); return null; }
    return s.data().data.toUint8Array();
  }));
  if (missing.length) {
    throw new Error('файл загружен не полностью (не хватает частей: ' + missing.join(', ') + ' из ' + t.chunks + '). Отклони заявку и попроси отправить трек заново');
  }
  return parts;
}

const jobs = new Map(); // чтобы один трек не качался дважды
function fetchTrack(t) {
  let job = jobs.get(t.id);
  if (!job) { job = getTrack(t).finally(() => jobs.delete(t.id)); jobs.set(t.id, job); }
  return job;
}
async function getTrack(t) {
  let local = tracks.find(x => x.cid === t.id);
  if (local) return local;
  const parts = await download(t);
  local = tracks.find(x => x.cid === t.id);
  if (local) return local;
  const file = new File(parts, t.title.replace(/[\\/:*?"<>|]/g, '') || 'track', { type: t.type });
  const coverBlob = t.cover ? new Blob([t.cover.toUint8Array()], { type: 'image/jpeg' }) : null;
  local = { id: Date.now() + Math.random(), cid: t.id, title: t.title, artist: t.artist, genre: t.genre, d: t.dur, file,
    url: URL.createObjectURL(file), coverBlob, cover: coverBlob ? URL.createObjectURL(coverBlob) : null };
  tracks.push(local); saveTrack(local); render();
  return local;
}

async function listen(t, b) {
  b.textContent = 'загружаю…';
  const local = await fetchTrack(t);
  b.textContent = '▶ слушать';
  qv = 'all'; play(tracks.indexOf(local));
}

// ---------- отправка на модерацию ----------
const AUDIO = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac' };

const duration = f => new Promise(res => {
  const a = new Audio(), u = URL.createObjectURL(f), done = v => { URL.revokeObjectURL(u); res(v); };
  a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : 0);
  a.onerror = () => done(null);
  a.src = u;
});
// уменьшаем обложку до 200×200, чтобы влезала в базу
async function smallCover(blob) {
  if (!blob) return null;
  try {
    const img = await createImageBitmap(blob);
    const c = el('canvas', { width: 200, height: 200 }), s = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
    const out = await new Promise(r => c.toBlob(r, 'image/jpeg', .8));
    return out && out.size <= 102400 ? new Uint8Array(await out.arrayBuffer()) : null;
  } catch { return null; }
}

const typeOf = f => f.type.startsWith('audio/') ? f.type : AUDIO[f.name.split('.').pop().toLowerCase()];
function canSend(f) {
  if (!typeOf(f)) return 'это не аудиофайл';
  if (f.size > MAX) return 'файл больше 10 МБ';
  return '';
}

async function upload(t) {
  const f = t.file, bad = canSend(f);
  if (bad) throw new Error(bad);
  if (!user) throw new Error('сначала войди через Google');
  if (shared.some(x => sameKey(x) === sameKey(t))) throw new Error('такой трек уже есть в общей библиотеке');
  const dur = await duration(f);
  if (dur === null) throw new Error('браузер не смог открыть этот файл');
  const chunks = Math.ceil(f.size / CHUNK), ref = F.doc(F.collection(db, 'tracks'));
  const data = { title: t.title.slice(0, 120), artist: (t.artist || 'Неизвестный артист').slice(0, 120), status: 'pending',
    uid: user.uid, by: (user.displayName || 'аноним').slice(0, 100), type: typeOf(f), size: f.size, chunks, dur, createdAt: F.serverTimestamp() };
  if (t.genre) data.genre = t.genre.slice(0, 40);
  const cover = await smallCover(t.coverBlob);
  if (cover) data.cover = F.Bytes.fromUint8Array(cover);
  await F.setDoc(ref, data);
  try {
    for (let i = 0; i < chunks; i++) {
      toast('отправляю «' + t.title + '» ' + (i + 1) + '/' + chunks + ' — не закрывай страницу', 60000);
      const bytes = new Uint8Array(await f.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
      for (let n = 1; ; n++) {
        try { await F.setDoc(F.doc(ref, 'chunks', String(i)), { data: F.Bytes.fromUint8Array(bytes) }); break; }
        catch (e) { if (n === 3) throw e; await new Promise(r => setTimeout(r, 1500 * n)); }
      }
    }
  } catch (e) {
    // загрузка оборвалась — чистим битую заявку, чтобы не висела в модерации
    try {
      for (let i = 0; i < chunks; i++) {
        try { await F.deleteDoc(F.doc(ref, 'chunks', String(i))); } catch (_) {}
      }
      await F.deleteDoc(ref);
    } catch (_) {}
    throw e;
  }
  t.cid = ref.id; saveTrack(t);
  if (!isAdmin()) return false;
  // админу модерация не нужна: одобряем после того, как все части загружены
  await F.updateDoc(ref, { status: 'approved' });
  return true;
}

let line = Promise.resolve();
const sending = new Set();
addEventListener('beforeunload', e => { if (sending.size) { e.preventDefault(); e.returnValue = ''; } });
function send(t) {
  if (sending.has(t)) return;
  sending.add(t);
  line = line.then(async () => {
    try { const live = await upload(t); toast('«' + t.title + (live ? '» опубликован ✓' : '» отправлен на модерацию ✓'), 4000); if (modal.classList.contains('on') && tab !== 'send') show(tab); countPending(); }
    catch (e) { toast('не отправлено: ' + errText(e) + '. Повторить: ✎ у трека', 7000); }
    sending.delete(t);
  });
}

// окно после добавления файла: название, автор, жанр, обложка
const queue = [];
let edit = null;
const pic = el('div', { className: 'pic', textContent: '♪' });
const title = el('input', { type: 'text', placeholder: 'Название', maxLength: 120 });
const artist = el('input', { type: 'text', placeholder: 'Автор', maxLength: 120 });
const genre = el('input', { type: 'text', placeholder: 'Жанр (поможет радио)', maxLength: 40 });
const coverFile = el('input', { type: 'file', accept: 'image/*', hidden: true });
const check = el('input', { type: 'checkbox', checked: true });
const checkText = document.createTextNode(' отправить на модерацию');
const hint = el('div', { className: 'sm' }), head = el('b');
const loginBtn = el('button', { className: 'gbtn', textContent: 'войти через Google', onclick: toggleAuth });
const addBox = el('div', { id: 'add' }, el('div', { className: 'box' }, head, pic,
  el('button', { textContent: 'выбрать обложку', onclick: () => coverFile.click() }), coverFile,
  title, artist, genre, el('label', {}, check, checkText), hint, loginBtn,
  el('button', { textContent: 'сохранить', className: 'go', onclick: () => finish(true) }),
  el('button', { textContent: 'пропустить все', onclick: () => { queue.length = 0; finish(false); } })));
document.body.append(addBox);
document.head.append(el('style', { textContent: `
#add{position:fixed;inset:0;z-index:55;background:rgba(0,0,0,.7);display:none;place-items:center;text-transform:none}
#add.on{display:grid}
#add .box{background:var(--bg2);color:var(--tx);border:1px solid var(--line);border-radius:22px;padding:18px;width:min(380px,94vw);max-height:92vh;overflow-y:auto;display:flex;flex-direction:column;gap:10px}
#add input[type=text]{width:100%;flex:none}
#add .pic{width:110px;height:110px;flex:none;border-radius:16px;align-self:center;background:var(--trk) center/cover;display:grid;place-items:center;font-size:40px}
#add .go{background:var(--a);color:var(--on);font-weight:600}
#add .sm{font-size:12px;color:var(--mu)}
` }));

const showCover = url => { pic.style.backgroundImage = url ? 'url("' + url + '")' : ''; pic.textContent = url ? '' : '♪'; };
function paintAdd() {
  if (!edit) return;
  const bad = canSend(edit.t.file);
  check.disabled = !user || !!bad;
  checkText.textContent = isAdmin() ? ' опубликовать для всех' : ' отправить на модерацию';
  loginBtn.style.display = !user && !bad ? '' : 'none';
  hint.textContent = bad ? 'На модерацию нельзя: ' + bad : !user ? 'Чтобы отправить на модерацию, войди. Иначе трек останется только у тебя.'
    : isAdmin() ? 'Ты админ: трек опубликуется сразу.' : 'Трек увидят все после одобрения.';
}
function nextAdd() {
  if (edit) return;
  const t = queue.shift();
  if (!t) return addBox.classList.remove('on');
  edit = { t, coverBlob: t.coverBlob, cover: t.cover };
  head.textContent = 'Новый трек' + (queue.length ? ' (ещё ' + queue.length + ')' : '');
  title.value = t.title; artist.value = t.artist; genre.value = t.genre || '';
  check.checked = true; showCover(t.cover); paintAdd();
  addBox.classList.add('on');
}
coverFile.onchange = () => {
  const f = coverFile.files[0];
  if (f && edit) { edit.coverBlob = f; edit.cover = URL.createObjectURL(f); showCover(edit.cover); }
  coverFile.value = '';
};
function finish(save) {
  if (!edit) return;
  const { t, coverBlob, cover } = edit;
  if (save) {
    Object.assign(t, { title: title.value.trim() || t.title, artist: artist.value.trim() || 'Неизвестный артист', genre: genre.value.trim(), coverBlob, cover });
    saveTrack(t); render(); if (tracks[cur] === t) setNow(t);
    if (check.checked && !check.disabled) send(t);
  }
  edit = null; nextAdd();
}
window.onAdded = t => { queue.push(t); nextAdd(); };

// кнопка отправки для уже добавленных треков (в окне ✎)
q('#mdl').before(el('button', { textContent: 'отправить на модерацию', onclick: () => {
  const t = ed;
  if (!t) return;
  if (!user) return toast('сначала войди через Google');
  if (t.cid && shared.some(x => x.id === t.cid)) return toast('этот трек уже есть в общей библиотеке');
  q('#ms').click(); send(t);
} }));

function sendForm() {
  body.append(el('button', { textContent: 'выбрать музыку', onclick: () => { modal.classList.remove('on'); q('#fi').click(); } }),
    el('div', { className: 'sm', textContent: 'Можно изменить название, автора и обложку перед отправкой. До 10 МБ.' }));
}

// ---------- одобренные треки прямо в главном списке ----------
let shared = [];
const loading = new Set();
const sameKey = t => (String(t.artist).trim() + '|' + String(t.title).trim()).toLowerCase();
const baseRender = window.render;

function paintShared() {
  if (view !== 'all') return;
  // не показываем то, что уже есть в списке (по id или по «автор + название»)
  const have = new Set(tracks.map(x => x.cid)), names = new Set(tracks.map(sameKey));
  const extra = shared.filter(t => !have.has(t.id) && !names.has(sameKey(t)) && names.add(sameKey(t)));
  if (!extra.length) return;
  const list = q('#list');
  list.querySelector('.empty')?.remove();
  list.querySelectorAll('.shared').forEach(x => x.remove());
  for (const t of extra) {
    const cov = el('div', { className: 'cov', textContent: t.cover ? '' : '♪' });
    cov.style.background = t.cover
      ? 'url("' + (t.url ||= URL.createObjectURL(new Blob([t.cover.toUint8Array()], { type: 'image/jpeg' }))) + '") center/cover'
      : 'var(--trk)';
    const info = el('div', {}, el('div', { className: 'tt', textContent: t.title }), el('div', { className: 'ar', textContent: t.artist }));
    info.style.minWidth = '0';
    const row = el('div', { className: 'tr shared' }, cov, info,
      el('span', { className: 'du', textContent: fmt(t.dur) }), el('span', { className: loading.has(t.id) ? 'mini bwait' : 'mini bglobe', title: 'из общей библиотеки' }));
    row.onclick = async () => {
      if (loading.has(t.id)) return;
      loading.add(t.id); window.render(); toast('загружаю «' + t.title + '»…', 8000);
      try { const local = await fetchTrack(t); qv = 'all'; play(tracks.indexOf(local)); }
      catch (e) { toast('не загрузилось: ' + errText(e), 6000); }
      loading.delete(t.id); window.render();
    };
    list.append(row);
  }
  q('#pcount').textContent = (tracks.length + extra.length) + ' треков';
}
window.render = () => { baseRender(); paintShared(); };

const tried = new Set();
let prefetching = false;
async function prefetch() {
  if (prefetching) return;
  prefetching = true;
  await window.libReady?.catch(() => {});
  const worker = async () => {
    for (;;) {
      const t = shared.find(x => !tried.has(x.id) && !tracks.some(y => y.cid === x.id || sameKey(y) === sameKey(x)));
      if (!t) return;
      tried.add(t.id);
      loading.add(t.id); window.render();
      try { await fetchTrack(t); }
      catch (e) { console.warn('не загрузился', t.title, e); }
      loading.delete(t.id); window.render();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  prefetching = false;
}

// список обновляется сам, как только модератор одобрил или удалил трек
function watchShared() {
  F.onSnapshot(F.query(F.collection(db, 'tracks'), F.where('status', '==', 'approved'), F.limit(200)), snap => {
    const old = new Map(shared.map(t => [t.id, t]));
    shared = snap.docs.map(d => ({ id: d.id, ...d.data(), url: old.get(d.id)?.url }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    q('#ver').textContent = 'версия 14 · общих треков: ' + shared.length;
    window.render();
    prefetch();
  }, e => toast('общие треки не загрузились: ' + errText(e), 8000));
}
window.radioCloud = async () => shared.map(t => ({ cid: t.id, title: t.title, artist: t.artist, genre: t.genre, load: () => fetchTrack(t) }));

// ---------- отдельный раздел модерации ----------
document.head.append(el('style', { textContent: `
#mod{position:fixed;inset:0;z-index:48;background:radial-gradient(ellipse at 50% -10%,#2a1650,#08070c 60%);color:#fff;display:none;overflow-y:auto;text-transform:none}
#mod.on{display:block}
#mod .in{max-width:860px;margin:auto;padding:22px 16px 80px;display:flex;flex-direction:column;gap:14px}
#mod h2{font-size:30px;flex:1}
#mod .row1,#mod .acts{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#mod .card2{display:flex;gap:16px;padding:16px;border-radius:22px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);flex-wrap:wrap}
#mod .pic2{width:110px;height:110px;border-radius:16px;object-fit:cover;background:#ffffff14;display:grid;place-items:center;font-size:40px}
#mod .info{flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px}
#mod input{width:100%;background:#0006;color:#fff;border:1px solid #ffffff1f;border-radius:12px;padding:10px 12px;font-size:16px;text-transform:none}
#mod .sm{font-size:12px;color:#b4a8d6;overflow-wrap:anywhere}
#mod audio{width:100%}
#mod button,#cl button,#add button{border:0;border-radius:999px;padding:11px 20px;font-weight:600;transition:transform .2s,filter .2s}
#mod button{background:#ffffff1c;color:#fff;box-shadow:none;font-size:15px}
#mod button:hover,#cl button:hover,#add button:hover{transform:translateY(-2px);filter:brightness(1.2)}
#mod button.ok{background:linear-gradient(135deg,#22c55e,#10b981)}
#mod button.no{background:linear-gradient(135deg,#ef4444,#be123c)}
#mod button.on{background:#fff;color:#111}
#cl .tabs .on,#add .go{background:linear-gradient(135deg,#8b5cf6,#ec4899);color:#fff}
` }));

let modTab = 'pending', modGen = 0;
const modList = el('div', { className: 'in' });
const panel = el('div', { id: 'mod' }, modList);
document.body.append(panel);
const closeMod = () => { panel.classList.remove('on'); panel.querySelectorAll('audio').forEach(a => a.pause()); };
all('.js-mod').forEach(x => x.onclick = () => { panel.classList.add('on'); showMod('pending'); });

const pendingQuery = status => F.query(F.collection(db, 'tracks'), F.where('status', '==', status), F.limit(200));

async function countPending() {
  all('.js-mod').forEach(x => x.hidden = !isAdmin());
  if (!isAdmin()) return;
  try {
    const n = (await F.getDocs(pendingQuery('pending'))).docs.length;
    all('.js-mod .cnt').forEach(x => { x.textContent = n; x.hidden = !n; });
  } catch (e) { toast('модерация: ' + errText(e), 6000); }
}
setInterval(() => { if (!document.hidden && db) countPending(); }, 60000);

async function approveMine() {
  if (!isAdmin()) return;
  try {
    const snap = await F.getDocs(F.query(F.collection(db, 'tracks'), F.where('uid', '==', user.uid), F.limit(200)));
    for (const d of snap.docs) {
      const t = { id: d.id, ...d.data() };
      // свежие пропускаем: они могут ещё загружаться с другого устройства
      if (t.status !== 'pending' || Date.now() / 1000 - (t.createdAt?.seconds || 0) < 600) continue;
      try { await download(t); await F.updateDoc(d.ref, { status: 'approved' }); } catch (_) {}
    }
    countPending();
  } catch (e) { toast('модерация: ' + errText(e), 6000); }
}

async function showMod(name) {
  modTab = name;
  const my = ++modGen;
  panel.querySelectorAll('audio').forEach(a => a.pause());
  const tabBtn = (k, n) => el('button', { textContent: n, className: k === modTab ? 'on' : '', onclick: () => showMod(k) });
  const status = el('div', { textContent: 'Загружаю…' });
  modList.replaceChildren(
    el('div', { className: 'row1' }, el('h2', { textContent: 'Модерация' }), el('button', { textContent: '✕ закрыть', onclick: closeMod })),
    el('div', { className: 'row1' }, tabBtn('pending', 'Заявки'), tabBtn('approved', 'Опубликованные'),
      el('button', { textContent: '↻ обновить', onclick: () => showMod(modTab) })),
    status);
  try {
    const snap = await F.getDocs(pendingQuery(name));
    if (my !== modGen) return;
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    status.textContent = docs.length ? 'Треков: ' + docs.length : name === 'pending' ? 'Новых заявок нет 🎉' : 'Пока ничего не опубликовано';
    modList.append(...docs.map(modCard));
    countPending();
  } catch (e) { status.textContent = 'Ошибка: ' + errText(e); }
}

function modCard(t) {
  const pic = t.cover
    ? el('img', { className: 'pic2', src: URL.createObjectURL(new Blob([t.cover.toUint8Array()], { type: 'image/jpeg' })), alt: '' })
    : el('div', { className: 'pic2', textContent: '♪' });
  const name = el('input', { value: t.title, maxLength: 120 }), author = el('input', { value: t.artist, maxLength: 120 });
  const player = el('div'), acts = el('div', { className: 'acts' });
  const card = el('div', { className: 'card2' }, pic, el('div', { className: 'info' }, name, author,
    el('div', { className: 'sm', textContent: 'от ' + t.by + ' · ' + (t.size / 1048576).toFixed(1) + ' МБ' + (t.genre ? ' · ' + t.genre : '') }),
    player, acts));
  const btn = (text, cls, fn) => {
    const b = el('button', { textContent: text, className: cls });
    b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(errText(e), 6000); } b.disabled = false; };
    acts.append(b);
  };
  btn('▶ прослушать', '', async b => {
    if (player.firstChild) return player.firstChild.play();
    b.textContent = 'загружаю…';
    try {
      const a = el('audio', { controls: true, src: URL.createObjectURL(new Blob(await download(t), { type: t.type })) });
      player.append(a); au.pause(); a.play();
    } finally { b.textContent = '▶ прослушать'; }
  });
  const save = async (extra) => {
    await F.updateDoc(F.doc(db, 'tracks', t.id), { title: name.value.trim() || t.title, artist: author.value.trim() || t.artist, ...extra });
  };
  if (modTab === 'pending') {
    btn('✓ одобрить', 'ok', async b => {
      b.textContent = 'проверяю файл…';
      try {
        await download(t);
      } catch (e) {
        b.textContent = '✓ одобрить';
        toast(errText(e), 8000);
        if (String(e.message || e).includes('не полностью') && confirm('Файл битый (загрузка оборвалась). Удалить эту заявку?')) {
          await remove(t);
          showMod(modTab);
        }
        return;
      }
      b.textContent = '✓ одобрить';
      await save({ status: 'approved' });
      toast('опубликован ✓');
      showMod(modTab);
    });
    btn('✕ отклонить', 'no', async () => { if (await remove(t)) showMod(modTab); });
  } else {
    btn('сохранить', 'ok', async () => { await save({}); toast('сохранено'); });
    btn('удалить', 'no', async () => { if (await remove(t)) showMod(modTab); });
  }
  return card;
}

// ---------- запуск ----------
paintAuth();
if (ready) {
  try {
    const [app, a, f] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(V + 'firebase-' + n + '.js')));
    A = a; F = f;
    const fb = app.initializeApp(firebaseConfig);
    auth = A.getAuth(fb); db = F.getFirestore(fb);
    watchShared();
    A.onAuthStateChanged(auth, u => { user = u; paintAuth(); paintAdd(); countPending(); approveMine(); if (!isAdmin()) panel.classList.remove('on'); if (modal.classList.contains('on')) show(tab); });
  } catch (e) { toast('не удалось загрузить Firebase: ' + errText(e), 6000); }
}
