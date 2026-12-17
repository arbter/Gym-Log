import { h, clear, num, startOfDay, kindInfo, KINDS, clockCompact } from './util.js';
import { S, measurementsOf, e1rm, groupOf, typeOf, doneSets, exerciseSessions, setVolume, setSummary } from './store.js';
import { segmented } from './ui.js';
import { lineChart, barList } from './charts.js';
import { pickExercise } from './picker.js';
import { header } from './workouts.js';

const RANGES = [{ value: '3M', label: '3M', months: 3 }, { value: '6M', label: '6M', months: 6 }, { value: '1Y', label: '1Y', months: 12 }, { value: 'All', label: 'All', months: null }];
const cutoff = (r) => {
  const m = RANGES.find((x) => x.value === r).months;
  if (!m) return null;
  const d = new Date(); d.setMonth(d.getMonth() - m); return d.getTime();
};

const state = { mode: 'Lifts', range: '1Y', exercise: 'Barbell Bench Press', metric: 'Est. 1RM', kind: 'Body weight' };

export function renderProgress(root) {
  const content = h('div', { class: 'stack' });
  const draw = () => {
    clear(content);
    if (state.mode === 'Lifts') lifts(content, draw);
    else if (state.mode === 'Muscles') muscles(content);
    else bodyMetrics(content);
  };
  root.append(
    header('Progress'),
    h('div', { class: 'stack' },
      segmented(['Lifts', 'Muscles', 'Body'], state.mode, (v) => { state.mode = v; draw(); }),
      segmented(RANGES, state.range, (v) => { state.range = v; draw(); }),
      content));
  draw();
}

function stat(title, value) { return h('div', { class: 'stat' }, h('div', { class: 'stat-v num' }, value), h('div', { class: 'sub' }, title)); }

const METRICS = {
  normal: { 'Est. 1RM': ['e1rm', 'lb'], 'Top weight': ['top', 'lb'], Volume: ['volume', 'lb'], 'Best reps': ['reps', 'reps'] },
  bodyweight: { 'Best reps': ['reps', 'reps'], 'Est. 1RM': ['e1rm', 'lb'], 'Added weight': ['top', 'lb'], Volume: ['volume', 'lb'] },
  isometric: { 'Longest hold': ['longest', 'sec'], 'Total time': ['total', 'sec'] },
  cardio: { Distance: ['distance', ''], Time: ['total', 'sec'] },
};

function lifts(el, redraw) {
  const type = typeOf(state.exercise);
  const metrics = METRICS[type];
  if (!metrics[state.metric]) state.metric = Object.keys(metrics)[0];

  const byDay = new Map();
  for (const se of exerciseSessions(state.exercise)) {
    const k = startOfDay(se.date);
    const d = byDay.get(k) || { t: k, e1rm: 0, top: 0, volume: 0, reps: 0, longest: 0, total: 0, distance: 0 };
    for (const set of se.sets) {
      const est = e1rm(set, se.date);
      if (est && type !== 'isometric' && type !== 'cardio') d.e1rm = Math.max(d.e1rm, est);
      if (set.weight) d.top = Math.max(d.top, set.weight);
      d.volume += setVolume(set, se.date);
      d.reps = Math.max(d.reps, set.reps || 0);
      d.longest = Math.max(d.longest, set.seconds || 0);
      d.total += set.seconds || 0;
      d.distance += set.distance || 0;
    }
    byDay.set(k, d);
  }
  const sessions = [...byDay.values()].sort((a, b) => a.t - b.t);
  if (type === 'bodyweight' && sessions.length && sessions.every((x) => x.top === 0) && state.metric === 'Est. 1RM') state.metric = 'Best reps';
  const [key, unit] = metrics[state.metric];
  const c = cutoff(state.range);
  const pts = sessions.filter((x) => (c == null || x.t >= c) && x[key] > 0).map((x) => ({ t: x.t, v: x[key] }));

  const all = exerciseSessions(state.exercise).flatMap((se) => se.sets);
  const heaviest = all.filter((x) => x.reps).sort((a, b) => (b.weight || 0) - (a.weight || 0) || b.reps - a.reps)[0];
  const best1rm = Math.max(0, ...sessions.map((x) => x.e1rm));
  const stats = type === 'normal' || type === 'bodyweight'
    ? [stat('Sessions', sessions.length), stat('Best est. 1RM', best1rm ? `${Math.round(best1rm)} lb` : '—'), stat(type === 'bodyweight' ? 'Most added' : 'Heaviest set', heaviest ? setSummary(heaviest, type) : '—')]
    : type === 'isometric'
      ? [stat('Sessions', sessions.length), stat('Longest hold', clockCompact(Math.max(0, ...sessions.map((x) => x.longest)))), stat('Total held', clockCompact(sessions.reduce((a, x) => a + x.total, 0)))]
      : [stat('Sessions', sessions.length), stat('Total distance', num(sessions.reduce((a, x) => a + x.distance, 0))), stat('Total time', clockCompact(sessions.reduce((a, x) => a + x.total, 0)))];

  el.append(
    h('button', { class: 'picker-btn', onclick: async () => { const p = await pickExercise({ title: 'Choose exercise', allowCreate: false }); if (p) { state.exercise = p.name; redraw(); } } },
      h('span', {}, state.exercise), h('span', { class: 'sub' }, '⌄')),
    segmented(Object.keys(metrics), state.metric, (v) => { state.metric = v; redraw(); }),
    h('div', { class: 'card pad' }, pts.length >= 2 ? lineChart(pts, { unit }) : h('p', { class: 'sub center' }, 'Not enough sessions in this range for this metric.')),
    h('div', { class: 'stats' }, stats),
    h('a', { class: 'btn', href: `#/exercise/${encodeURIComponent(state.exercise)}` }, 'See every set'));
}

function muscles(el) {
  const c = cutoff(state.range);
  const counts = new Map();
  let first = Infinity;
  for (const w of S.workouts) {
    if (c != null && w.date < c) continue;
    for (const s of doneSets(w)) {
      const g = groupOf(s.exercise);
      if (g === 'Cardio' || typeOf(s.exercise) === 'cardio') continue;
      counts.set(g, (counts.get(g) || 0) + 1);
      first = Math.min(first, w.date);
    }
  }
  if (!counts.size) { el.append(h('p', { class: 'sub center pad' }, 'No sets in this range.')); return; }
  const weeks = Math.max(1, (Date.now() - (c ?? first)) / (7 * 86400000));
  const rows = [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  el.append(
    h('h3', { class: 'section-title' }, 'Working sets per muscle group'),
    h('div', { class: 'card pad' }, barList(rows)),
    h('h3', { class: 'section-title' }, 'Average per week'),
    h('div', { class: 'card list' }, rows.map((r) => h('div', { class: 'list-row' }, h('span', { class: 'grow' }, r.label), h('span', { class: 'num sub' }, `${(r.value / weeks).toFixed(1)} sets/wk`)))));
}

function bodyMetrics(el) {
  const k = kindInfo(state.kind);
  const c = cutoff(state.range);
  const pts = measurementsOf(k.name).filter((m) => c == null || m.date >= c).map((m) => ({ t: m.date, v: m.value }));
  el.append(
    h('label', {}, 'Measurement', h('select', { onchange: (e) => { state.kind = e.target.value; clear(el); bodyMetrics(el); } },
      KINDS.filter((x) => x.name !== 'Height').map((x) => h('option', { value: x.name, selected: x.name === state.kind }, x.name)))),
    h('div', { class: 'card pad' }, pts.length >= 2 ? lineChart(pts, { unit: k.unit }) : h('p', { class: 'sub center' }, `Log at least two ${k.name.toLowerCase()} entries in this range.`)));
  if (pts.length >= 2) {
    const vs = pts.map((p) => p.v), diff = pts.at(-1).v - pts[0].v;
    el.append(h('div', { class: 'stats' },
      stat('Latest', `${num(pts.at(-1).v)} ${k.unit}`),
      stat('Change', `${diff >= 0 ? '+' : '−'}${num(Math.abs(diff))}`),
      stat('Low / High', `${num(Math.min(...vs))} / ${num(Math.max(...vs))}`)));
  }
}
