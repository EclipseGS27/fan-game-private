import { Scene } from './gfx/scene.js';
import { Engine, Mic } from './audio/engine.js';
import { SONG_IDS, getSong } from './audio/songs.js';
import { makeAllCharts, PARTS, DIFFS } from './chart/chart.js';
import { WORLDS, WORLD_IDS, paintSky, paintLandmark, paintRidge, LW } from './gfx/worlds.js';
import { Px, hex } from './gfx/px.js';
import { drawSkeleton, SW, SH } from './gfx/skeleton.js';
import { Play, COLORS } from './game/play.js';
import { SoloNet, ServerNet, RoomNet } from './net/net.js';
import { Session, newCode } from './net/session.js';
import { save, load, songs as shelf } from './store.js';
import { findSongs, isSongFile, packedCharts } from './import/index.js';

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const PART_NAME = { guitar: 'Guitar', bass: 'Bass', drums: 'Drums', vocals: 'Vocals', piano: 'Keys' }, DIFF_NAME = { easy: 'Easy', normal: 'Normal', hard: 'Hard', expert: 'Expert' };
const BONES = ['Tibia', 'Femur', 'Ulna', 'Rattle', 'Marrow', 'Clavicle', 'Knuckles', 'Patella', 'Jawbone', 'Scapula'];
const keyName = (c) => ({ Space: 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Semicolon: ';', Comma: ',', Period: '.' }[c] || c.replace(/^(Key|Digit|Numpad)/, ''));

const settings = { keys: load('keys', ['KeyD', 'KeyF', 'KeyJ', 'KeyK', 'Space']), labels() { return this.keys.map((k) => keyName(k).toUpperCase()); } };
const engine = new Engine(); engine.volume = load('volume', { music: 0.9, sfx: 0.7 }); engine.offset = load('offset', 0);
const S = { name: load('name', BONES[(Math.random() * BONES.length) | 0]), part: load('part', 'guitar'), diff: load('diff', 'normal'), color: load('color', (Math.random() * 7) | 0), song: SONG_IDS[0], world: null, mic: false };
let scene, session = null, play = null, screen = 'title', uploads = [], roomApi = null, loadingRun = 0, menuBeat = 0;

function show(name) { screen = name; for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== name; $('menubtn').hidden = name !== 'game'; if (name === 'title') $('titlenote').textContent = ''; }
const note = (id, msg) => { $(id).textContent = msg || ''; };

// ---- songs -------------------------------------------------------------------
const cards = new Map(), KIND = { osu: 'osu! beatmap', hero: 'Clone Hero song' };
function songInfo(id) {
  if (cards.has(id)) return cards.get(id); const s = getSong(id);
  if (s) { const i = { id, title: s.title, artist: s.artist, world: s.world, bpm: s.bpm, vibe: s.vibe, duration: s.duration, charts: makeAllCharts(s.parts, s.beats, s.duration) }; cards.set(id, i); return i; }
  const u = uploads.find((x) => x.id === id); return u ? { id, title: u.title, artist: u.artist, world: u.world, bpm: u.analysis.bpm, vibe: KIND[u.analysis.kind] || 'Your upload', duration: u.duration, credit: u.analysis.credit, charts: engine.cache.get(id)?.charts, upload: true } : null;
}
async function getPlayable(id, onP, part) { // `part`: whose instrument must be on its own track
  if (getSong(id)) return engine.loadBuiltin(id, onP); if (engine.cache.has(id)) return engine.loadFile([], { id }, onP, part);
  const u = uploads.find((x) => x.id === id), full = u?.bytes ? u : await shelf.get(id); if (full) return engine.loadFile(full.bytes, { ...full, ...u, bytes: null }, onP, part || S.part);
  if (session?.net.fetchSong) { onP?.(0.1); const r = await session.net.fetchSong(id); return engine.loadFile(r.bytes, { id, ...r.meta }, onP, part || S.part); }
  throw Object.assign(new Error('need-file'), { needFile: true });
}
const thumbs = {};
function thumb(world) { const c = el('canvas', { width: 64, height: 64 }), g = c.getContext('2d'); if (!thumbs[world]) { const p = new Px(200, 100); p.over(paintSky(world, 200, 100)); const l = paintLandmark(world, 0.45); p.over(l, 100 - LW / 2, -14); p.over(paintRidge(world, 200, 34), 0, 66); thumbs[world] = new ImageData(new Uint8ClampedArray(p.bytes.buffer), 200, 100); } g.putImageData(thumbs[world], -68, -20); return c; }
function portrait(part) { const p = drawSkeleton(new Px(SW, SH), part, { t: 0.1, hit: 0.3, lane: 1, sing: 0.8, energy: 0.7, hits: 1 }), c = el('canvas', { width: SW, height: SH - 18 }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.bytes.buffer), SW, SH), 0, -4); return c; }

async function preview(id) {
  clearTimeout(preview.t); const run = (preview.n = (preview.n || 0) + 1); preview.t = setTimeout(async () => {
    try { await engine.wake(); if (engine.ctx.state !== 'running') return; const s = await getPlayable(id); if (run !== preview.n || screen !== 'lobby') return; const hot = s.sections.reduce((a, b) => (b.energy > a.energy ? b : a)); engine.play(s, -Math.max(0, hot.t - 0.1), null); engine.bus.gain.value = 0.55; preview.song = s; } catch (e) { if (!e.needFile) console.warn(e); }
  }, 250);
}

function pickSong(id) { S.song = id; const i = songInfo(id); if (session?.isHost) session.setCfg({ song: { id, title: i.title, artist: i.artist, world: i.world, upload: !!i.upload } }); if (i?.upload) shareUpload(id); drawLobby(); scene.setWorld(i.world); preview(id); }
async function shareUpload(id) { if (!session?.net.share || session.shared === id) return; try { const s = await getPlayable(id); await session.net.share(s); session.shared = id; note('upnote', 'Shared with the band.'); } catch (e) { note('upnote', e.message); } }

async function keep(s) { // remember an added song; its audio stays on disk, not in memory
  const rec = { id: s.id, title: s.title, artist: s.artist, world: s.world, duration: s.duration, bytes: s.bytes, analysis: s.analysis }, ok = await shelf.put(rec);
  uploads = [ok ? { ...rec, bytes: null } : rec, ...uploads.filter((u) => u.id !== s.id)]; return ok;
}
let adding = false;
async function addFiles(files) { // [{path, read}]
  if (!files.length) return; if (adding) return note('upnote', 'Still working on the last ones.'); adding = true;
  const need = session && !session.isHost && session.cfg?.song?.upload ? session.cfg.song : null, bad = [], done = []; let last = null;
  try {
    await engine.wake(); note('upnote', 'Opening'); const other = files.filter((f) => isSongFile(f.path) || files.some((g) => /\.(osu|chart|midi?)$/i.test(g.path) && dirOf(g.path) === dirOf(f.path)) || /\.(rar|7z)$/i.test(f.path)), plain = files.filter((f) => !other.includes(f) && /\.(mp3|wav|ogg|opus|m4a|flac|aac|webm|mp4)$/i.test(f.path)), { songs, problems } = await findSongs(other); bad.push(...problems);
    const jobs = [...songs.map((x) => ({ name: x.name, run: async (p) => { const pack = await x.open(); return engine.loadFile(pack.bytes, { pack }, p); } })), ...plain.map((f) => { const base = f.path.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim(), [a, b] = base.split(/\s+-\s+/); return { name: base, run: async (p) => engine.loadFile(await f.read(), { title: (b || a).slice(0, 60), artist: b ? a.slice(0, 40) : 'Your song' }, p) }; })];
    if (!jobs.length && !bad.length) bad.push(files.length > 1 ? 'No songs found in there.' : 'That is not a song file this game knows.');
    for (const [i, j] of jobs.entries()) { const tag = jobs.length > 1 ? `${i + 1} of ${jobs.length}, ` : ''; try { const s = await j.run((p, w) => note('upnote', `${tag}${j.name.slice(0, 40)}. ${w || 'Listening'}: ${Math.round(p * 100)}%`)); if (!(await keep(s))) bad.push(`${s.title}: added, but this browser had no room to save it for next time.`); done.push(s); last = s; if (screen === 'lobby') drawLobby(); } catch (e) { bad.push(`${j.name.slice(0, 60)}: ${e.message}`); } }
  } catch (e) { bad.push(e.message); } finally { adding = false; }
  const msg = done.length === 1 ? `Added “${last.title}”, ${Math.round(last.bpm)} beats a minute.` : done.length ? `Added ${done.length} songs.` : ''; note('upnote', [msg, ...bad.slice(0, 6), bad.length > 6 ? `and ${bad.length - 6} more problems.` : ''].filter(Boolean).join('\n'));
  if (last) $('find').value = ''; if (!last || !session) return; if (need && !done.some((s) => s.id === need.id)) return note('upnote', `That is a different file from the host’s. Ask them for the exact file of “${need.title}”.`);
  const own = last.analysis.charts && Object.keys(last.analysis.charts); if (own?.length && !own.includes(S.part) && !(S.part === 'vocals' && last.analysis.sung)) { S.part = own[0]; save('part', S.part); session.net.set({ p: S.part }); }
  if (session.isHost && screen === 'lobby') pickSong(last.id); else drawLobby();
}
const dirOf = (p) => p.slice(0, p.lastIndexOf('/') + 1), wrap = (f, path) => ({ path: path || f.webkitRelativePath || f.name, read: async () => new Uint8Array(await f.arrayBuffer()) });
async function dropped(dt) { // folders arrive as entries that have to be walked
  const roots = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean); if (!roots.length) return [...dt.files].map((f) => wrap(f)); const out = [];
  const walk = async (e) => { if (e.isFile) return out.push(wrap(await new Promise((a, b) => e.file(a, b)), e.fullPath.slice(1))); const r = e.createReader(); for (;;) { const l = await new Promise((a, b) => r.readEntries(a, b)); if (!l.length) break; for (const x of l) await walk(x); } }; for (const e of roots) await walk(e); return out;
}
const levels = new Map(); // charts of a stored song, without loading its audio
function chartsFor(id, info) { const c = info?.charts || engine.cache.get(id)?.charts; if (c) return c; const u = uploads.find((x) => x.id === id); if (!u?.analysis?.files) return null; if (!levels.has(id)) { levels.clear(); levels.set(id, packedCharts(u.analysis, u.duration)); } return levels.get(id); }

// ---- search ---------------------------------------------------------------------
// Looks through the setlist first, then hands the search to sites that carry songs for
// those games. The page itself may not load from other sites, so the file comes back
// through Add songs.
const plainText = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const matches = (i, want) => !want || plainText(want).split(/\s+/).every((w) => plainText(`${i.title} ${i.artist}`).includes(w));
function readLink(s) { let u; try { u = new URL(/^https?:/i.test(s) ? s : 'https://' + s); } catch { return null; } if (!/^(https?:\/\/|www\.|osu\.|youtu\.be|youtube\.|m\.youtube)/i.test(s) || !/^https?:$/.test(u.protocol)) return null; const h = u.hostname.replace(/^(www|m|music)\./, ''); return { url: u.href, site: h === 'youtu.be' || h === 'youtube.com' ? 'youtube' : h === 'osu.ppy.sh' ? 'osu' : 'other' }; }
function drawFound() { // returns the text the setlist should be filtered by
  const q = $('find').value.trim(), box = $('found'), link = q && readLink(q); box.hidden = !q; if (!q) { box.dataset.q = ''; return ''; } if (box.dataset.q === q) return link ? '' : q; box.dataset.q = q;
  const go = (href, textContent) => el('a', { className: 'button', href, target: '_blank', rel: 'noopener noreferrer', textContent }), say = (textContent) => el('p', { textContent }), here = [...SONG_IDS, ...uploads.map((u) => u.id)].some((id) => matches(songInfo(id), q)), e = encodeURIComponent(q);
  // Chorus Encore has no documented link to a search, so the words are copied for pasting instead.
  const tip = say(`On Chorus Encore, paste “${q}” into its search box. Download a song, then press Add songs and pick it.`), chorus = go('https://www.enchor.us/', 'Search Chorus Encore (Clone Hero)'); chorus.onclick = () => { navigator.clipboard?.writeText(q).then(() => { tip.textContent = 'Your search is copied. Paste it into Chorus Encore’s search box, download a song, then press Add songs and pick it.'; }, () => {}); };
  if (link) box.replaceChildren(...(link.site === 'youtube' ? [say('The game can’t take music from YouTube links. If you have the song as a file, press Add songs and it gets a chart automatically.')] : [go(link.url, link.site === 'osu' ? 'Open this beatmap on osu!' : 'Open this link'), say('Download the file there, then press Add songs and pick it.')]));
  else box.replaceChildren(say(here ? 'In your setlist, below. Or look for more:' : 'Not in your setlist. Look for it here:'), go(`https://osu.ppy.sh/beatmapsets?q=${e}`, 'Search osu! beatmaps'), chorus, go(`https://www.fullcombo.net/?s=${e}`, 'Search Fullcombo originals'), tip);
  return link ? '' : q;
}

// ---- lobby ---------------------------------------------------------------------
function drawLobby() {
  if (screen !== 'lobby') return; const multi = session.net.kind !== 'solo', host = session.isHost, cfg = session.cfg, cur = multi && cfg?.song ? cfg.song.id : S.song, info = songInfo(cur) || (cfg?.song && { ...cfg.song, vibe: 'Host’s song' });
  if (info && scene.world !== info.world) scene.setWorld(info.world); const others = session.net.others();
  const want = drawFound(); const list = $('songlist'); list.replaceChildren(...[...SONG_IDS, ...uploads.map((u) => u.id)].filter((id) => matches(songInfo(id), want)).map((id) => { const i = songInfo(id), b = el('button', { className: 'song' + (id === cur ? ' on' : ''), disabled: multi && !host, onclick: () => { engine.ui(); pickSong(id); } }, thumb(i.world), el('strong', { textContent: i.title }), el('small', { textContent: `${i.vibe}, ${Math.round(i.bpm)} bpm` })); return b; }));
  $('drop').querySelector('span').textContent = multi && !host && cfg?.song?.upload && !songInfo(cur) && !session.net.fetchSong ? 'Load the host’s song file' : 'Add songs';
  $('songname').textContent = info?.title || ''; $('songmeta').textContent = info ? `${info.artist}. ${info.credit ? `Charted by ${info.credit}. ` : ''}${WORLDS[info.world]?.name || ''}: ${(WORLDS[info.world]?.blurb || '').toLowerCase()}.` : '';
  $('remove').hidden = !(info?.upload && uploads.some((u) => u.id === cur) && (!multi || host)); $('worlds').hidden = !(info?.upload && uploads.some((u) => u.id === cur) && (!multi || host)); if (!$('worlds').hidden) $('worlds').replaceChildren(...WORLD_IDS.map((w) => el('button', { textContent: WORLDS[w].name, className: w === info.world ? 'on' : '', onclick: () => { const u = uploads.find((x) => x.id === cur); u.world = w; if (u.bytes) shelf.put(u); else shelf.get(cur).then((r) => r && shelf.put({ ...r, world: w })); const c = engine.cache.get(cur); if (c) c.world = w; session.shared = null; pickSong(cur); } })));
  const kids = $('partlist').children; if (!kids.length) $('partlist').replaceChildren(...PARTS.map((p) => el('button', { onclick: () => { engine.ui(); S.part = p; save('part', p); session.net.set({ p }); drawLobby(); } }, portrait(p), el('span', { textContent: PART_NAME[p] }), el('i'))));
  PARTS.forEach((p, i) => { kids[i].className = p === S.part ? 'on' : ''; kids[i].lastChild.textContent = others.filter((o) => o.s.p === p).map((o) => String(o.s.n).slice(0, 14)).join(', '); });
  const ch = chartsFor(cur, info), kind = KIND[uploads.find((u) => u.id === cur)?.analysis.kind || engine.cache.get(cur)?.analysis?.kind], mine = ch?.[S.part][S.diff];
  note('mapnote', !kind || !mine ? '' : !DIFFS.some((d) => ch[S.part][d].own) ? `${PART_NAME[S.part]} is not in this ${kind}, so the game charted it by ear. In it: ${PARTS.filter((p) => DIFFS.some((d) => ch[p][d].own)).map((p) => PART_NAME[p]).join(', ')}.` : mine.own ? (mine.label ? `Original chart: ${mine.label}` : 'Original chart') : 'Made easier or harder from the original chart.');
   $('difflist').replaceChildren(...DIFFS.map((d) => { const lv = ch?.[S.part][d].level || 0, dots = el('i'); for (let i = 0; i < 10; i++) dots.append(el('b', { className: i < lv ? 'f' : '' })); return el('button', { className: d === S.diff ? 'on' : '', onclick: () => { engine.ui(); S.diff = d; save('diff', d); session.net.set({ d }); drawLobby(); } }, DIFF_NAME[d], dots); }));
  $('microw').hidden = S.part !== 'vocals' || !navigator.mediaDevices; $('band').querySelector('h2').textContent = multi ? 'The band' : 'You';
  $('room').replaceChildren(...(multi ? [el('span', { textContent: 'Room code' }), el('b', { textContent: session.code }), ...(session.net.kind === 'server' ? [el('button', { textContent: 'Copy link', onclick: (e) => { const b = e.currentTarget; navigator.clipboard?.writeText(`${location.origin}${location.pathname}#${session.code}`).then(() => { b.textContent = 'Copied'; }, () => {}); } })] : [])] : []));
  $('players').replaceChildren(...(multi ? session.players().map((p) => el('div', { className: 'player' }, Object.assign(el('u'), { style: `background:${COLORS[p.s.c % 8 || 0]}` }), el('div', {}, String(p.s.n || '').slice(0, 14) + (p.id === session.net.me ? ' (you)' : ''), el('small', { textContent: `${PART_NAME[p.s.p] || ''}, ${DIFF_NAME[p.s.d]?.toLowerCase() || ''}` })), el('em', { textContent: p.id === session.host.id ? 'Leader' : p.s.r ? 'Ready' : '' }))) : []));
  $('moderow').hidden = !multi; for (const b of $('moderow').children) { b.className = (cfg?.mode || 'band') === b.dataset.mode ? 'on' : ''; b.disabled = !host; }
  const waiting = others.filter((o) => !o.s.r && o.id !== session.host?.id).length, go = $('go'), live = cfg?.phase === 'play' || cfg?.phase === 'load'; go.disabled = false;
  if (!multi) { go.textContent = 'Play'; note('gonote', `Keys: ${settings.labels().slice(0, 4).join(' ')}${mine?.notes.some((n) => n.lane === 4) ? `, ${settings.labels()[4]} for the ${S.part === 'drums' ? 'kick' : 'wide bar'}` : ''}. Enter for Overdrive.`); }
  else if (host) { go.textContent = 'Start the show'; note('gonote', !session.net.online ? 'Reconnecting' : !others.length ? `Give friends the code ${session.code}. You can start alone and they can drop in.` : waiting ? `Waiting on ${waiting} of ${others.length} to be ready. You can start anyway.` : 'Everyone is ready.'); }
  else if (live) { go.textContent = 'Jump in now'; note('gonote', 'The band is already playing.'); } else { go.textContent = session.me.r ? 'Not ready' : 'Ready'; note('gonote', !session.net.online ? 'Reconnecting' : session.me.r ? 'Waiting for the leader to start.' : 'Pick your part, then hit Ready.'); }
}

async function enter(net, code, creator) {
  note('titlenote', net.kind === 'solo' ? '' : 'Finding the room'); await engine.wake(); session = new Session(net); const mine = session;
  try { await session.join(code, { n: S.name, c: S.color, p: S.part, d: S.diff }, creator); } catch (e) { session.leave(); session = null; note('titlenote', e.message); return; }
  if (session !== mine) return; session.on('change', () => { drawLobby(); if (screen === 'results') drawRank(); }); session.on('cfg', onCfg);
  show('lobby'); $('name').value = S.name; if (session.isHost) { session.setCfg({ mode: 'band' }); pickSong(S.song); } else { drawLobby(); if (session.cfg?.song) preview(session.cfg.song.id); if (session.cfg?.phase === 'load') begin(); }
}
function onCfg({ cfg, old }) {
  if (!cfg || session.net.kind === 'solo') return; if (screen === 'lobby') { drawLobby(); if (cfg.song?.id !== old?.song?.id && !session.isHost) preview(cfg.song.id); }
  if (cfg.phase === 'load' && cfg.run !== old?.run && (screen === 'lobby' || screen === 'results')) begin(); if (cfg.phase === 'play' && loadingRun === cfg.run && screen === 'loading') launch();
}
async function begin() { // load the song, then wait for everyone
  const cfg = session.cfg; loadingRun = cfg.run; session.net.set({ r: false, run: cfg.run }); show('loading'); engine.stop(); $('loadbar').style.width = '0'; $('loadtext').textContent = 'Tuning up'; note('loadnote', 'Your instrument goes quiet when you miss and snaps back when you hit.');
  try { const s = await getPlayable(cfg.song.id, (p) => ($('loadbar').style.width = p * 100 + '%'), S.part); if (cfg.song.world) s.world = cfg.song.world; begin.song = s; begin.mic = null; if (S.mic && S.part === 'vocals') { try { begin.mic = new Mic(); await begin.mic.start(engine.ctx); } catch { begin.mic = null; S.mic = false; $('usemic').checked = false; } } if (session?.cfg?.run !== loadingRun) return; session.loaded(); $('loadtext').textContent = 'Waiting for the band'; if (session.cfg.phase === 'play') launch(); }
  catch (e) { show('lobby'); drawLobby(); note('upnote', e.needFile ? `The leader picked their own song, “${cfg.song.title}”. Load the same file here, then jump in.` : e.message); }
}
function launch() { if (!begin.song || play || session.me.ld !== session.cfg.run) return; startPlay(begin.song, session.toLocal(session.cfg.at) - performance.now() / 1000, session.net.kind === 'solo' ? null : session); }
async function soloStart() {
  show('loading'); engine.stop(); $('loadtext').textContent = 'Tuning up'; note('loadnote', 'Your instrument goes quiet when you miss and snaps back when you hit.'); $('loadbar').style.width = '0';
  try { const s = await getPlayable(S.song, (p) => ($('loadbar').style.width = p * 100 + '%'), S.part); let mic = null; if (S.mic && S.part === 'vocals') { try { mic = new Mic(); await mic.start(engine.ctx); } catch { mic = null; S.mic = false; $('usemic').checked = false; } } begin.mic = mic; startPlay(s, 2.6, null); } catch (e) { show('lobby'); drawLobby(); note('gonote', e.message); }
}
function startPlay(song, lead, sess) {
  show('game'); begin.song = null; scene.parts = []; scene.pops = []; scene.ban = null; scene.shown = 0;
  play = new Play({ engine, scene, song, part: S.part, diff: S.diff, session: sess, settings, mic: begin.mic, auto: window.DEAD?.auto, onEnd: (r) => finish(r, song) }); play.onPause = () => pause(true); play.start(lead);
  if (!load('played') && song.world) { scene.banner('HIT THE LINE', undefined, `${settings.labels().slice(0, 4).join(' ')} OR TAP THE LANES`); save('played', true); }
}
function pause(on) { if (!play) return; if (play.multi) { $('pause').querySelector('h2').textContent = 'The band plays on'; } else { $('pause').querySelector('h2').textContent = 'Paused'; play.pause(on); } $('restart').hidden = play.multi; $('pause').hidden = !on; if (on) $('resume').focus(); }
function quitSong() { play?.stop(); play?.mic?.stop(); play = null; $('pause').hidden = true; if (session?.isHost && session.net.kind !== 'solo') session.setCfg({ phase: 'lobby', at: null }); show('lobby'); drawLobby(); preview(session.cfg?.song?.id || S.song); }

// ---- results ---------------------------------------------------------------------
let last = null;
function finish(r, song) {
  const p = play; p.mic?.stop(); play = null; $('pause').hidden = true; if (r.error) { show('lobby'); drawLobby(); note('gonote', 'Something broke mid-song: ' + r.error.message); return; }
  const k = `${song.id}|${S.part}|${S.diff}`, best = load('best', {}); r.record = !best[k] || r.score > best[k]; if (r.record) save('best', { ...best, [k]: r.score }); r.song = song; r.multi = p.multi; last = r; if (session.isHost && session.net.kind !== 'solo') session.setCfg({ phase: 'results' }); engine.cheer(0.35); show('results'); drawResults();
}
function star(on, gold) { const c = el('canvas', { width: 18, height: 18 }), p = new Px(18, 18); p.group((s) => { const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 3.8 : 8; pts.push([9 + Math.cos(a) * r, 9.6 + Math.sin(a) * r]); } s.poly(pts, hex(on ? (gold ? '#7dfbff' : '#ffd23f') : '#4d3d57')); if (on) s.rect(8, 4, 2, 5, hex('#fff6cf')); }); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.bytes.buffer), 18, 18), 0, 0); return c; }
function drawResults() {
  const r = last, stars = el('div', { className: 'stars' }); stars.setAttribute('aria-label', `${Math.min(5, r.stars)} of 5 stars`); for (let i = 0; i < 5; i++) stars.append(star(i < r.stars, r.stars > 5)); const cell = (v, l) => el('div', {}, el('b', { textContent: v }), el('span', { textContent: l }));
  const lean = Math.abs(r.lean) > 18 ? `You tend to hit about ${Math.round(Math.abs(r.lean))} ms ${r.lean > 0 ? 'late' : 'early'}. Matching the audio delay in Settings can fix that.` : '';
  $('resbox').replaceChildren(el('h2', { textContent: r.full ? 'Full combo!' : r.stars >= 4 ? 'The dead are on their feet' : r.stars >= 2 ? 'Solid set' : 'Rough night, good bones' }), el('p', { textContent: `${r.song.title}, ${PART_NAME[S.part].toLowerCase()}, ${DIFF_NAME[S.diff].toLowerCase()}` }), stars, el('div', { className: 'score', textContent: r.score.toLocaleString('en-US') }), el('p', { textContent: r.record ? 'New personal best' : '' }),
    el('div', { className: 'stats' }, cell(Math.round(r.accuracy * 100) + '%', 'accuracy'), cell(r.best, 'best combo'), cell(r.count.perfect, 'perfect'), cell(r.count.great, 'great'), cell(r.count.ok, 'early or late'), cell(r.count.miss, 'missed'), ...(r.multi ? [cell(r.locks, 'locked in')] : [])), el('div', { className: 'rank', id: 'rank' }), el('p', { textContent: lean }),
    el('div', { className: 'row' }, el('button', { className: 'big', textContent: session.net.kind === 'solo' ? 'Play it again' : session.isHost ? 'Play it again' : 'Ready for more', onclick: () => { if (session.net.kind === 'solo') soloStart(); else if (session.isHost) session.start(); else { session.net.set({ r: true }); toLobby(); } } }), el('button', { textContent: 'Change song or part', onclick: toLobby }))); drawRank();
}
function drawRank() { const box = $('rank'); if (!box || !last?.multi) return; const duel = session.cfg?.mode === 'duel', ps = session.players().filter((p) => p.s.run === loadingRun).sort((a, b) => b.s.s - a.s.s), total = ps.reduce((a, p) => a + (+p.s.s || 0), 0); box.replaceChildren(...(duel ? [] : [el('div', { className: 'player' }, el('u'), 'Band score', el('b', { textContent: total.toLocaleString('en-US') }))]), ...ps.map((p, i) => el('div', { className: 'player' }, Object.assign(el('u'), { style: `background:${COLORS[p.s.c % 8 || 0]}` }), el('div', {}, `${duel ? i + 1 + '. ' : ''}${String(p.s.n).slice(0, 14)}`, el('small', { textContent: `${PART_NAME[p.s.p] || ''}, ${DIFF_NAME[p.s.d]?.toLowerCase() || ''}, ${Math.round((+p.s.ac || 0) * 100)}%${p.s.fin === loadingRun ? '' : ', still playing'}` })), el('b', { textContent: (+p.s.s || 0).toLocaleString('en-US') })))); }
function toLobby() { if (session.isHost && session.net.kind !== 'solo') session.setCfg({ phase: 'lobby', at: null }); show('lobby'); drawLobby(); preview(session.cfg?.song?.id || S.song); }

// ---- settings ----------------------------------------------------------------------
let setFrom = 'title', binding = -1, taps = null;
function openSettings() { setFrom = screen; $('settings').hidden = false; drawSettings(); }
function drawSettings() {
  const slider = (label, v, min, max, st, fn, fmt = (x) => x) => { const out = el('span', { textContent: fmt(v) }), i = el('input', { type: 'range', min, max, step: st, value: v }); i.oninput = () => { fn(+i.value); out.textContent = fmt(+i.value); }; return el('label', { className: 'line' }, el('span', {}, label + ' ', out), i); }, pc = (x) => Math.round(x * 100) + '%';
  $('setbox').replaceChildren(el('h2', { textContent: 'Settings' }), slider('Music', engine.volume.music, 0, 1, 0.05, (v) => { engine.setVolume('music', v); save('volume', engine.volume); }, pc), slider('Sound effects', engine.volume.sfx, 0, 1, 0.05, (v) => { engine.setVolume('sfx', v); save('volume', engine.volume); }, pc), slider('Screen shake', scene.shakeAmt, 0, 1.5, 0.25, (v) => { scene.shakeAmt = v; save('shake', v); }, pc), slider('Audio delay', Math.round(engine.offset * 1000), -150, 300, 5, (v) => { engine.offset = v / 1000; save('offset', engine.offset); }, (v) => v + ' ms'),
    el('p', { textContent: 'Wireless headphones lag behind the picture. Tap along to the clicks and the game will line itself up.' }), el('button', { id: 'cal', textContent: taps ? `Tap on every click (${taps.got.length} of 12)` : 'Measure my delay', onpointerdown: (e) => { if (taps) tapped(e.timeStamp); }, onclick: () => { if (!taps) calibrate(); } }),
    el('h3', { textContent: 'Keys. Click one, then press the key you want.' }), el('div', { id: 'keys' }, ...['Lane 1', 'Lane 2', 'Lane 3', 'Lane 4', 'Kick'].map((n, i) => el('button', { className: binding === i ? 'wait' : '', onclick: (e) => { e.currentTarget.blur(); binding = i; drawSettings(); } }, n, el('span', { textContent: binding === i ? '...' : keyName(settings.keys[i]) })))), el('p', { textContent: 'Gamepads work too: D-pad and face buttons for the lanes, triggers for the kick.' }), el('div', { className: 'row' }, el('button', { className: 'big', textContent: 'Done', onclick: () => { taps = null; binding = -1; $('settings').hidden = true; if (screen === 'lobby') drawLobby(); } })));
}
async function calibrate() { await engine.wake(); engine.stop(); clearTimeout(preview.t); preview.n++; engine.map = null; const t0 = engine.ctx.currentTime + 0.8; taps = { t0, got: [] }; for (let i = 0; i < 16; i++) engine.blip(i % 4 ? 1200 : 1700, 0.05, { type: 'square', vol: 0.3, at: t0 - engine.ctx.currentTime + i * 0.6 }); setTimeout(() => { if (taps?.t0 === t0) { taps = null; drawSettings(); } }, 11500); drawSettings(); }
function tapped(perf) { const h = engine.heard(perf) - taps.t0, d = h - Math.round(h / 0.6) * 0.6; if (h > -0.3) taps.got.push(d); if (taps.got.length >= 12) { const s = taps.got.slice(2).sort((a, b) => a - b); engine.offset = Math.round(((s[4] + s[5]) / 2) * 200) / 200; save('offset', engine.offset); taps = null; drawSettings(); } else $('cal').textContent = `Tap on every click (${taps.got.length} of 12)`; }

// ---- wiring --------------------------------------------------------------------------
async function netFor() { if (window.claude?.use) { const r = roomApi || (roomApi = await RoomNet.available()); return r ? new RoomNet(r) : null; } return (await ServerNet.available()) ? new ServerNet() : null; }
async function goOnline(code, creator) { await engine.wake(); note('titlenote', 'Finding the room'); const n = await netFor(); if (!n) return note('titlenote', window.claude?.use ? 'Playing together needs you to be signed in to Claude on this page.' : 'Playing together needs the game server. Start it with “npm start”.'); enter(n, code, creator); }
$('solo').onclick = () => { engine.ui(); enter(new SoloNet(), '', true); }; $('host').onclick = () => { engine.ui(); goOnline(newCode(), true); };
$('joinform').onsubmit = (e) => { e.preventDefault(); const c = $('code').value.trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(c)) return note('titlenote', 'Room codes are four letters. Ask whoever started the band.'); goOnline(c, false); };
$('opts').onclick = $('opts2').onclick = async () => { await engine.wake(); openSettings(); }; $('leave').onclick = () => { engine.stop(); clearTimeout(preview.t); preview.n = (preview.n || 0) + 1; session?.leave(); session = null; show('title'); if (location.hash) history.replaceState(null, '', location.pathname); };
$('name').oninput = () => { S.name = $('name').value.trim() || 'Bones'; save('name', S.name); session?.net.set({ n: S.name }); }; $('usemic').onchange = (e) => { S.mic = e.target.checked; };
for (const b of $('moderow').children) b.onclick = () => session.setCfg({ mode: b.dataset.mode });
$('go').onclick = () => { engine.ui(); if (session.net.kind === 'solo') return soloStart(); if (session.isHost) return session.start(); if (['play', 'load'].includes(session.cfg?.phase)) return begin(); session.net.set({ r: !session.me.r }); drawLobby(); };
$('find').oninput = drawLobby; for (const id of ['file', 'folder']) $(id).onchange = (e) => { const l = [...e.target.files].map((f) => wrap(f)); e.target.value = ''; addFiles(l); };
$('dropdir').hidden = !('webkitdirectory' in $('folder')) || matchMedia('(pointer: coarse)').matches; $('remove').onclick = () => { const id = session.cfg?.song?.id && session.net.kind !== 'solo' ? session.cfg.song.id : S.song; engine.stop(); engine.cache.delete(id); uploads = uploads.filter((u) => u.id !== id); shelf.del(id); pickSong(SONG_IDS[0]); };
for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, (e) => { e.preventDefault(); $('drop').classList.toggle('over', t === 'dragover' && screen === 'lobby'); if (t === 'drop' && screen === 'lobby') dropped(e.dataTransfer).then(addFiles, (x) => note('upnote', x.message)); });
$('resume').onclick = () => pause(false); $('quit').onclick = quitSong; $('restart').onclick = () => { play?.stop(); play = null; $('pause').hidden = true; soloStart(); }; $('menubtn').onclick = () => pause($('pause').hidden);
addEventListener('keydown', (e) => { if (binding >= 0) { e.preventDefault(); if (e.code !== 'Escape' && e.code !== 'Enter') { const o = settings.keys.indexOf(e.code); if (o >= 0) settings.keys[o] = settings.keys[binding]; settings.keys[binding] = e.code; save('keys', settings.keys); } binding = -1; drawSettings(); return; } if (taps && !e.repeat) { e.preventDefault(); return tapped(e.timeStamp); } if (e.code === 'Escape' && screen === 'game') pause($('pause').hidden); }, true);
document.addEventListener('visibilitychange', () => { if (document.hidden && play && !play.multi) pause(true); });

// Behind the menus the band just jams.
const jam = PARTS.map((part) => ({ part, id: 'm' + part, hits: 0, lane: 1, hitAt: -1e4 }));
function idle(now) {
  requestAnimationFrame(idle); if (screen === 'game') return; const s = engine.playing && preview.song === engine.song ? preview.song : null, t = s ? engine.time(now) : now / 1000;
  let beat = t * 2, energy = 0.62; if (s) { let i = s.beats.findIndex((b) => b > t); if (i < 1) i = 1; beat = i - 1 + (t - s.beats[i - 1]) / (s.beats[i] - s.beats[i - 1]); energy = s.sections.findLast((x) => x.t <= t)?.energy ?? 0.5; }
  const b = Math.floor(beat * 2); if (b !== menuBeat) { menuBeat = b; jam.forEach((m, i) => { if ((b + i) % (i === 2 ? 1 : 2) === 0) { m.hitAt = now; m.lane = (b * 7 + i * 3) % (m.part === 'drums' ? 5 : 4); m.hits++; } m.sing = (b >> 1) % 4 < 3 ? 0.7 : 0; }); }
  const { W, H, cx, hy, port } = scene, title = screen === 'title'; const order = [3, 0, 1, 4, 2], y = Math.round(title ? H * (port ? 0.62 : 0.8) : H * 0.8), gap = port ? W * 0.33 : Math.min(98, W / 5);
  const spots = jam.map((_, i) => { const k = order.indexOf(i) ; return port ? [[cx - gap, y], [cx + gap, y], [cx, y - 26], [cx, y + 40], [-300, 0]][k] : [cx + [0, -1, 1, 2, -2][k] * gap, y - (k > 2 ? 8 : 0)]; }); void hy;
  scene.frame({ menu: title ? 'title' : true, t, beat, energy, level: engine.playing ? engine.level() : [0.5, 0.4, 0.3], band: jam, spots, scroll: true, bare: true }, now);
}
(async () => {
  try { await Promise.all([document.fonts.load('15px "Jersey 10"', 'Ag9'), document.fonts.load('20px "Jersey 10"'), document.fonts.load('24px "Jacquard 24"'), document.fonts.load('15px "Jersey 15"')]); scene = new Scene($('view')); } catch (e) { show('title'); note('titlenote', e.message); document.querySelector('.menu').hidden = true; return; }
  scene.shakeAmt = load('shake', 1); uploads = (await shelf.all()).sort((a, b) => a.title.localeCompare(b.title)); window.DEAD = { ...(window.DEAD || {}), engine, scene, get play() { return play; }, get session() { return session; }, S };
  requestAnimationFrame(idle); const h = location.hash.slice(1).toUpperCase(); if (/^[A-Z]{4}$/.test(h)) { $('code').value = h; note('titlenote', `You have been invited to room ${h}. Press Join.`); }
})();
