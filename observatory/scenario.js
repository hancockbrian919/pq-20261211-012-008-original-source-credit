import assert from 'node:assert/strict';

const tag = (page, field, value) => page.locator('[data-' + field + (value ? '="' + value + '"' : '') + ']');

async function tap(page, field, value) {
  await tag(page, field, value).click();
}

async function read(page, key) {
  await tap(page, 'page', key);
  await page.waitForFunction(() => document.querySelector('[data-leaf] img')?.naturalWidth === 176);
}

async function clickReceipt(page, control, action, status = 201) {
  const response = page.waitForResponse(item => item.url().endsWith('/api/act/' + action));
  await control.click();
  const reply = await response;
  assert.equal(reply.status(), status, await reply.text());
  const result = await reply.json();
  await page.waitForFunction(() => document.getElementById('announcement').textContent.includes('办理完成。')
    || document.getElementById('announcement').textContent.includes('已确认原办理结果。'));
  return result;
}

async function evidence(page, key, paragraph, explanation) {
  await read(page, key);
  await clickReceipt(page, tag(page, 'mark'), 'mark');
  await tap(page, 'compose');
  await page.locator('select[name="paragraph"]').selectOption(String(paragraph));
  await page.locator('textarea').fill(explanation);
  await clickReceipt(page, page.getByRole('button', {name: '保存笔记'}), 'note');
}

async function markWithLostReply(page) {
  let original;
  const lose = async route => {
    const response = await route.fetch();
    original = await response.json();
    assert.equal(response.status(), 201);
    await route.abort('failed');
  };
  await page.route('**/api/act/mark', lose, {times: 1});
  await tap(page, 'mark');
  const retry = page.getByRole('button', {name: '重新确认'});
  await retry.waitFor({state: 'visible'});
  const recovered = await clickReceipt(page, retry, 'mark', 200);
  assert.deepEqual(recovered, {...original, replayed: true});
  return recovered.revision;
}

async function finishStation(page, id) {
  await clickReceipt(page, tag(page, 'complete'), 'complete');
  await page.waitForFunction(step =>
    document.querySelector('[data-progress="' + step + '"]')?.textContent === '已完成', id);
}

function countType(monitor, type) {
  return monitor.snapshot().filter(row => row.type === type).length;
}

async function openProvenance(page, monitor, citation) {
  const facsimilesBefore = countType(monitor, 'facsimile');
  const relation = page.waitForResponse(item => item.url().includes('/api/provenance/'));
  await page.locator('[data-provenance="' + citation + '"]').click();
  const reply = await relation;
  assert.equal(reply.status(), 200);
  const body = await reply.json();
  assert.equal(JSON.stringify(body).includes('.png'), false);
  await tag(page, 'origin-verdict').waitFor({state: 'visible'});
  // 关系先呈现：此时除既有影印外，不得为成员版页新取任何影印。
  assert.equal(countType(monitor, 'facsimile'), facsimilesBefore);
  return body;
}

function normalizePacket(outline, sections) {
  return {
    caption: outline.caption, seat: outline.mode, revision: outline.from,
    stations: sections.map(unit => ({
      id: unit.id, sources: unit.sources, origins: unit.origins, basisSeries: unit.basisSeries,
      notes: unit.notes.map(({accession, page, version, paragraph, quote, explanation, origin}) =>
        ({accession, page, version, paragraph, quote, explanation, origin})),
    })),
  };
}

export async function trailScenario(page, monitor, origin) {
  const results = {};
  await page.goto(origin, {waitUntil: 'load'});
  await tag(page, 'seat', 'remote').waitFor({state: 'visible'});
  const initial = await monitor.capture();
  monitor.stage('enrolment');
  await tap(page, 'seat', 'remote');
  await tag(page, 'step', 'opening').waitFor({state: 'visible'});
  assert.equal(await tag(page, 'step', 'campus').isDisabled(), true);
  const premature = await page.evaluate(async () => (await fetch('/api/step/campus')).json());
  assert.equal(premature.error, 'needs_prerequisite');
  results.prerequisite = premature.error;

  monitor.stage('reading');
  await tap(page, 'step', 'opening');
  await read(page, 'docks/1/1');
  monitor.stage('first-note');
  results.recoveredRevision = await markWithLostReply(page);
  await tap(page, 'compose');
  await page.locator('textarea').fill('旧桌先用于门厅的临时服务。');
  await clickReceipt(page, page.getByRole('button', {name: '保存笔记'}), 'note');
  await finishStation(page, 'opening');

  monitor.stage('history');
  await tap(page, 'history');
  await tag(page, 'history-revision', '3').waitFor();
  await page.getByRole('button', {name: '前一版'}).click();
  await tag(page, 'history-revision', '2').waitFor();
  await tap(page, 'history-step', 'opening');
  await page.getByText('旧桌先用于门厅的临时服务。').waitFor();
  results.history = {revision: 2, stillCited: true};

  monitor.stage('comparison');
  await tap(page, 'step', 'campus');
  await tag(page, 'page', 'campus/1/3').waitFor();
  assert.equal(await tag(page, 'page', 'campus/1/3').isDisabled(), true);
  const forbidden = await page.evaluate(async () => (await fetch('/api/leaf/campus/1/3')).status);
  assert.equal(forbidden, 403);
  results.remoteRestricted = forbidden;
  await evidence(page, 'campus/1/2', 1, '午后交流侧重分享同学读到的材料。');
  // 同一馆藏的不同版页段是不同原据：一条引文尚不足两种原据，完成按钮保持关闭。
  assert.equal(await tag(page, 'complete').isDisabled(), true);
  await evidence(page, 'campus/1/1', 2, '校园投稿有独立的登记次序。');
  assert.equal(await tag(page, 'complete').isDisabled(), false);
  results.distinctPagesAreDistinctOrigins = true;

  monitor.stage('provenance');
  // 同一原据的重排页：两个版页上的阅读与笔记都保留，但原据只计一种。
  await evidence(page, 'campus/1/4', 1, '通信刊出的读书讨论记录。');
  await evidence(page, 'readers/1/2', 1, '展读卷重排的同一段讨论记录。');
  const blocked = await page.evaluate(async () => (await fetch('/api/step/campus')).json());
  assert.deepEqual(blocked.totals.origins, ['campus/1/2/1', 'campus/1/1/2', 'origin-discussion-record']);
  const sameOrigin = await openProvenance(page, monitor, 'campus/1/4/1');
  assert.equal(sameOrigin.origin.independent, false);
  assert.equal(sameOrigin.members.length, 4);
  const memberButton = page.locator('[data-provenance-page="readers/1/2"]').first();
  const memberFacsimile = page.waitForResponse(item => item.url().endsWith('/api/leaf/readers/1/2.png'));
  await memberButton.click();
  await memberFacsimile;
  await page.waitForFunction(() => document.querySelector('[data-leaf] img')?.naturalWidth === 176);
  // 独立原件上的同文记录：原据不同，仍可独立取证。
  await evidence(page, 'docks/1/4', 1, '座谈附记独立记下同一句话。');
  const independent = await openProvenance(page, monitor, 'docks/1/4/1');
  assert.equal(independent.origin.independent, true);
  assert.equal(independent.parallel.id, 'parallel-friday-session');
  results.provenance = {
    sharedOrigin: sameOrigin.origin.key,
    members: sameOrigin.members.length,
    independentOrigin: independent.origin.key,
    parallel: independent.parallel.id,
  };

  monitor.stage('comparison');
  await evidence(page, 'docks/1/2', 1, '公共阅览室用晚间时段补充服务。');
  await finishStation(page, 'campus');

  monitor.stage('alumni');
  await tap(page, 'step', 'alumni');
  await evidence(page, 'alumni/1/1', 2, '整理时保留尚未完成的推论。');
  await finishStation(page, 'alumni');

  monitor.stage('portfolio');
  await tap(page, 'packet');
  await page.locator('input[name="caption"]').fill('走读港城研学记录');
  await clickReceipt(page, page.getByRole('button', {name: '签发完成册'}), 'issue');
  await tag(page, 'caption').waitFor();
  const outline = await page.request.get(origin + '/api/portfolio').then(response => response.json());
  const sections = [];
  for (const {id} of outline.stations) {
    const received = page.waitForResponse(item => item.url().endsWith('/api/portfolio/' + id));
    await tap(page, 'section', id);
    const reply = await received;
    sections.push(await reply.json());
    await page.getByRole('blockquote').last().waitFor();
  }
  const downloading = page.waitForEvent('download');
  await page.getByRole('link', {name: '下载完成册'}).click();
  const download = await downloading;
  const stream = await download.createReadStream();
  const parts = [];
  for await (const part of stream) parts.push(part);
  const artifact = Buffer.concat(parts).toString();
  assert.equal(download.suggestedFilename(), 'P-001.txt');
  assert.match(artifact, /TC-018 · 第1版 第1页 第1段/u);
  assert.match(artifact, /在整理旧稿时保留未完成的推论/u);
  results.download = {name: download.suggestedFilename(), notes: sections.flatMap(unit => unit.notes).length};
  results.packet = normalizePacket(outline, sections);
  const final = await monitor.capture();
  return {results, initial, final};
}
