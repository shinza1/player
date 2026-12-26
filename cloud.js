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
  all('#acct .js-auth').forEach(x => x.textContent = user ? '👤 ' + name + ' · выйти' : '🔑 войти через Google');
  all('#v2h .js-auth').forEach(x => x.textContent = user ? 'выйти' : 'войти');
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
  if ((name === 'mod' && !isAdmin()) || ((name === 'send' || name === 'mine') && !user)) tab = 'lib';
  const list = [['lib', 'Все треки']];
  if (user) list.push(['send', 'Отправить'], ['mine', 'Мои заявки']);
  if (isAdmin()) list.push(['mod', 'Модерация']);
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
    const cond = tab === 'mine' ? F.where('uid', '==', user.uid) : F.where('status', '==', tab === 'mod' ? 'pending' : 'approved');
    const snap = await F.getDocs(F.query(F.collection(db, 'tracks'), cond, F.limit(200)));
    if (my !== gen) return;
    const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    body.replaceChildren(...docs.map(item));
    if (!docs.length) body.append(el('div', { textContent: tab === 'mod' ? 'Заявок нет' : 'Пока пусто' }));
    if (!user && tab === 'lib') body.append(el('div', { className: 'sm', textContent: 'Войди через Google, чтобы отправить свой трек.' }));
  } catch (e) { if (my === gen) body.replaceChildren(el('div', { textContent: 'Ошибка: ' + errText(e) })); }
}

function item(t) {
  const pic = t.cover
    ? el('img', { src: URL.createObjectURL(new Blob([t.cover.toUint8Array()], { type: 'image/jpeg' })), alt: '' })
    : el('div', { className: 'ph', textContent: '♪' });
  const info = el('div', { className: 'tx' }, el('div', { textContent: t.title }),
    el('div', { className: 'sm', textContent: t.artist + ' · ' + (t.size / 1048576).toFixed(1) + ' МБ · от ' + t.by
      + (tab === 'mine' ? (t.status === 'approved' ? ' · ✅ одобрен' : ' · ⏳ на модерации') : '') }));
  const btns = el('div', { className: 'bt' });
  const btn = (text, fn) => {
    const b = el('button', { textContent: text });
    b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { toast(errText(e), 5000); } b.disabled = false; };
    btns.append(b);
  };
  if (tab !== 'mine') btn(tab === 'mod' ? '▶ прослушать' : '▶ слушать', b => listen(t, b));
  if (tab === 'mod') {
    btn('✅ одобрить', async () => { await F.updateDoc(F.doc(db, 'tracks', t.id), { status: 'approved' }); toast('одобрено'); show('mod'); });
    btn('✕ отклонить', () => remove(t));
  }
  if (tab === 'lib' && isAdmin()) btn('🗑', () => remove(t));
  return el('div', { className: 'it' }, pic, info, btns);
}

async function remove(t) {
  if (!confirm('Удалить «' + t.title + '» насовсем?')) return;
  for (let i = 0; i < t.chunks; i++) await F.deleteDoc(F.doc(db, 'tracks', t.id, 'chunks', String(i)));
  await F.deleteDoc(F.doc(db, 'tracks', t.id));
  toast('удалено'); show(tab);
}

// скачать части, склеить и добавить в плеер (дальше трек лежит в браузере)
async function fetchTrack(t) {
  let local = tracks.find(x => x.cid === t.id);
  if (local) return local;
  const parts = await Promise.all(Array.from({ length: t.chunks }, async (_, i) => {
    const s = await F.getDoc(F.doc(db, 'tracks', t.id, 'chunks', String(i)));
    if (!s.exists()) throw new Error('файл загружен не полностью');
    return s.data().data.toUint8Array();
  }));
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
  b.textContent = tab === 'mod' ? '▶ прослушать' : '▶ слушать';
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
  const dur = await duration(f);
  if (dur === null) throw new Error('браузер не смог открыть этот файл');
  const chunks = Math.ceil(f.size / CHUNK), ref = F.doc(F.collection(db, 'tracks'));
  const data = { title: t.title.slice(0, 120), artist: (t.artist || 'Неизвестный артист').slice(0, 120), status: 'pending',
    uid: user.uid, by: (user.displayName || 'аноним').slice(0, 100), type: typeOf(f), size: f.size, chunks, dur, createdAt: F.serverTimestamp() };
  if (t.genre) data.genre = t.genre.slice(0, 40);
  const cover = await smallCover(t.coverBlob);
  if (cover) data.cover = F.Bytes.fromUint8Array(cover);
  await F.setDoc(ref, data);
  for (let i = 0; i < chunks; i++) {
    toast('отправляю «' + t.title + '» ' + (i + 1) + '/' + chunks, 8000);
    const bytes = new Uint8Array(await f.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer());
    await F.setDoc(F.doc(ref, 'chunks', String(i)), { data: F.Bytes.fromUint8Array(bytes) });
  }
  t.cid = ref.id; saveTrack(t);
}

let line = Promise.resolve();
const sending = new Set();
function send(t) {
  if (sending.has(t)) return;
  sending.add(t);
  line = line.then(async () => {
    try { await upload(t); toast('«' + t.title + '» отправлен на модерацию ✓', 4000); if (modal.classList.contains('on') && tab !== 'send') show(tab); }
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
const hint = el('div', { className: 'sm' }), head = el('b');
const loginBtn = el('button', { textContent: '🔑 войти через Google', onclick: toggleAuth });
const addBox = el('div', { id: 'add' }, el('div', { className: 'box' }, head, pic,
  el('button', { textContent: '🖼 выбрать обложку', onclick: () => coverFile.click() }), coverFile,
  title, artist, genre, el('label', {}, check, ' отправить на модерацию'), hint, loginBtn,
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
  loginBtn.style.display = !user && !bad ? '' : 'none';
  hint.textContent = bad ? 'На модерацию нельзя: ' + bad : !user ? 'Чтобы отправить на модерацию, войди. Иначе трек останется только у тебя.'
    : 'Трек увидят все после одобрения.';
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
q('#mdl').before(el('button', { textContent: '📤 отправить на модерацию', onclick: () => {
  const t = ed;
  if (!t) return;
  if (!user) return toast('сначала войди через Google');
  if (t.cid) return toast('этот трек уже отправлен или есть в общей библиотеке');
  q('#ms').click(); send(t);
} }));

function sendForm() {
  body.append(el('button', { textContent: '📤 выбрать музыку', onclick: () => { modal.classList.remove('on'); q('#fi').click(); } }),
    el('div', { className: 'sm', textContent: 'Можно изменить название, автора и обложку перед отправкой. До 10 МБ.' }));
}

// треки общей библиотеки для радио (список кэшируется на 5 минут)
let cache = null, cacheAt = 0;
window.radioCloud = async () => {
  if (!db) return [];
  if (!cache || Date.now() - cacheAt > 3e5) {
    const snap = await F.getDocs(F.query(F.collection(db, 'tracks'), F.where('status', '==', 'approved'), F.limit(200)));
    cache = snap.docs.map(d => ({ id: d.id, ...d.data() })); cacheAt = Date.now();
  }
  return cache.map(t => ({ cid: t.id, title: t.title, artist: t.artist, genre: t.genre, load: () => fetchTrack(t) }));
};

// ---------- запуск ----------
paintAuth();
if (ready) {
  try {
    const [app, a, f] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(V + 'firebase-' + n + '.js')));
    A = a; F = f;
    const fb = app.initializeApp(firebaseConfig);
    auth = A.getAuth(fb); db = F.getFirestore(fb);
    A.onAuthStateChanged(auth, u => { user = u; paintAuth(); paintAdd(); if (modal.classList.contains('on')) show(tab); });
  } catch (e) { toast('не удалось загрузить Firebase: ' + errText(e), 6000); }
}
