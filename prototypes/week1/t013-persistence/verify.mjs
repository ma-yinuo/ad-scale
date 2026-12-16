import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const url = process.env.T013_VERIFY_URL ?? 'http://127.0.0.1:18113';
const patient = '/api/patients/demo-patient/assessments';
const recordApi = id => '/api/scale-records/' + id;
const draft = (fieldId, value) => ({ fieldId, occurrenceKey: 'default', answerState: 'ANSWERED', value });
const args = ['-jar', 'target/t013-persistence-1.0.0.jar', '--server.port=' + new URL(url).port];
const external = process.argv.includes('--external');
const address = new URL(url);
const javaHome = process.env.JAVA_HOME;
const executable = process.platform === 'win32' ? 'java.exe' : 'java';
const java = process.env.T013_VERIFY_JAVA ?? (javaHome ? join(javaHome, 'bin', executable) : 'java');
let app;
let browser;

async function portIsOpen() {
  return new Promise(resolve => {
    const socket = createConnection({ host: address.hostname, port: Number(address.port) });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', error => resolve(error.code !== 'ECONNREFUSED'));
    socket.setTimeout(750, () => {
      socket.destroy();
      resolve(true);
    });
  });
}

async function startApp() {
  if (external) return;
  assert.equal(await portIsOpen(), false, '验证端口已被占用，请选择空闲端口');
  app = spawn(java, args, { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const launched = app;
  let failure;
  let startup = '';
  let listening = false;
  launched.on('error', error => { failure = error; });
  launched.stdout.on('data', chunk => {
    process.stdout.write(chunk);
    if (!listening) {
      startup = (startup + chunk).slice(-4096);
      listening = startup.includes('Tomcat started on port ' + address.port + ' ');
    }
  });
  try {
    for (let i = 0; i < 80; i++) {
      if (failure) throw failure;
      if (launched.exitCode !== null) throw new Error('Java 已退出，代码 ' + launched.exitCode);
      try {
        if (!listening) {
          await delay(250);
          continue;
        }
        const response = await fetch(url + patient, { signal: AbortSignal.timeout(1000) });
        if (response.ok && Array.isArray((await response.json()).items)) return;
      } catch {
        // Wait for Java and the database connection.
      }
      await delay(250);
    }
    throw new Error('Java 未能在 20 秒内连接 MySQL 并提供记录列表');
  } catch (error) {
    await stopApp();
    throw error;
  }
}

async function stopApp() {
  if (!app) return;
  if (app.exitCode === null && app.signalCode === null && app.pid) {
    const exited = once(app, 'exit');
    app.kill();
    await exited;
  }
  app = undefined;
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!(await portIsOpen())) return;
    await delay(100);
  }
  throw new Error('Java 进程退出后端口仍被占用，请使用 JAVA_HOME 或 T013_VERIFY_JAVA 指向实际 Java 可执行文件');
}

async function request(path, method = 'GET', body) {
  const res = await fetch(url + path, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  assert.match(res.headers.get('content-type') ?? '', /application\/json/, path + ' 应返回 JSON');
  return { status: res.status, body: await res.json() };
}

async function createInPage(page) {
  const response = page.waitForResponse(r => r.url().endsWith(patient) && r.request().method() === 'POST');
  await page.getByRole('button', { name: '新建评估' }).click();
  const created = await response;
  assert.equal(created.status(), 201);
  const assessment = await created.json();
  await page.getByRole('heading', { name: '既往史草稿', exact: true }).waitFor();
  return { id: assessment.records[0].recordId, assessmentId: assessment.assessmentId };
}

async function saveInPage(page, status = 200) {
  const response = page.waitForResponse(r => r.url().endsWith('/answers') && r.request().method() === 'PATCH');
  await page.getByRole('button', { name: '保存草稿' }).click();
  const result = await response;
  assert.equal(result.status(), status);
  if (status === 200) await page.getByText('草稿已保存', { exact: true }).waitFor();
  else await page.getByRole('alert').waitFor();
  return result.json();
}

function answer(record, fieldId, answerState, value) {
  assert.deepEqual(record.answers.find(a => a.fieldId === fieldId), {
    fieldId, occurrenceKey: 'default', answerState, value
  });
}

async function openPage(context, id) {
  const page = await context.newPage();
  await page.goto(id ? url + '/?record=' + id : url);
  if (id) await page.getByRole('heading', { name: '既往史草稿', exact: true }).waitFor();
  else await page.getByRole('button', { name: '新建评估' }).waitFor();
  return page;
}

try {
  await startApp();
  const listing = await request(patient);
  assert.equal(listing.status, 200, '现有评估列表必须可读');

  if (external) {
    console.log('PASS: external smoke test');
  } else {
    browser = await chromium.launch({ channel: process.env.T013_BROWSER_CHANNEL ?? 'msedge' });
    console.log('Browser:', browser.version());
    let context = await browser.newContext();
    let page = await openPage(context);
    const first = await createInPage(page);
    await page.getByLabel('B12 有无支架或假牙').selectOption('2');
    await page.getByLabel('B12 补充说明').fill('模拟评估 A');
    await page.getByLabel('B2 有无高血压病史').selectOption('1');
    const partial = await saveInPage(page);
    assert.equal(partial.revision, 1);
    answer(partial, 'history.b2_1', 'UNANSWERED', null);
    await page.reload();
    await page.getByRole('heading', { name: '既往史草稿', exact: true }).waitFor();
    assert.equal(await page.getByLabel('B12 补充说明').inputValue(), '模拟评估 A');
    assert.equal(await page.getByLabel('B2.1 病程（年）').inputValue(), '');
    console.log('PASS: Vue 保存部分填写数据并刷新回读，缺项保持为空');
    await page.getByLabel('B2.1 病程（年）').fill('0');
    const zero = await saveInPage(page);
    answer(zero, 'history.b2_1', 'ANSWERED', 0);

    const second = await createInPage(page);
    assert.notEqual(first.id, second.id);
    assert.notEqual(first.assessmentId, second.assessmentId);
    await page.getByLabel('B12 有无支架或假牙').selectOption('1');
    const other = await saveInPage(page);
    answer(other, 'history.b12_1', 'NOT_APPLICABLE', null);
    answer(other, 'history.b2', 'UNANSWERED', null);
    await context.close();

    context = await browser.newContext();
    page = await openPage(context, first.id);
    assert.equal(await page.getByLabel('B12 补充说明').inputValue(), '模拟评估 A');
    assert.equal(await page.getByLabel('B2.1 病程（年）').inputValue(), '0');
    const otherPage = await openPage(context, second.id);
    assert.equal(await otherPage.getByLabel('B12 有无支架或假牙').inputValue(), '1');
    assert.equal(await otherPage.getByLabel('B2 有无高血压病史').inputValue(), '');
    console.log('PASS: 关闭浏览器会话后重进，两次评估值独立且实际 0 仍可回读');

    await page.getByLabel('B12 补充说明').fill('不得写入的修改');
    await page.getByLabel('B2.1 病程（年）').fill('100');
    const error = await saveInPage(page, 422);
    assert.equal(error.code, 'VALIDATION_FAILED');
    assert.equal(error.fieldErrors[0].fieldId, 'history.b2_1');
    const rejected = await request(recordApi(first.id));
    assert.deepEqual(rejected.body, zero);
    console.log('PASS: 后端拒绝越界，整次修改未写入，修订号不变');

    await stopApp();
    await startApp();
    await page.reload();
    await page.getByRole('heading', { name: '既往史草稿', exact: true }).waitFor();
    assert.equal(await page.getByLabel('B12 补充说明').inputValue(), '模拟评估 A');
    assert.deepEqual((await request(recordApi(first.id))).body, zero);
    assert.deepEqual((await request(recordApi(second.id))).body, other);
    console.log('PASS: Java 进程重启后，两份评估从 MySQL 回读一致');

    await page.getByLabel('B12 有无支架或假牙').selectOption('1');
    const closed = await saveInPage(page);
    answer(closed, 'history.b12_1', 'NOT_APPLICABLE', null);
    await page.getByLabel('B12 有无支架或假牙').selectOption('2');
    const reopened = await saveInPage(page);
    answer(reopened, 'history.b12_1', 'UNANSWERED', null);
    assert.equal(await page.getByLabel('B12 补充说明').inputValue(), '');
    const pending = draft('history.b12_1', '并发修改');
    const writes = await Promise.all([1, 2].map(() => request(recordApi(first.id) + '/answers', 'PATCH', {
      expectedRevision: reopened.revision, changes: [pending]
    })));
    assert.deepEqual(writes.map(r => r.status).sort(), [200, 409]);
    console.log('PASS: 跳题重新开启不带回旧值，同一修订号的并发写只成功一次');
    console.log('Verified record IDs:', first.id, second.id);
  }
} finally {
  try {
    await browser?.close();
  } finally {
    await stopApp();
  }
}
