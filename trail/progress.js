import {catalogPage} from '../collection/access.js';
import {modes, order, stops} from './course.js';
import {evidence, mark, record, remove} from '../portfolio/notes.js';
import {requireThat, own} from './requirements.js';

export function enrollment(mode) {
  own(modes, mode, '阅览席');
  return {
    mode,
    revision: 0,
    progress: Object.fromEntries(order.map(id => [id, {seen: {}, notes: {}, done: null}])),
    portfolio: null,
  };
}

export function activeStop(state) {
  return order.find(id => !state.progress[id].done) ?? null;
}

export function trailed(state) {
  const active = activeStop(state);
  return order.map(id => {
    const {id: key, title, theme, required} = stops[id];
    const step = state.progress[id];
    return {
      id: key, title, theme, required, evidence: evidence(step),
      done: Boolean(step.done), available: step.done !== null || id === active,
    };
  });
}

export function reading(state, id) {
  const activity = own(stops, id, '研学点');
  const progress = state.progress[id];
  requireThat(progress.done || id === activeStop(state), 'needs_prerequisite', '请先完成前一站', 409);
  const volumes = activity.sources.map(ref => {
    const source = catalogPage(ref.book, ref.version, state.mode);
    return {...source, leaves: source.leaves.filter(leaf => ref.pages.includes(leaf.number))};
  });
  const totals = evidence(progress);
  return {...activity, volumes, progress, totals,
    ready: !progress.done && totals.origins.length >= activity.required};
}

function complete(state, activity, _, at) {
  const step = state.progress[activity.id];
  const actual = evidence(step);
  requireThat(actual.origins.length >= activity.required, 'incomplete_evidence',
    '仍需要来自不同原据的引用，同一原据的重排页只计一种', 409,
    {required: activity.required, sources: actual.origins.length});
  // 计入依据随完成动作冻结：来源馆藏保留展示，原据与核验系列决定对读资格。
  step.done = {at, total: actual.entries, sources: actual.sources,
    origins: actual.origins, basisSeries: basisSeriesOf(step)};
  return {step: activity.id, unlocked: activeStop(state)};
}

function basisSeriesOf(step) {
  const marked = Object.values(step.notes).map(note => note.originSeries).filter(Boolean);
  // 同一工作版内的笔记按同一核验系列写入；若混入核验前的旧笔记则不声称单一依据。
  return marked.length && marked.every(series => series === marked[0]) ? marked[0] : null;
}

const transitions = {mark, note: record, remove, complete};

export function takeAction(state, operation, input, at) {
  const activity = own(stops, input.step, '研学点');
  requireThat(activity.id === activeStop(state), 'inactive_step', '当前只可办理正在研学的一站', 409);
  return own(transitions, operation, '研学操作')(state, activity, input, at);
}
