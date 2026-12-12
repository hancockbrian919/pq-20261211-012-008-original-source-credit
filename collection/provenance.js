import {lookup} from './books.js';

// 已由教师核过的原据关系。同一原据下的各版页段属于重排/重印，
// 不产生新的独立取证；未登记的版页段各自是独立原据。
// 系列号随核验工作递增，研学工作版只按当时已知的系列计入。
export const PROVENANCE_SERIES = 'PS-2026-02';

const discussionMembers = [
  {book: 'campus', version: 1, page: 4, paragraph: 1, role: '校园通信初印'},
  {book: 'campus', version: 1, page: 4, paragraph: 2, role: '校园通信初印'},
  {book: 'readers', version: 1, page: 2, paragraph: 1, role: '阅览室展读重排'},
  {book: 'readers', version: 1, page: 2, paragraph: 2, role: '阅览室展读重排'},
];

const groups = [
  {
    id: 'origin-discussion-record',
    kind: 'reprint',
    title: '周五读书讨论记录',
    verifiedAt: '2026-11-20',
    note: '校园通信先随刊印过一次，后又重排进阅览室展读卷；两卷该段出自同一原据。',
    members: discussionMembers,
  },
];

// 文字近似但各自独立取证的版页段，供对读站提示「不同原件、可独立取证」。
const parallels = [
  {
    id: 'parallel-friday-session',
    members: [
      {book: 'docks', version: 1, page: 4, paragraph: 1},
      {book: 'campus', version: 1, page: 4, paragraph: 1},
    ],
    note: '两卷都写到周五午后的读书讨论，但分属不同原件记录。',
  },
];

export function placeOf(ref) {
  return ref.book + '/' + ref.version + '/' + ref.page;
}

function sameLocation(left, right) {
  return left.book === right.book && left.version === right.version
    && left.page === right.page && left.paragraph === right.paragraph;
}

function findGroup(ref) {
  return groups.find(group => group.members.some(member => sameLocation(member, ref))) ?? null;
}

export function originKey(ref) {
  const group = findGroup(ref);
  return group ? group.id : placeOf(ref) + '/' + ref.paragraph;
}

// 写笔记时冻结的原据身份：独立原据没有标题，重排原据带核验系列与原据名。
export function originIdentity(ref) {
  const group = findGroup(ref);
  return group
    ? {key: group.id, title: group.title, series: PROVENANCE_SERIES}
    : {key: originKey(ref), title: null, series: PROVENANCE_SERIES};
}

// 笔记写入时按当时的原据关系冻结取证身份，旧笔记缺省字段时回落到其自身版页段，
// 这样后来才查实的重排关系不会被倒填到当时的工作版。
export function originOf(note) {
  if (note.origin) {
    return {key: note.origin, series: note.originSeries ?? null, title: note.originTitle ?? null};
  }
  return {key: placeOf(note) + '/' + note.paragraph, series: null, title: null};
}

function describe(ref) {
  const volume = lookup(ref.book, ref.version);
  return {
    book: ref.book, version: ref.version, page: ref.page, paragraph: ref.paragraph,
    name: volume?.name ?? null, accession: volume?.accession ?? null,
    title: volume?.leaves[ref.page - 1]?.title ?? null,
  };
}

function parallelOf(ref) {
  const found = parallels.find(item => item.members.some(member => sameLocation(member, ref)));
  if (!found) return null;
  return {
    id: found.id, note: found.note,
    members: found.members.filter(member => !sameLocation(member, ref)).map(describe),
  };
}

// 先给出原据关系，不附带任何影印；调用方选择具体版页后才另行取影印。
export function provenance(ref) {
  const group = findGroup(ref);
  const base = {...describe(ref), series: PROVENANCE_SERIES, parallel: parallelOf(ref)};
  if (!group) {
    return {...base, origin: {key: originKey(ref), independent: true, title: null, kind: 'independent'},
      members: [], relationship: null};
  }
  return {
    ...base,
    origin: {key: group.id, independent: false, title: group.title, kind: group.kind},
    relationship: {
      kind: group.kind, title: group.title, verifiedAt: group.verifiedAt, note: group.note,
      series: PROVENANCE_SERIES,
    },
    members: group.members.map(member => ({...describe(member), role: member.role,
      current: sameLocation(member, ref)})),
  };
}
