import { h, clear, num, fmtDate, plural, startOfDay, MUSCLES, TYPES, typeLabel, clockCompact } from './util.js';
import { S, getExercise, saveExercise, renameExercise, exerciseSessions, typeOf, setSummary, setVolume, e1rm, loadOf, bodyWeightAt } from './store.js';
import { sheet, toast, empty } from './ui.js';
import { lineChart } from './charts.js';
import { header } from './workouts.js';

const back = () => { if (history.length > 1) history.back(); else location.hash = '#/workouts'; };

/** Edit an exercise's name, muscle group and type. `onSaved(newName)` runs after saving. */
export function editExerciseSheet(name, onSaved) {
  const def = getExercise(name) || { name, group: 'Other', type: typeOf(name) };
  sheet('Edit exercise', (close) => {
    let group = def.group, type = def.type || 'normal';
    const nameInput = h('input', { value: name, autocapitalize: 'words', 'aria-label': 'Exercise name' });
    const hint = h('p', { class: 'sub' }, TYPES.find((t) => t.id === type).hint);
    const typeSelect = h('select', { onchange: (e) => { type = e.target.value; hint.textContent = TYPES.find((t) => t.id === type).hint; } },
      TYPES.map((t) => h('option', { value: t.id, selected: t.id === type }, t.label)));
    return h('div', { class: 'stack' },
      h('label', {}, 'Name', nameInput),
      h('label', {}, 'Muscle group', h('select', { onchange: (e) => { group = e.target.value; } },
        MUSCLES.map((m) => h('option', { value: m, selected: m === group }, m)))),
      h('label', {}, 'Format', typeSelect), hint,
      h('p', { class: 'sub' }, 'Renaming changes every past workout. If the new name already exists, the two exercises are merged.'),
      h('button', { class: 'btn primary', onclick: async () => {
        const newName = nameInput.value.trim();
        if (!newName) { toast('Enter a name'); return; }
        def.group = group; def.type = type;
        await saveExercise(def);
        if (newName !== name) await renameExercise(name, newName);
        close(); toast('Exercise saved'); onSaved?.(newName);
      } }, 'Save'));
  });
}

/** Everything logged for one exercise. */
export function renderExercise(root, name) {
  const type = typeOf(name);
  const def = getExercise(name);
  const sessions = exerciseSessions(name);
  const edit = h('button', { class: 'icon-btn', 'aria-label': 'Edit exercise', onclick: () => editExerciseSheet(name, (n) => { location.replace(`#/exercise/${encodeURIComponent(n)}`); }) }, '✎');
  root.append(header(name, edit, h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: back }, '‹')),
    h('div', { class: 'sub tight' }, `${def?.group || 'Other'} · ${typeLabel(type)}`));
  if (!sessions.length) { root.append(empty('Nothing logged yet', 'Sets show up here once you check them off.')); return; }

  const asc = [...sessions].reverse();
  const stat = (title, value) => h('div', { class: 'stat' }, h('div', { class: 'stat-v num' }, value), h('div', { class: 'sub' }, title));
  let chartPts, unit, stats, sessionTotal;

  if (type === 'cardio') {
    const dist = (se) => se.sets.reduce((a, s) => a + (s.distance || 0), 0);
    const secs = (se) => se.sets.reduce((a, s) => a + (s.seconds || 0), 0);
    chartPts = asc.map((se) => ({ t: startOfDay(se.date), v: dist(se) })).filter((p) => p.v > 0);
    unit = sessions.flatMap((se) => se.sets).find((s) => s.distanceUnit)?.distanceUnit || 'mi';
    const best = sessions.reduce((a, se) => (dist(se) > dist(a) ? se : a), sessions[0]);
    stats = [stat('Sessions', sessions.length), stat('Total distance', `${num(sessions.reduce((a, se) => a + dist(se), 0))} ${unit}`), stat('Longest', `${num(dist(best))} ${unit}`)];
    sessionTotal = (se) => `${clockCompact(secs(se))} · ${num(dist(se))} ${unit}`;
  } else if (type === 'isometric') {
    const hold = (se) => se.sets.reduce((a, s) => a + (s.seconds || 0), 0);
    const longest = (se) => Math.max(0, ...se.sets.map((s) => s.seconds || 0));
    chartPts = asc.map((se) => ({ t: startOfDay(se.date), v: longest(se) })).filter((p) => p.v > 0);
    unit = 'sec';
    stats = [stat('Sessions', sessions.length), stat('Longest hold', clockCompact(Math.max(...sessions.map(longest)))), stat('Total time held', clockCompact(sessions.reduce((a, se) => a + hold(se), 0)))];
    sessionTotal = (se) => `${clockCompact(hold(se))} held`;
  } else {
    const best1 = (se) => Math.max(0, ...se.sets.map((s) => e1rm(s, se.date) || 0));
    const vol = (se) => se.sets.reduce((a, s) => a + setVolume(s, se.date), 0);
    const reps = (se) => Math.max(0, ...se.sets.map((s) => s.reps || 0));
    const added = sessions.some((se) => se.sets.some((s) => s.weight > 0));
    const useReps = type === 'bodyweight' && !added;
    chartPts = asc.map((se) => ({ t: startOfDay(se.date), v: useReps ? reps(se) : best1(se) })).filter((p) => p.v > 0);
    unit = useReps ? 'reps' : 'lb';
    const all = sessions.flatMap((se) => se.sets.map((s) => ({ s, date: se.date })));
    const heaviest = all.filter((x) => x.s.reps).sort((a, b) => (b.s.weight || 0) - (a.s.weight || 0) || b.s.reps - a.s.reps)[0];
    stats = [stat('Sessions', sessions.length),
      stat(useReps ? 'Best reps' : 'Best est. 1RM', useReps ? Math.max(...sessions.map(reps)) : `${Math.round(Math.max(...sessions.map(best1)))} lb`),
      stat(type === 'bodyweight' ? 'Most added' : 'Heaviest set', heaviest ? setSummary(heaviest.s, type) : '—')];
    sessionTotal = (se) => `${Math.round(vol(se)).toLocaleString()} lb`;
  }

  root.append(h('div', { class: 'stack' },
    chartPts.length >= 2 ? h('div', { class: 'card pad' }, lineChart(chartPts, { unit })) : null,
    h('div', { class: 'stats' }, stats),
    type === 'bodyweight' ? h('p', { class: 'sub' }, `Volume counts your body weight plus any added weight (currently ${num(bodyWeightAt(Date.now()))} lb).`) : null,
    h('h3', { class: 'section-title' }, `${plural(sessions.reduce((a, se) => a + se.sets.length, 0), 'set')} in ${plural(sessions.length, 'session')}`),
    sessions.map((se) => h('div', { class: 'card ex-session' },
      h('a', { class: 'ex-session-head', href: `#/workout/${se.workout.id}` },
        h('span', { class: 'grow' }, h('div', { class: 'strong' }, fmtDate(se.date)), h('div', { class: 'sub' }, se.workout.name)),
        h('span', { class: 'sub num' }, sessionTotal(se))),
      se.sets.map((s, i) => h('div', { class: 'ex-set' }, h('span', { class: 'set-n' }, i + 1), h('span', { class: 'num' }, setSummary(s, type))))))));
}
