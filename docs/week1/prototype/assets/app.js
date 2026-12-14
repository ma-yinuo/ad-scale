  const app = document.querySelector('#app');
  const topbar = document.querySelector('#topbar');
  const exportDialog = document.querySelector('#export-dialog');
  const storageKey = 'ad-scale-t004-demo-v1';
  const hospital = '示例一院';

  const scale = { id: 'scdq9', name: 'SCD-Q9', version: 'ad-course-scdq9-v1' };
  const states = {
    draft: '草稿',
    pending: '待复核',
    done: '已通过'
  };
  const questions = [
    '你认为自己有记忆问题吗？',
    '你回忆3-5天前的对话有困难吗？',
    '你觉得自己近两年有记忆问题吗？',
    '下列问题经常发生吗：忘记对个人来说重要的日期（如生日等）',
    '下列问题经常发生吗：忘记常用号码',
    '总的来说，你是否认为自己对要做的事或要说的话容易忘记？',
    '下列问题经常发生吗：到了商店忘记要买什么',
    '你认为自己的记忆力比5年前要差吗？',
    '你认为自己越来越记不住东西放哪儿了吗？'
  ].map((label, index) => {
    const number = index + 1;
    const options = [4, 5, 7].includes(number)
      ? [['1', '经常'], ['2', '偶尔'], ['3', '从未']]
      : [['1', '是'], ['2', '否']];
    return { number, key: `scdq9.item_${String(number).padStart(2, '0')}.answer`, label, options };
  });
  const seed = {
    patients: [
      { id: 'P-001', name: '示例患者甲' },
      { id: 'P-002', name: '示例患者乙' },
      { id: 'P-003', name: '示例患者丙' }
    ],
    records: [
      { id: 'E-001', patientId: 'P-001', scaleId: scale.id, date: '2026-11-15', state: 'done',
        data: { age: '67', assisted: 'no', relation: '', answers: Object.fromEntries(
          questions.map(({ key }) => [key, '2'])
        ) } },
      { id: 'E-002', patientId: 'P-001', scaleId: scale.id, date: '2026-12-01', state: 'draft',
        data: { age: '', assisted: '', relation: '', answers: { [questions[0].key]: '1' } } },
      { id: 'E-003', patientId: 'P-002', scaleId: scale.id, date: '2026-12-02', state: 'pending',
        data: { age: '62', assisted: 'yes', relation: '子女', answers: Object.fromEntries(
          questions.map(({ key }) => [key, '1'])
        ) } }
    ]
  };
  let storageAvailable = true;
  let database = load();
  let screen = 'patients';
  let activePatient;
  let activeRecord;
  let workingCopy;
  let dirty = false;
  let busy = false;
  let saveOutcome = '';
  let validationMode;
  let patientSearch = '';
  let report = {};

  function load() {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : structuredClone(seed);
    } catch {
      storageAvailable = false;
      return structuredClone(seed);
    }
  }

  function persist() {
    if (!storageAvailable) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(database));
    } catch {
      storageAvailable = false;
    }
  }

  function today() {
    const date = new Date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
  }

  function newId(prefix, records) {
    const next = Math.max(0, ...records.map(record => Number(record.id.slice(2)))) + 1;
    return `${prefix}-${String(next).padStart(3, '0')}`;
  }

  function button(label, action, options = {}) {
    const { id, primary, link, disabled, glyph } = options;
    return `<button type="button" class="${link ? 'link' : `button${primary ? ' primary' : ''}`}"
      data-action="${action}"${id ? ` data-id="${id}"` : ''}${disabled ? ' disabled' : ''}>
      ${glyph ? icon(glyph) : ''}${label}</button>`;
  }

  function back(label, action, id) {
    return `<button type="button" class="back" data-action="${action}"${id ? ` data-id="${id}"` : ''}>
      <span class="icon icon-arrow icon-back" aria-hidden="true"></span>${label}</button>`;
  }

  function heading(title, subtitle, action = '') {
    return `<div class="page-head"><div>
      <h1 tabindex="-1">${title}</h1>
      <p class="subtitle">${subtitle}</p>
    </div>${action}</div>`;
  }

  function field(label, name, options = {}) {
    const { type = 'text', value = '', placeholder = '', required = false, id = name } = options;
    return `<label class="field" for="${id}">${label}
      <input id="${id}" name="${name}" type="${type}" value="${escapeHtml(value)}"
        placeholder="${placeholder}"${required ? ' required' : ''}>
    </label>`;
  }

  function selectField(label, name, pairs, value = '') {
    return `<label class="field">${label}<select name="${name}">
      ${pairs.map(([key, text]) => `<option value="${key}"${key === value ? ' selected' : ''}>${text}</option>`).join('')}
    </select></label>`;
  }

  function status(state) {
    return `<span class="status ${state}">${states[state]}</span>`;
  }

  function meta(entries) {
    return `<dl class="meta">${entries.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`;
  }

  function renderTable(headers, rows, emptyMessage) {
    return `<div class="table-wrap"><table>
      <thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.join('') : `<tr><td class="empty" colspan="${headers.length}">${emptyMessage}</td></tr>`}</tbody>
    </table></div>`;
  }

  function navigate(target, id) {
    if (busy || (dirty && !window.confirm('有未保存的修改，确定离开此表单？'))) return;
    dirty = false;
    saveOutcome = '';
    validationMode = undefined;
    if (target === 'patient' || target === 'assessment') {
      activePatient = database.patients.find(patient => patient.id === id);
    }
    if (target === 'record') {
      activeRecord = database.records.find(record => record.id === id);
      activePatient = database.patients.find(patient => patient.id === activeRecord.patientId);
      workingCopy = structuredClone(activeRecord.data);
    }
    screen = target;
    draw();
    window.scrollTo(0, 0);
    app.querySelector('h1').focus({ preventScroll: true });
  }

  function draw() {
    const inReports = screen === 'reports';
    topbar.innerHTML = `<div class="brand"><span class="brand-mark" aria-hidden="true">${icon('brand')}</span>AD 量表工作台</div>
      <nav aria-label="主要导航">
        <button type="button" class="nav-button" data-action="patients" ${inReports ? '' : 'aria-current="page"'}>
          ${icon('document')}患者档案</button>
        <button type="button" class="nav-button" data-action="reports" ${inReports ? 'aria-current="page"' : ''}>
          ${icon('chart')}查询统计</button>
      </nav><div class="account"><div><span class="account-name">录入员 01</span>
        <span class="account-role">医务人员 · ${hospital}</span></div>
        <button type="button" class="nav-button" data-action="logout">
          ${icon('logout')}退出当前用户</button></div>`;
    const views = {
      patients: patientsPage, patient: patientPage, register: registerPage,
      assessment: assessmentPage, record: recordPage, reports: reportsPage
    };
    app.innerHTML = views[screen]();
    if (screen === 'record' && activeRecord.state === 'draft') syncForm();
  }

  function patientIdentity(patient, showId = false) {
    const displayName = escapeHtml(patient.name);
    const mark = escapeHtml(patient.name.startsWith('示例患者')
      ? (patient.name.slice(4, 5) || '患') : (Array.from(patient.name)[0] || '患'));
    const tone = Number(patient.id.slice(2)) % 3;
    return `<div class="identity"><span class="avatar tone-${tone}" aria-hidden="true">${mark}</span>
      <span>${displayName}${showId ? `<span class="hint code">${patient.id}</span>` : ''}</span></div>`;
  }

  function patientsPage() {
    const search = patientSearch.trim().toLowerCase();
    const patients = database.patients.filter(patient =>
      `${patient.id} ${patient.name}`.toLowerCase().includes(search)
    );
    const rows = patients.map(patient => {
      const history = historyFor(patient.id);
      return `<tr><td>${patientIdentity(patient, true)}</td><td>${hospital}</td>
        <td class="code">${history[0]?.date ?? '暂无评估'}</td>
        <td>${button('查看档案', 'patient', { id: patient.id, link: true })}</td></tr>`;
    });
    const drafts = database.records.filter(record => record.state === 'draft').length;
    const pending = database.records.filter(record => record.state === 'pending').length;
    return `${heading('患者档案', `${hospital} · 查找患者并管理评估记录`,
      button('新建患者', 'register', { primary: true, glyph: 'plus' }))}
      <div class="stack">
      <section class="stats overview" aria-label="本院概览">
        ${metric('在册患者', database.patients.length, '本院演示档案', 'document')}
        ${metric('草稿评估', drafts, '可从患者档案继续填写', 'edit', 1)}
        ${metric('待复核评估', pending, '已提交的待复核记录', 'clock', 2)}
      </section>
      <section class="panel stack" aria-labelledby="patients-title">
        <div class="section-title"><h2 id="patients-title">患者列表</h2><span>${patients.length} 位患者</span></div>
        <form id="patient-search" class="row patient-search">
          ${field('姓名或本院编号', 'keyword', { value: patientSearch, placeholder: '例如 P-001' })}
          <div class="row" style="align-self: end">
            <button class="button" type="submit">搜索</button>
            ${button('清除', 'clear-patients')}
          </div>
        </form>
        ${renderTable(['患者 / 本院编号', '医院', '最近评估', '操作'], rows, '未找到符合条件的患者。')}
      </section>
      </div>`;
  }

  function historyFor(patientId) {
    return database.records.filter(record => record.patientId === patientId)
      .sort((first, second) => second.date.localeCompare(first.date) || second.id.localeCompare(first.id));
  }

  function recordRows(records, showPatient = false) {
    return records.map(record => {
      const patient = database.patients.find(item => item.id === record.patientId);
      return `<tr>
        <td class="code">${record.id}</td>${showPatient ? `<td>${patientIdentity(patient, true)}</td><td>${hospital}</td>` : ''}
        <td class="code">${record.date}</td><td>${scale.name}</td><td>${status(record.state)}</td>
        <td>${button(record.state === 'draft' ? '继续填写' : '查看记录', 'record', { id: record.id, link: true })}</td>
      </tr>`;
    });
  }

  function patientPage() {
    const patient = activePatient;
    const history = historyFor(patient.id);
    return `${back('患者档案列表', 'patients')}
      ${heading(escapeHtml(patient.name), `${patient.id} · ${hospital}`,
        button('创建评估', 'assessment', { id: patient.id, primary: true, glyph: 'plus' }))}
      <div class="stack">
        <section class="panel profile-banner" aria-label="患者评估概览">
          ${meta([['本院编号', patient.id], ['评估次数', `${history.length} 次`],
            ['最近评估', history[0]?.date ?? '暂无评估']])}
        </section>
        <section class="panel stack" aria-labelledby="history-title">
          <div class="section-title"><h2 id="history-title">历史评估</h2><span>按评估日期倒序</span></div>
          ${renderTable(['评估编号', '日期', '量表', '状态', '操作'], recordRows(history), '该患者暂无评估。')}
        </section>
      </div>`;
  }

  function registerPage() {
    return `${back('患者档案列表', 'patients')}
      ${heading('新建患者', `${hospital} · 使用虚构姓名，本院编号由原型生成。`)}
      <form id="register" class="panel form-narrow stack">
        ${field('虚构患者姓名', 'patientName', { placeholder: '例如 示例患者丁', required: true })}
        <p class="field-error" role="alert" hidden></p>
        <button class="button primary" type="submit">保存并查看档案</button>
      </form>`;
  }

  function assessmentPage() {
    return `${back('返回患者档案', 'patient', activePatient.id)}
      ${heading('创建评估', `${escapeHtml(activePatient.name)} · ${activePatient.id} · ${hospital}`)}
      <form id="assessment" class="panel form-narrow stack">
        <div class="filters">${field('评估日期', 'date', { type: 'date', value: today(), required: true })}</div>
        <fieldset><legend>选择普通量表</legend>
          <label class="option"><input type="radio" name="scale" value="${scale.id}" required>
            <span>${scale.name} <span class="hint">· ${scale.version}</span></span>
          </label>
        </fieldset>
        <div><button class="button primary" type="submit">创建并开始填写</button></div>
      </form>`;
  }

  function radios(name, options, value) {
    return `<div class="options">${options.map(([code, label]) =>
      `<label class="option"><input name="${name}" type="radio" value="${code}"
        ${value === code ? ' checked' : ''}>${label}</label>`).join('')}</div>`;
  }

  function inlineError(id) {
    return `<p id="${id}-error" class="field-error" hidden></p>`;
  }

  function questionFields(start, end) {
    return questions.slice(start, end).map(({ key, label, number, options }) => {
      const id = `answer-${number}`;
      return `<div class="question"><fieldset id="${id}" aria-describedby="${id}-error">
        <legend><span class="question-index">${number}.</span>${label}</legend>
        ${radios(key, options, workingCopy.answers[key])}
        ${inlineError(id)}
      </fieldset></div>`;
    }).join('');
  }

  function recordPage() {
    const { id, date, state } = activeRecord;
    const head = `${back('返回患者档案', 'patient', activePatient.id)}
      ${heading(escapeHtml(scale.name), `${escapeHtml(activePatient.name)} · ${activePatient.id} · ${hospital}`, status(state))}
      <section class="panel profile-banner" aria-label="评估信息" style="margin-bottom:18px">
        ${meta([['评估编号', id], ['评估日期', date], ['量表版本', scale.version]])}
      </section>`;
    return head + (state === 'draft' ? editableRecord() : readOnlyRecord());
  }

  function editableRecord() {
    return `<div class="workspace">
      <form id="questionnaire" class="stack" novalidate>
        <div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>
        <section class="panel stack" aria-labelledby="context-title">
          <div><h2 id="context-title">本次录入资料</h2>
          <p class="hint">年龄和陪同信息用于演示输入校验与条件追问，SCD-Q9 作答见下方。</p></div>
          <div>
            ${field('年龄（岁，可留空）', 'age', { value: workingCopy.age, placeholder: '请输入 0 至 130 的整数' })}
            ${inlineError('age')}
          </div>
          <fieldset id="assisted" aria-describedby="assisted-error"><legend>是否有陪同者协助沟通？（提交时必填）</legend>
            ${radios('assisted', [['yes', '有'], ['no', '无']], workingCopy.assisted)}
            ${inlineError('assisted')}
          </fieldset>
          <div id="relation-field" hidden>
            ${field('陪同者与患者的关系（选择「有」后必填）', 'relation',
              { value: workingCopy.relation, placeholder: '例如 子女' })}
            ${inlineError('relation')}
          </div>
        </section>
        <section class="panel" aria-labelledby="part-one">
          <h2 id="part-one">量表填写 · 第 1 至 5 题</h2>
          ${questionFields(0, 5)}
        </section>
        <section class="panel" aria-labelledby="part-two">
          <h2 id="part-two">量表填写 · 第 6 至 9 题</h2>
          ${questionFields(5, 9)}
        </section>
        <section class="panel stack form-actions" aria-label="表单操作">
          <div class="row between">
            <p id="save-caption" class="save-caption" role="status"></p>
            <div class="row">
              ${button('模拟保存失败', 'fail', { link: true })}
              ${button('暂存草稿', 'save')}
              ${button('提交待复核', 'submit', { primary: true })}
            </div>
          </div>
          <p class="hint">草稿允许暂缺答案。提交时检查当前适用的必填项。</p>
          <div id="save-feedback" class="notice row between" hidden>
            <p id="save-message" role="status"></p>
            <div id="retry-save" hidden>${button('重试暂存', 'retry')}</div>
          </div>
        </section>
      </form>
      <aside class="panel aside stack" aria-label="填写进度">
        <div><h2>填写进度</h2><p id="answers-percent" class="metric" aria-hidden="true"></p>
          <p id="answers-count" class="hint"></p></div>
        <div id="answers-progress" class="progress" role="progressbar"
          aria-valuemin="0" aria-valuemax="${questions.length}" aria-valuenow="0" aria-label="量表作答进度">
          <span class="progress-fill"></span>
        </div>
        <nav class="section-links" aria-label="表单章节">
          <a href="#context-title">本次录入资料</a>
          <a href="#part-one">量表第 1 至 5 题 <span id="part-one-count" class="code"></span></a>
          <a href="#part-two">量表第 6 至 9 题 <span id="part-two-count" class="code"></span></a>
          <button type="button" class="link" data-action="next-unanswered">跳到下一道未答题</button>
        </nav>
      </aside>
    </div>`;
  }

  function readOnlyRecord() {
    const data = activeRecord.data;
    const entries = [['年龄（演示资料）', data.age === '' ? '未填' : `${data.age} 岁`],
      ['陪同者协助', data.assisted === 'yes' ? '有' : '无']];
    if (data.assisted === 'yes') entries.push(['陪同者与患者的关系', data.relation]);
    const rows = questions.map(({ key, label, number, options }) => {
      const answer = options.find(([code]) => code === data.answers[key]);
      return `<tr><td style="white-space:normal">${number}. ${label}</td><td>${answer?.[1] ?? '未填'}</td></tr>`;
    });
    return `<div class="stack">
      <div class="notice">${activeRecord.state === 'pending'
        ? '记录已提交，当前可查看已提交内容。' : '这是一份已通过的历史样例，可查看当时提交的内容。'}</div>
      <section class="panel">${meta(entries)}</section>
      <section class="panel stack"><h2>量表作答</h2>${renderTable(['题目', '回答'], rows, '')}</section>
    </div>`;
  }

  function formIssues(requireComplete) {
    const issues = [];
    const age = workingCopy.age.trim();
    if (age !== '' && (!/^\d+$/.test(age) || Number(age) > 130)) {
      issues.push(['age', '年龄必须是 0 至 130 之间的整数。']);
    }
    if (!requireComplete) return issues;
    if (!workingCopy.assisted) issues.push(['assisted', '请选择是否有陪同者协助。']);
    if (workingCopy.assisted === 'yes' && !workingCopy.relation.trim()) {
      issues.push(['relation', '请填写陪同者与患者的关系。']);
    }
    for (const { number, key } of questions) {
      if (!workingCopy.answers[key]) issues.push([`answer-${number}`, `第 ${number} 题还未作答。`]);
    }
    return issues;
  }

  function syncForm() {
    const form = app.querySelector('#questionnaire');
    if (!form) return;
    const withCompanion = workingCopy.assisted === 'yes';
    form.querySelector('#relation-field').hidden = !withCompanion;
    form.querySelector('#relation').disabled = busy || !withCompanion;
    const firstPart = questions.slice(0, 5).filter(({ key }) => workingCopy.answers[key]).length;
    const secondPart = questions.slice(5).filter(({ key }) => workingCopy.answers[key]).length;
    const answered = firstPart + secondPart;
    const progress = app.querySelector('#answers-progress');
    progress.setAttribute('aria-valuenow', answered);
    progress.style.setProperty('--portion', answered / questions.length);
    app.querySelector('#answers-count').textContent = `量表已作答 ${answered} / ${questions.length} 题`;
    app.querySelector('#answers-percent').textContent = `${Math.round(answered * 100 / questions.length)}%`;
    app.querySelector('#part-one-count').textContent = `${firstPart} / 5`;
    app.querySelector('#part-two-count').textContent = `${secondPart} / 4`;
    app.querySelector('[data-action="next-unanswered"]').hidden = answered === questions.length;
    const caption = form.querySelector('#save-caption');
    const state = busy ? 'saving' : saveOutcome;
    caption.dataset.state = state;
    const message = { saving: '正在保存', failed: '保存失败', saved: '草稿已暂存' }[state]
      ?? (dirty ? '有未保存的修改' : '草稿');
    if (caption.textContent !== message) caption.textContent = message;
    const issues = validationMode ? formIssues(validationMode === 'submit') : [];
    const messages = new Map(issues);
    for (const error of form.querySelectorAll('.field-error')) {
      const fieldId = error.id.slice(0, -6);
      const target = form.querySelector(`#${fieldId}`);
      const message = messages.get(fieldId);
      target.setAttribute('aria-invalid', message ? 'true' : 'false');
      target.setAttribute('aria-describedby', error.id);
      error.hidden = !message;
      error.textContent = message ?? '';
    }
    const summary = form.querySelector('#form-errors');
    summary.hidden = issues.length === 0;
    summary.innerHTML = issues.length ? `<strong>请检查以下 ${issues.length} 处</strong><ul>
      ${issues.map(([id, message]) => `<li><a href="#${id}" data-error-target="${id}">${message}</a></li>`).join('')}
    </ul>` : '';
  }

  function saveMessage(text, tone = '') {
    const feedback = app.querySelector('#save-feedback');
    feedback.className = `notice row between ${tone}`;
    feedback.querySelector('#save-message').textContent = text;
    feedback.querySelector('#retry-save').hidden = tone !== 'error';
    feedback.hidden = false;
  }

  function focusFormField(id) {
    const target = document.getElementById(id);
    const input = target.matches('input') ? target : target.querySelector('input');
    target.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
  }

  function setBusy(value, mode) {
    busy = value;
    const form = app.querySelector('#questionnaire');
    for (const input of form.querySelectorAll('input, button')) input.disabled = value;
    const activeButton = form.querySelector(`[data-action="${mode}"]`);
    const labels = { save: '暂存草稿', submit: '提交待复核', fail: '模拟保存失败', retry: '重试暂存' };
    activeButton.classList.toggle('is-busy', value);
    activeButton.innerHTML = value
      ? `<span class="spinner" aria-hidden="true"></span>${mode === 'submit' ? '提交中…' : '保存中…'}`
      : labels[mode];
    syncForm();
  }

  async function saveRecord(mode) {
    validationMode = mode === 'submit' ? 'submit' : 'draft';
    syncForm();
    const [firstIssue] = formIssues(mode === 'submit');
    if (firstIssue) {
      focusFormField(firstIssue[0]);
      return;
    }
    setBusy(true, mode);
    if (mode !== 'retry') app.querySelector('#save-feedback').hidden = true;
    await new Promise(resolve => window.setTimeout(resolve, 420));
    saveOutcome = mode === 'fail' ? 'failed' : 'saved';
    setBusy(false, mode);
    if (mode === 'fail') {
      saveMessage('模拟保存失败。本次修改未保存，输入仍保留在当前页面，请重试。', 'error');
      app.querySelector('[data-action="retry"]').focus({ preventScroll: true });
      return;
    }
    activeRecord.data = structuredClone(workingCopy);
    activeRecord.data.age = activeRecord.data.age.trim();
    activeRecord.data.relation = workingCopy.assisted === 'yes' ? workingCopy.relation.trim() : '';
    workingCopy = structuredClone(activeRecord.data);
    dirty = false;
    if (mode === 'submit') activeRecord.state = 'pending';
    persist();
    if (mode === 'submit') {
      navigate('record', activeRecord.id);
      return;
    }
    syncForm();
    saveMessage(storageAvailable
      ? '草稿已保存。可从患者档案重新打开。'
      : '草稿已在当前页面会话中保存。刷新后浏览器不会保留。', 'ok');
    app.querySelector('[data-action="save"]').focus({ preventScroll: true });
  }

  function reportRecords() {
    const search = (report.keyword ?? '').trim().toLowerCase();
    return database.records.filter(record => {
      const patient = database.patients.find(item => item.id === record.patientId);
      return `${patient.name} ${patient.id}`.toLowerCase().includes(search)
        && (!report.start || record.date >= report.start)
        && (!report.end || record.date <= report.end)
        && (!report.scale || record.scaleId === report.scale)
        && (!report.state || record.state === report.state);
    }).sort((first, second) => second.date.localeCompare(first.date) || second.id.localeCompare(first.id));
  }

  function metric(label, value, explanation, glyph, tone = 0) {
    return `<div class="panel metric-card">
      <div class="section-title"><h3>${label}</h3><span class="metric-icon tone-${tone}">${icon(glyph)}</span></div>
      <p class="metric">${value}</p><p class="hint">${explanation}</p>
    </div>`;
  }

  function appliedFilters() {
    const filters = [
      report.keyword?.trim() && `患者：${report.keyword.trim()}`,
      report.start && `开始：${report.start}`,
      report.end && `结束：${report.end}`,
      report.scale && `量表：${scale.name}`,
      report.state && `状态：${states[report.state]}`
    ].filter(Boolean);
    return filters.length
      ? `<div class="row" aria-label="已应用筛选">
          ${filters.map(value => `<span class="filter-tag">${escapeHtml(value)}</span>`).join('')}
        </div>`
      : '<p class="hint">当前显示本院全部演示记录。</p>';
  }

  function reportsPage() {
    const records = reportRecords();
    const submitted = records.filter(record => record.state !== 'draft').length;
    const missing = records.reduce((total, record) =>
      total + questions.filter(({ key }) => !record.data.answers[key]).length, 0
    );
    const totalFields = records.length * questions.length;
    return `${heading('查询统计', `${hospital} · 统计与导出使用同一份筛选结果`)}
      <div class="stack">
        <section class="panel stack" aria-labelledby="filters-title">
          <h2 id="filters-title">筛选评估记录</h2>
          <form id="report-form" class="stack">
            <div class="filters">
              ${field('患者姓名或编号', 'keyword', { value: report.keyword, placeholder: '例如 P-001' })}
              ${field('开始日期', 'start', { type: 'date', value: report.start })}
              ${field('结束日期', 'end', { type: 'date', value: report.end })}
              ${selectField('量表', 'scale', [['', '全部演示量表'], [scale.id, scale.name]], report.scale)}
              ${selectField('状态', 'state', [['', '全部状态'], ...Object.entries(states)], report.state)}
            </div>
            <p id="report-error" class="field-error" role="alert" hidden></p>
            <div class="row">
              <button class="button primary" type="submit">应用筛选</button>
              ${button('重置筛选', 'clear-report')}
            </div>
          </form>
        </section>
        <section class="stats" aria-label="基础统计">
          ${metric('评估记录', records.length, '按当前筛选条件计数', 'document')}
          ${metric('完成率', records.length ? `${Math.round(100 * submitted / records.length)}%` : '—',
            records.length ? `已提交 ${submitted} / ${records.length} 份（待复核或已通过）` : '无符合条件记录，暂无分母', 'check', 1)}
          ${metric('未填题目', missing,
            totalFields ? `量表答案缺失 ${missing} / ${totalFields} 项` : '无符合条件记录', 'more', 2)}
        </section>
        <section class="panel stack" aria-labelledby="results-title">
          <div class="row between">
            <h2 id="results-title">筛选结果 · ${records.length} 条</h2>
            ${button('预览导出', 'export', { disabled: records.length === 0 })}
          </div>
          ${appliedFilters()}
          ${renderTable(['评估编号', '患者', '医院', '日期', '量表', '状态', '操作'],
            recordRows(records, true), '没有符合当前筛选条件的记录。')}
        </section>
      </div>`;
  }

  const exportHeaders = ['来源医院', '本院患者编号', '评估编号', '评估日期', '量表', '量表版本', '状态'];

  function exportCells(record) {
    return [hospital, record.patientId, record.id, record.date, scale.name, scale.version, states[record.state]];
  }

  function openExport() {
    const records = reportRecords();
    const preview = records.slice(0, 3).map(record =>
      `<tr>${exportCells(record).map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
    );
    exportDialog.innerHTML = `<div class="panel stack">
      <h2 id="export-title">演示导出预览</h2>
      <p>共 ${records.length} 条虚构记录，以下预览前 ${preview.length} 条。下载会包含当前筛选的全部结果。</p>
      ${appliedFilters()}
      ${renderTable(exportHeaders, preview, '没有可导出的记录。')}
      <div class="row">
        <form method="dialog"><button type="submit" class="button">取消</button></form>
        ${button('下载演示 CSV', 'download', { primary: true })}
      </div>
    </div>`;
    exportDialog.showModal();
  }

  function downloadReport() {
    const rows = [exportHeaders, ...reportRecords().map(exportCells)];
    const csv = rows.map(row => row.map(cell => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'T004-虚构评估摘要.csv';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    exportDialog.close();
  }

  document.addEventListener('click', event => {
    const errorLink = event.target.closest('[data-error-target]');
    if (errorLink) {
      event.preventDefault();
      focusFormField(errorLink.dataset.errorTarget);
      return;
    }
    const control = event.target.closest('[data-action]');
    if (!control || busy) return;
    const { action, id } = control.dataset;
    switch (action) {
      case 'logout':
        if (dirty && !window.confirm('有未保存的修改，确定退出登录？')) break;
        try {
          sessionStorage.removeItem(AUTH_STORAGE_KEY);
        } catch {
          // 存储不可用时直接回登录页。
        }
        window.location.assign('login.html');
        break;
      case 'patients':
      case 'patient':
      case 'register':
      case 'assessment':
      case 'record':
      case 'reports':
        navigate(action, id);
        break;
      case 'clear-patients':
        patientSearch = '';
        navigate('patients');
        break;
      case 'clear-report':
        report = {};
        navigate('reports');
        break;
      case 'save':
      case 'fail':
      case 'retry':
      case 'submit':
        void saveRecord(action);
        break;
      case 'next-unanswered': {
        const question = questions.find(({ key }) => !workingCopy.answers[key]);
        if (question) focusFormField(`answer-${question.number}`);
        break;
      }
      case 'export':
        openExport();
        break;
      case 'download':
        downloadReport();
        break;
    }
  });

  app.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    if (busy) return;
    const values = Object.fromEntries(new FormData(form));
    if (form.id === 'patient-search') {
      patientSearch = values.keyword;
      navigate('patients');
    }
    if (form.id === 'register') {
      const name = values.patientName.trim();
      if (!name) {
        const error = form.querySelector('.field-error');
        error.textContent = '请输入虚构患者姓名。';
        error.hidden = false;
        form.elements.patientName.focus();
        return;
      }
      const id = newId('P', database.patients);
      database.patients.push({ id, name });
      persist();
      navigate('patient', id);
    }
    if (form.id === 'assessment') {
      const id = newId('E', database.records);
      database.records.push({
        id, patientId: activePatient.id, scaleId: values.scale, date: values.date, state: 'draft',
        data: { age: '', assisted: '', relation: '', answers: {} }
      });
      persist();
      navigate('record', id);
    }
    if (form.id === 'report-form') {
      const error = form.querySelector('#report-error');
      if (values.start && values.end && values.start > values.end) {
        error.textContent = '结束日期不能早于开始日期。当前结果仍使用上次应用的筛选条件。';
        error.hidden = false;
        form.elements.end.focus();
        return;
      }
      report = values;
      navigate('reports');
    }
  });

  app.addEventListener('input', event => {
    const { name, value } = event.target;
    if (!event.target.closest('#questionnaire') || busy) return;
    if (name.startsWith('scdq9.')) {
      workingCopy.answers[name] = value;
    } else {
      workingCopy[name] = value;
      if (name === 'assisted' && value !== 'yes') {
        workingCopy.relation = '';
        app.querySelector('#relation').value = '';
      }
    }
    dirty = JSON.stringify(workingCopy) !== JSON.stringify(activeRecord.data);
    saveOutcome = '';
    app.querySelector('#save-feedback').hidden = true;
    syncForm();
  });

  window.addEventListener('beforeunload', event => {
    if (dirty) event.preventDefault();
  });

  function isSignedIn() {
    try {
      if (sessionStorage.getItem(AUTH_STORAGE_KEY) === '1') return true;
    } catch {
      // 存储不可用时看查询参数。
    }
    return new URLSearchParams(window.location.search).get('demo-signed-in') === '1';
  }

  if (isSignedIn()) {
    draw();
  } else {
    window.location.replace('login.html');
  }
