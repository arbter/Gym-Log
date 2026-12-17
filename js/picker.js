import { h, clear, MUSCLES, TYPES, plural } from './util.js';
import { S, exerciseCounts, saveExercise } from './store.js';
import { sheet, chips } from './ui.js';

/** Resolves to { name, type } or null if dismissed. The search box and filters stay pinned at the top. */
export function pickExercise({ title = 'Add exercise', allowCreate = true } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const counts = exerciseCounts();
    let query = '', group = 'All';

    sheet(title, (close) => {
      const list = h('div', { class: 'list picker-list' });
      const create = h('div', { class: 'stack create-box' });
      let newGroup = 'Other', newType = 'normal';

      const choose = (name, type) => { done({ name, type }); close(); };

      const render = () => {
        const q = query.trim().toLowerCase();
        const items = S.exercises
          .filter((e) => (group === 'All' || e.group === group) && (!q || e.name.toLowerCase().includes(q)))
          .sort((a, b) => (counts.get(b.name) || 0) - (counts.get(a.name) || 0) || a.name.localeCompare(b.name));
        clear(list);
        for (const e of items) {
          list.append(h('button', { class: 'list-row', onclick: () => choose(e.name, e.type || 'normal') },
            h('span', { class: 'grow' }, h('div', {}, e.name), h('div', { class: 'sub' }, e.group)),
            counts.get(e.name) ? h('span', { class: 'sub' }, plural(counts.get(e.name), 'set')) : null));
        }
        if (!items.length) list.append(h('p', { class: 'sub pad' }, 'No matches.'));

        clear(create);
        const exists = S.exercises.some((e) => e.name.toLowerCase() === q);
        if (allowCreate && q && !exists) {
          const name = query.trim();
          create.append(
            h('div', { class: 'row gap wrap' },
              h('label', { class: 'grow' }, 'Muscle group',
                h('select', { onchange: (e) => { newGroup = e.target.value; } },
                  MUSCLES.map((m) => h('option', { value: m, selected: m === newGroup }, m)))),
              h('label', { class: 'grow' }, 'Type',
                h('select', { onchange: (e) => { newType = e.target.value; } },
                  TYPES.map((t) => h('option', { value: t.id, selected: t.id === newType }, t.label))))),
            h('button', {
              class: 'btn primary', onclick: async () => {
                await saveExercise({ name, group: newGroup, type: newType });
                choose(name, newType);
              },
            }, `Create “${name}”`));
        }
      };

      const search = h('input', {
        type: 'search', placeholder: allowCreate ? 'Search or create exercise' : 'Search exercises', enterkeyhint: 'search',
        oninput: (e) => { query = e.target.value; render(); },
      });
      render();
      return h('div', { class: 'picker' },
        h('div', { class: 'picker-top stack' }, search, chips(['All', ...MUSCLES], 'All', (v) => { group = v; render(); }), create),
        h('div', { class: 'picker-scroll' }, list));
    }, { onClose: () => done(null), tall: true });
  });
}
