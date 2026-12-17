import { h, clear, num, duration, parseDuration, parseNum, fmtMonth, fmtShort, fmtDate, plural, toLocalInput, fromLocalInput,
  formatClock, clockFromDigits, typeLabel, clockCompact } from './util.js';
import { S, sortedWorkouts, createWorkout, removeWorkout, getWorkout, touchWorkout, exerciseGroups, volume, holdSeconds,
  lastTime, setSummary, groupOf, typeOf, isDone, doneSets, newSet, activeWorkout, bodyWeightAt } from './store.js';
import { sheet, confirmDialog, empty, toast, onLeave } from './ui.js';
import { pickExercise } from './picker.js';
import { editExerciseSheet } from './exercise.js';
import * as timer from './timer.js';

// ---------- shared bits ----------

export function header(title, right, left) {
  return h('div', { class: 'page-head' }, left || null, h('h1', {}, title), h('span', { class: 'spacer' }), right || null);
}

export function backupNudge() {
  const last = S.meta.lastBackup;
  const days = last ? (Date.now() - last) / 86400000 : Infinity;
  if (days < 14) return null;
  return h('a', { class: 'nudge', href: '#/data' }, last ? `Last backup ${Math.floor(days)} days ago.` : 'You haven’t backed up yet.', ' Tap to back up your data →');
}

const elapsed = (start) => duration(Math.max(0, (Date.now() - start) / 1000));

/** "Workout in progress" bar shown on every page except that workout's own page. */
export function activePill(exceptId) {
  const aw = activeWorkout();
  if (!aw || aw.id === exceptId) return null;
  const t = h('span', { class: 'num strong' }, elapsed(aw.date));
  const iv = setInterval(() => { t.textContent = elapsed(aw.date); }, 1000);
  onLeave(() => clearInterval(iv));
  return h('a', { class: 'active-pill', href: `#/workout/${aw.id}` }, h('span', { class: 'live-dot' }),
    h('span', { class: 'grow' }, `${aw.name || 'Workout'} in progress`), t, h('span', {}, '›'));
}

// ---------- list ----------

export function renderWorkoutList(root) {
  let query = '';
  const listEl = h('div', { class: 'stack' });

  const draw = () => {
    clear(listEl);
    const q = query.trim().toLowerCase();
    const all = sortedWorkouts().filter((w) => !q || w.name.toLowerCase().includes(q) || w.sets.some((s) => s.exercise.toLowerCase().includes(q)));
    if (!all.length) { listEl.append(empty(S.workouts.length ? 'No matches' : 'No workouts yet', 'Tap + to start your first workout.')); return; }
    let month = '', card = null;
    for (const w of all) {
      const m = fmtMonth(w.date);
      if (m !== month) { month = m; listEl.append(h('h3', { class: 'section-title' }, m)); card = h('div', { class: 'card list' }); listEl.append(card); }
      const done = doneSets(w), vol = volume(w), exCount = new Set(done.map((s) => s.order)).size;
      card.append(h('a', { class: 'list-row', href: `#/workout/${w.id}` },
        h('span', { class: 'grow' },
          h('div', { class: 'strong' }, w.name, w.active && !w.end ? h('span', { class: 'tag' }, 'In progress') : null),
          h('div', { class: 'sub' }, `${plural(exCount, 'exercise')} · ${plural(done.length, 'set')}${vol > 0 ? ` · ${Math.round(vol).toLocaleString()} lb` : ''}`)),
        h('span', { class: 'sub' }, fmtShort(w.date))));
    }
  };

  const recent = () => {
    const seen = new Set(), out = [];
    for (const w of sortedWorkouts()) {
      if (!w.sets.length) continue;
      const k = w.name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); out.push(w);
      if (out.length === 8) break;
    }
    return out;
  };

  const start = async (template) => {
    const w = { name: template?.name || 'Workout', date: Date.now(), end: null, active: true, note: '', sets: [] };
    if (template) {
      // Same exercises, sets and numbers as last time, but nothing counts until you check it off.
      w.sets = template.sets.filter(isDone).map((s) => newSet(s.exercise, s.order, s.setNumber, typeOf(s.exercise), s));
    }
    await createWorkout(w);
    location.hash = `#/workout/${w.id}`;
  };

  const plus = () => sheet('Start a workout', (close) => h('div', { class: 'stack' },
    h('button', { class: 'btn primary', onclick: () => { close(); start(null); } }, 'Empty workout'),
    recent().length ? h('h3', { class: 'section-title' }, 'Repeat a recent workout') : null,
    h('div', { class: 'card list' }, recent().map((t) => h('button', { class: 'list-row', onclick: () => { close(); start(t); } },
      h('span', { class: 'grow' }, h('div', { class: 'strong' }, t.name), h('div', { class: 'sub' }, fmtDate(t.date))),
      h('span', { class: 'sub' }, plural(new Set(doneSets(t).map((s) => s.order)).size, 'exercise')))))));

  root.append(
    header('Workouts', h('button', { class: 'icon-btn accent', 'aria-label': 'New workout', onclick: plus }, '＋')),
    backupNudge(),
    h('input', { type: 'search', class: 'search', placeholder: 'Search workout or exercise', oninput: (e) => { query = e.target.value; draw(); } }),
    listEl);
  draw();
}

// ---------- rest timer sheet ----------

export function restSheet(onClose) {
  sheet('Rest timer', (close) => {
    const mmss = (s) => duration(s);
    const customInput = h('input', { placeholder: 'm:ss  (e.g. 2:30)', inputmode: 'numeric', 'aria-label': 'Custom rest length', value: mmss(timer.settings.seconds) });
    const autoInput = h('input', { inputmode: 'numeric', 'aria-label': 'Automatic rest length', value: mmss(timer.settings.seconds),
      onchange: (e) => {
        const v = parseDuration(e.target.value);
        if (v && v > 0) { timer.settings.seconds = Math.round(v); } else toast('Enter a length like 1:30');
        e.target.value = mmss(timer.settings.seconds);
      } });
    return h('div', { class: 'stack' },
      h('div', { class: 'grid3' }, [30, 60, 90, 120, 180, 240].map((s) => h('button', { class: 'btn', onclick: () => { timer.start(s); close(); } }, mmss(s)))),
      h('div', { class: 'row gap' },
        h('label', { class: 'grow' }, 'Custom length', customInput),
        h('button', { class: 'btn primary', style: { flex: '0 0 auto', alignSelf: 'flex-end' }, onclick: () => {
          const v = parseDuration(customInput.value);
          if (!v || v <= 0) { toast('Enter a length like 2:30'); return; }
          timer.start(Math.round(v)); close();
        } }, 'Start')),
      h('h3', { class: 'section-title' }, 'Automatic rest'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: timer.settings.auto, onchange: (e) => { timer.settings.auto = e.target.checked; } }),
        'Start the timer when I check off a set'),
      h('label', {}, 'Automatic rest length (m:ss)', autoInput),
      timer.isRunning() ? h('button', { class: 'btn danger', onclick: () => { timer.cancel(); close(); } }, 'Stop timer') : null);
  }, { onClose });
}

// ---------- editor ----------

export function renderWorkoutEditor(root, id) {
  const w = getWorkout(id);
  if (!w) { root.append(empty('Workout not found'), h('a', { class: 'btn', href: '#/workouts' }, 'Back')); return; }
  const body = h('div', { class: 'stack' });
  const save = () => touchWorkout(w);

  const summary = h('div', { class: 'sub' });
  const updateSummary = () => {
    const done = doneSets(w), vol = volume(w), hold = holdSeconds(w);
    summary.textContent = `${plural(done.length, 'set')} logged` + (vol > 0 ? ` · ${Math.round(vol).toLocaleString()} lb` : '') + (hold > 0 ? ` · ${clockCompact(hold)} held` : '')
      + (done.length < w.sets.length ? ` · ${w.sets.length - done.length} not checked off` : '');
  };

  const renumber = () => {
    const by = new Map();
    for (const s of [...w.sets].sort((a, b) => a.setNumber - b.setNumber)) { if (!by.has(s.order)) by.set(s.order, []); by.get(s.order).push(s); }
    for (const list of by.values()) list.forEach((s, i) => { s.setNumber = i + 1; });
  };

  const addSet = (g) => {
    const type = typeOf(g.name), last = g.sets[g.sets.length - 1];
    w.sets.push(newSet(g.name, g.order, (last?.setNumber || 0) + 1, type, last));
    save(); draw();
  };

  const addExercise = async () => {
    const pick = await pickExercise();
    if (!pick) return;
    const order = Math.max(-1, ...w.sets.map((s) => s.order)) + 1;
    w.sets.push(newSet(pick.name, order, 1, pick.type, null));
    save(); draw();
  };

  const exerciseMenu = (g) => sheet(g.name, (close) => h('div', { class: 'stack' },
    h('button', { class: 'btn', onclick: () => { close(); location.hash = `#/exercise/${encodeURIComponent(g.name)}`; } }, 'View all sets ever logged'),
    h('button', { class: 'btn', onclick: () => { close(); editExerciseSheet(g.name, () => draw()); } }, 'Edit name, muscle group or format'),
    h('button', { class: 'btn danger', onclick: () => { w.sets = w.sets.filter((s) => s.order !== g.order); save(); close(); draw(); } }, 'Remove exercise from workout')));

  // ----- one set -----
  const setRow = (g, s, type) => {
    const block = h('div', { class: 'set-block' + (isDone(s) ? ' done' : '') });

    const numField = (get, set, label, int) => h('input', {
      class: 'field', inputmode: int ? 'numeric' : 'decimal', value: String(get() ?? 0), 'aria-label': label,
      onfocus: (e) => { const t = e.target; setTimeout(() => { try { t.setSelectionRange(0, t.value.length); } catch { /* ignore */ } }, 0); },
      oninput: (e) => { const v = parseNum(e.target.value); set(v == null ? 0 : int ? Math.round(v) : v); save(); updateSummary(); },
      onblur: (e) => { if (e.target.value.trim() === '') e.target.value = '0'; },
    });
    const clockField = () => h('input', {
      class: 'field clock', inputmode: 'numeric', placeholder: '00:00:00.00', value: s.seconds != null ? formatClock(s.seconds) : '', 'aria-label': 'Time (hours, minutes, seconds)',
      oninput: (e) => { const r = clockFromDigits(e.target.value); e.target.value = r.text; s.seconds = r.seconds; save(); updateSummary(); },
      onchange: (e) => { e.target.value = formatClock(s.seconds); },
    });

    const chk = h('button', {
      class: 'check-btn' + (isDone(s) ? ' on' : ''), type: 'button', 'aria-label': 'Mark set complete', 'aria-pressed': String(isDone(s)),
      onclick: () => {
        s.done = !isDone(s);
        chk.classList.toggle('on', s.done); chk.setAttribute('aria-pressed', String(s.done));
        block.classList.toggle('done', s.done);
        save(); updateSummary();
        timer.unlockAudio();
        if (s.done && timer.settings.auto) timer.start(timer.settings.seconds);
      },
    }, '✓');
    const del = h('button', { class: 'icon-btn small', 'aria-label': 'Delete set', onclick: () => { w.sets = w.sets.filter((x) => x !== s); renumber(); save(); draw(); } }, '✕');
    const n = h('span', { class: 'set-n' }, s.setNumber);

    if (type === 'cardio' || type === 'isometric') {
      block.append(h('div', { class: 'set-row' }, n, clockField(), chk, del));
      if (type === 'cardio') {
        block.append(h('div', { class: 'set-row sub-row' }, h('span', { class: 'set-n' }),
          h('div', { class: 'with-unit' }, numField(() => s.distance, (v) => { s.distance = v; }, 'Distance')),
          h('input', { class: 'field narrow', value: s.distanceUnit || 'mi', autocapitalize: 'none', 'aria-label': 'Distance unit',
            oninput: (e) => { s.distanceUnit = e.target.value.trim() || null; save(); } })));
      } else {
        block.append(h('div', { class: 'set-row sub-row' }, h('span', { class: 'set-n' }), h('span', { class: 'sub' }, 'Added weight'),
          h('div', { class: 'with-unit' }, numField(() => s.weight, (v) => { s.weight = v; }, 'Added weight'), h('span', {}, 'lb'))));
      }
      return block;
    }

    block.append(h('div', { class: 'set-row' }, n,
      h('div', { class: 'with-unit' }, type === 'bodyweight' ? h('span', { class: 'bw-tag' }, 'BW +') : null,
        numField(() => s.weight, (v) => { s.weight = v; }, type === 'bodyweight' ? 'Added weight' : 'Weight'), h('span', {}, 'lb')),
      h('span', { class: 'times' }, '×'),
      h('div', { class: 'with-unit' }, numField(() => s.reps, (v) => { s.reps = v; }, 'Reps', true), h('span', {}, 'reps')),
      chk, del));
    return block;
  };

  // ----- finish -----
  const finish = async () => {
    const pending = w.sets.filter((s) => !isDone(s));
    if (pending.length === w.sets.length) {
      if (await confirmDialog('No sets are checked off, so nothing would be logged. Discard this workout?', { ok: 'Discard workout', danger: true })) {
        await removeWorkout(w); timer.cancel(); location.hash = '#/workouts';
      }
      return;
    }
    if (pending.length) {
      const msg = `${pending.length} unchecked ${pending.length === 1 ? 'set' : 'sets'} will be removed and not logged.`;
      if (!(await confirmDialog(msg, { ok: 'Finish workout' }))) return;
      w.sets = w.sets.filter(isDone); renumber();
    }
    w.end = Date.now(); w.active = false; save(); timer.cancel();
    toast('Workout saved'); location.hash = '#/workouts';
  };

  const clockEl = h('div', { class: 'workout-clock num' }, '');
  const draw = () => {
    clear(body);
    const live = w.active && !w.end;
    clockEl.textContent = live ? elapsed(w.date) : '';
    body.append(
      h('div', { class: 'card stack pad' },
        h('input', { class: 'title-input', value: w.name, placeholder: 'Workout name', oninput: (e) => { w.name = e.target.value; save(); } }),
        live ? h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'sub' }, 'Workout time'), clockEl)) : null,
        h('label', {}, 'Started',
          h('input', { type: 'datetime-local', value: toLocalInput(w.date), onchange: (e) => { const t = fromLocalInput(e.target.value); if (!Number.isNaN(t)) { w.date = t; save(); draw(); } } })),
        w.end ? h('div', { class: 'sub' }, `Duration ${Math.max(0, Math.round((w.end - w.date) / 60000))} min`) : null,
        summary),
      h('div', { class: 'row gap' },
        h('button', { class: 'btn', onclick: () => { timer.start(timer.settings.seconds); } }, `⏱ Start rest · ${duration(timer.settings.seconds)}`),
        h('button', { class: 'btn', style: { flex: '0 0 auto' }, onclick: () => restSheet(draw) }, 'Rest settings')));

    for (const g of exerciseGroups(w)) {
      const type = typeOf(g.name), last = lastTime(g.name, w.date, w);
      body.append(h('div', { class: 'card stack pad' },
        h('div', { class: 'row' },
          h('a', { class: 'grow ex-link', href: `#/exercise/${encodeURIComponent(g.name)}` },
            h('div', { class: 'strong' }, g.name, h('span', { class: 'chev' }, ' ›')), h('div', { class: 'sub' }, `${groupOf(g.name)} · ${typeLabel(type)}`)),
          h('button', { class: 'icon-btn', 'aria-label': 'Exercise options', onclick: () => exerciseMenu(g) }, '⋯')),
        type === 'bodyweight' ? h('div', { class: 'sub' }, `Volume counts your body weight (${num(bodyWeightAt(w.date))} lb) plus the added weight you enter.`) : null,
        last ? h('div', { class: 'sub' }, `Last time (${fmtShort(last.date)}): ${last.sets.map((x) => setSummary(x, type)).join('  ·  ')}`) : null,
        g.sets.map((s) => setRow(g, s, type)),
        h('button', { class: 'btn', onclick: () => addSet(g) }, '＋ Add set')));
    }

    body.append(
      h('button', { class: 'btn primary', onclick: addExercise }, '＋ Add exercise'),
      h('div', { class: 'card stack pad' }, h('label', {}, 'Notes', h('textarea', { rows: 2, value: w.note || '', oninput: (e) => { w.note = e.target.value; save(); } }))),
      w.end
        ? h('button', { class: 'btn', onclick: () => { w.end = null; w.active = true; save(); draw(); } }, 'Reopen workout')
        : h('button', { class: 'btn primary', onclick: finish }, 'Finish workout'),
      h('button', { class: 'btn danger', onclick: async () => {
        if (await confirmDialog('Delete this workout? This can’t be undone.', { ok: 'Delete', danger: true })) { await removeWorkout(w); timer.cancel(); location.hash = '#/workouts'; }
      } }, 'Delete workout'));
    updateSummary();
  };

  const iv = setInterval(() => { if (w.active && !w.end) clockEl.textContent = elapsed(w.date); }, 1000);
  onLeave(() => clearInterval(iv));

  root.append(
    header(w.name || 'Workout', h('button', { class: 'icon-btn', 'aria-label': 'Rest timer', onclick: () => restSheet(draw) }, '⏱'),
      h('a', { class: 'icon-btn', href: '#/workouts', 'aria-label': 'Back' }, '‹')),
    body);
  draw();
}
