  const app = document.querySelector('#app');
  const topbar = document.querySelector('#topbar');
  const exportDialog = document.querySelector('#export-dialog');
  const storageKey = 'ad-scale-t004-demo-v1';
  const hospital = '示例一院';

  const scale = { id: 'scdq9', name: 'SCD-Q9', version: 'ad-course-scdq9-v1' };
  const mmse = { id: 'mmse', name: 'MMSE', version: '演示占位' };
  const scales = [scale, mmse];
  const respondents = { staff: '医生填写', self: '患者填写', family: '家属填写' };
  const states = {
    draft: '草稿',
    pending: '待复核',
    returned: '已退回',
    done: '已通过'
  };
  const assessmentActions = {
    draft: ['继续填写', 'record'],
    pending: ['查看并复核', 'review'],
    returned: ['继续修订', 'record']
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
  let savedSnapshot;
  let database = prepareDatabase(load());
  let clinic = database.clinic;
  let writePending = false;
  let retryDoctorWrite;
  const storageWriteFailed = new Error('Doctor data could not be saved');
  const storageVersionChanged = new Error('Doctor data changed before saving');
  const visitStates = { booked: '已预约', waiting: '候诊', started: '接诊中', finished: '已完成', cancelled: '已取消' };
  const nextVisitState = { booked: ['waiting', '标记候诊'], waiting: ['started', '开始接诊'], started: ['finished', '完成接诊'] };
  const summaryLabels = { conclusion: '诊断或初步判断', advice: '诊疗建议', followUp: '建议复诊日期', note: '复诊说明' };
  const summaryFields = Object.keys(summaryLabels);
  let screen = 'doctor-home';
  let screenId;
  const navigationHistory = [];
  const pageLabels = {
    'doctor-home': '医生工作台', patients: '患者档案列表', patient: '患者档案',
    register: '新建患者', 'edit-patient': '编辑患者', encounter: '本次接诊',
    assessment: '创建评估', overview: '评估概览', record: '量表记录详情', 'record-progress': '量表填写进度',
    evaluations: '量表记录', 'review-queue': '量表复核', review: '复核详情',
    'care-plan': '就诊摘要与随访', 'doctor-inbox': '消息', 'doctor-help': '帮助'
  };
  let activeVisit;
  let doctorMessage = '';
  let selectedThread = '';
  let inboxFilter = 'all';
  const replyDrafts = new Map();
  let reviewListTab = 'pending';
  let reviewStateFilter = '';
  let followUpVisitId = '';
  let followUpFilter = '';
  const followUpMethods = ['电话', '线上消息', '线下复诊', '其他'];
  let activePatient;
  let activeRecord;
  let workingCopy;
  let dirty = false;
  let busy = false;
  let saveOutcome = '';
  let validationMode;
  let patientSearch = '';
  let assessmentTab = 'work';
  const assessmentFilters = { work: {}, all: {} };
  const writeActions = new Set(['open-thread', 'toggle-thread-unread', 'add-visit-scale', 'assign-task',
    'publish-summary', 'clinic-report', 'approve-review', 'save', 'retry', 'submit']);
  const writeForms = new Set(['respondent-settings', 'follow-up-form', 'doctor-reply', 'encounter-form',
    'observation-form', 'return-review', 'register', 'assessment']);

  function load() {
    try {
      const saved = localStorage.getItem(storageKey);
      savedSnapshot = saved;
      return saved ? JSON.parse(saved) : structuredClone(seed);
    } catch {
      storageAvailable = false;
      return structuredClone(seed);
    }
  }

  function prepareDatabase(store) {
    store.clinic ??= clinicSample();
    store.doctorInbox ??= inboxSample();
    for (const visit of store.clinic.visits) {
      visit.assessmentIds ??= visit.assessmentId ? [visit.assessmentId] : [];
    }
    return store;
  }

  function hasLatestDoctorData() {
    try {
      const latest = localStorage.getItem(storageKey);
      storageAvailable = true;
      return latest === savedSnapshot;
    } catch {
      storageAvailable = false;
      return true;
    }
  }

  function persist() {
    const latest = hasLatestDoctorData();
    if (!latest || !storageAvailable) {
      if (writePending) throw latest ? storageWriteFailed : storageVersionChanged;
      return;
    }
    try {
      const snapshot = JSON.stringify(database);
      localStorage.setItem(storageKey, snapshot);
      savedSnapshot = snapshot;
    } catch {
      storageAvailable = false;
      if (writePending) throw storageWriteFailed;
    }
  }

  function showStorageNotice(message, actionLabel = '载入最新数据', action = 'sync-doctor-data') {
    const region = exportDialog.open ? exportDialog.querySelector('.panel') : app;
    let notice = region.querySelector('.doctor-storage-notice');
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'notice doctor-feedback doctor-storage-notice row between';
      notice.tabIndex = -1;
      region.prepend(notice);
    }
    notice.innerHTML = `<p role="alert">${escapeHtml(message)}</p>
      ${actionLabel ? button(actionLabel, action) : ''}`;
    notice.focus();
  }

  function editContext(store) {
    if (screen === 'edit-patient') return store.patients.find(patient => patient.id === screenId);
    if (['record', 'review'].includes(screen)) return store.records.find(record => record.id === screenId);
    if (screen === 'encounter' || (screen === 'care-plan' && screenId)) {
      const visit = store.clinic.visits.find(item => item.id === screenId);
      return [visit, store.records.filter(record => visit?.assessmentIds.includes(record.id)),
        store.clinic.reports.filter(report => report.visitId === screenId)];
    }
    return null;
  }

  function syncDoctorData(discardChanges = false) {
    const snapshot = localStorage.getItem(storageKey);
    const latest = prepareDatabase(snapshot ? JSON.parse(snapshot) : structuredClone(seed));
    const sameContext = JSON.stringify(editContext(database)) === JSON.stringify(editContext(latest));
    if (!sameContext && (dirty || exportDialog.open) && !discardChanges) {
      showStorageNotice('当前记录也已更新，输入仍保留在本页。请先复制要保留的内容，再载入最新记录。', '载入最新记录', 'discard-and-sync');
      return;
    }
    savedSnapshot = snapshot;
    replaceDoctorDatabase(latest);
    if (!sameContext) {
      if (exportDialog.open) exportDialog.close();
      dirty = false;
      navigate(screen, screenId, { replace: true });
      showStorageNotice('已载入最新记录，请核对后再操作。', '');
    } else {
      showStorageNotice('已载入最新数据，本页输入仍在。请重新提交。', '');
    }
  }

  function replaceDoctorDatabase(latest) {
    database = latest;
    clinic = latest.clinic;
    activeVisit = clinic.visits.find(visit => visit.id === activeVisit?.id);
    activePatient = database.patients.find(patient => patient.id === activePatient?.id);
    activeRecord = database.records.find(record => record.id === activeRecord?.id);
  }

  async function runDoctorWrite(write) {
    if (writePending) return;
    writePending = true;
    try {
      const apply = async () => {
        if (!hasLatestDoctorData()) {
          showStorageNotice('其他标签页更新了数据，本次未保存。本页输入仍在。');
          return;
        }
        const before = structuredClone(database);
        const beforeState = { dirty, doctorMessage, workingCopy, selectedThread, saveOutcome };
        retryDoctorWrite = undefined;
        try {
          await write();
        } catch (error) {
          if (error !== storageWriteFailed && error !== storageVersionChanged) throw error;
          replaceDoctorDatabase(before);
          ({ dirty, doctorMessage, workingCopy, selectedThread, saveOutcome } = beforeState);
          if (error === storageVersionChanged) {
            showStorageNotice('其他标签页更新了数据，本次未保存。本页输入仍在。');
          } else {
            retryDoctorWrite = { write, page: app.querySelector('h1') };
            showStorageNotice('浏览器存储写入失败，本次未保存。当前输入仍在，可以重试。', '重试保存', 'retry-doctor-write');
          }
        }
      };
      if (navigator.locks) await navigator.locks.request(storageKey, apply);
      else await apply();
    } finally {
      writePending = false;
    }
  }

  function today() {
    const date = new Date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
  }

  function clinicSample() {
    return {
      visits: [
        { id: 'V-001', patientId: 'P-001', date: '2026-11-15', time: '09:00', state: 'finished', assessmentIds: ['E-001'],
          published: { conclusion: '已完成本次评估，后续结合检查结果复核。', advice: '下次就诊时携带既往检查资料。', publishedAt: '2026-11-15 10:00' } },
        { id: 'V-002', patientId: 'P-001', date: today(), time: '09:30', state: 'waiting', assessmentIds: ['E-002'] },
        { id: 'V-003', patientId: 'P-002', date: today(), time: '10:00', state: 'started', assessmentIds: ['E-003'] },
        { id: 'V-004', patientId: 'P-003', date: today(), time: '10:30', state: 'booked', assessmentIds: [] }
      ],
      reports: [{ id: 'R-002', visitId: 'V-002', title: '本次检查报告', returned: false, publishedAt: '' }]
    };
  }

  function ensureTodayVisitExamples(date) {
    if (clinic.todayVisitExamples?.date === date || !hasLatestDoctorData()) return;
    const examples = [
      { name: '示例患者周宁', time: '11:00', state: 'booked' },
      { name: '示例患者林悦', time: '11:30', state: 'waiting' },
      { name: '示例患者陈安', time: '14:00', state: 'started' },
      { name: '示例患者沈清', time: '14:30', state: 'finished' },
      { name: '示例患者许禾', time: '15:00', state: 'cancelled' }
    ];
    const patientIds = { ...clinic.todayVisitExamples?.patientIds };
    for (const { name, time, state } of examples) {
      let patientId = patientIds[name];
      if (!patientId && clinic.additionalVisitExamplesAdded) {
        const legacyPatient = database.patients.find(patient => patient.name === name &&
          clinic.visits.some(visit => visit.patientId === patient.id && visit.time === time));
        patientId = legacyPatient?.id;
      }
      if (!patientId) {
        patientId = newId('P', database.patients);
        database.patients.push({ id: patientId, name });
      }
      patientIds[name] = patientId;
      if (clinic.visits.some(visit => visit.patientId === patientId && visit.date === date && visit.time === time)) continue;
      const visit = { id: newId('V', clinic.visits), patientId, date, time, state, assessmentIds: [] };
      if (state === 'finished') {
        visit.published = { conclusion: '本次演示接诊已完成。', publishedAt: `${date} ${time}` };
      }
      clinic.visits.push(visit);
    }
    clinic.todayVisitExamples = { date, patientIds };
    persist();
  }

  function inboxSample() {
    return [
      { id: 'M-001', role: '患者', patientId: 'P-001', recordId: 'E-002', unread: true, messages: [
        { from: 'visitor', time: '2026-12-14 09:12', text: '张医生，我昨天填写的量表还没完成，可以从草稿继续吗？' }
      ] },
      { id: 'M-002', role: '家属', sender: '示例家属甲', patientId: 'P-001', recordId: 'E-002', unread: true, messages: [
        { from: 'visitor', time: '2026-12-14 08:46', text: '我在协助患者填写。请问代填内容核对好以后，从哪里提交？' }
      ] },
      { id: 'M-003', role: '患者', patientId: 'P-002', recordId: 'E-003', unread: false, messages: [
        { from: 'visitor', time: '2026-12-13 16:05', text: '我已经提交评估，请问从哪里可以查看处理进度？' },
        { from: 'doctor', time: '2026-12-13 16:20', text: '可以到「我的评估」查看这份量表的当前状态。' }
      ] }
    ];
  }

  function scaleFor(record) {
    return scales.find(item => item.id === record.scaleId) ?? scale;
  }

  function editable(record) {
    return record.state === 'draft' || record.state === 'returned';
  }

  function awaitingRespondent(record) {
    return editable(record) && ['self', 'family'].includes(record.respondent);
  }

  function canAssignRecord(record) {
    return record?.scaleId === scale.id && editable(record);
  }

  function visitForRecord(record) {
    return clinic.visits.find(visit => visit.patientId === record.patientId && visit.assessmentIds.includes(record.id));
  }

  function visitRecords(visit) {
    return database.records.filter(record => record.patientId === visit.patientId && visit.assessmentIds.includes(record.id));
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

  function back() {
    const previous = navigationHistory.at(-1);
    if (!previous) return '';
    const label = previous.screen === 'care-plan' && previous.id ? '随访详情' : pageLabels[previous.screen];
    return `<button type="button" class="back" data-action="go-back">
      <span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回${label}</button>`;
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
    return `<dl class="meta">${entries.map(([label, value, control]) =>
      `<div><dt>${label}</dt>${control
        ? `<dd class="row"><span id="${control.valueId}">${escapeHtml(value)}</span>${control.button}</dd>`
        : `<dd>${escapeHtml(value)}</dd>`}</div>`).join('')}</dl>`;
  }

  function renderTable(headers, rows, emptyMessage) {
    return `<div class="table-wrap"><table>
      <thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.join('') : `<tr><td class="empty" colspan="${headers.length}">${emptyMessage}</td></tr>`}</tbody>
    </table></div>`;
  }

  function capturePage() {
    const page = { screen, id: screenId, scrollTop: window.scrollY };
    switch (screen) {
      case 'patients':
        return { ...page, patientSearch };
      case 'evaluations':
        return { ...page, assessmentTab, assessmentFilters: { ...assessmentFilters } };
      case 'review-queue':
        return { ...page, reviewListTab, reviewStateFilter };
      case 'care-plan':
        return { ...page, followUpFilter };
      case 'doctor-inbox':
        return {
          ...page, selectedThread, inboxFilter,
          chatScrollTop: app.querySelector('.doctor-chat-log')?.scrollTop,
          threadScrollTop: app.querySelector('.doctor-thread-list')?.scrollTop
        };
      default:
        return page;
    }
  }

  function restorePage(page) {
    switch (page.screen) {
      case 'patients':
        patientSearch = page.patientSearch;
        break;
      case 'evaluations':
        assessmentTab = page.assessmentTab;
        Object.assign(assessmentFilters, page.assessmentFilters);
        break;
      case 'review-queue':
        reviewListTab = page.reviewListTab;
        reviewStateFilter = page.reviewStateFilter;
        break;
      case 'care-plan':
        followUpFilter = page.followUpFilter;
        break;
      case 'doctor-inbox':
        selectedThread = page.selectedThread;
        inboxFilter = page.inboxFilter;
        break;
    }
  }

  function goBack() {
    const previous = navigationHistory.at(-1);
    if (previous) navigate(previous.screen, previous.id, { restore: previous });
  }

  function navigate(target, id, { defaultAssessmentTab = false, replace = false, restore, registration } = {}) {
    if (busy || (dirty && !registration && !window.confirm('有未保存的修改，确定离开此表单？'))) return false;
    const visit = target === 'encounter' || (target === 'care-plan' && id)
      ? clinic.visits.find(item => item.id === id) : undefined;
    if ((target === 'encounter' || (target === 'care-plan' && id)) && !visit) return false;
    const needsRecord = ['record', 'record-progress', 'overview', 'review'].includes(target);
    const record = needsRecord ? database.records.find(item => item.id === id) : undefined;
    if (needsRecord && (!record || (target === 'review' && record.state === 'draft'))) return false;
    if (target === 'record' || target === 'record-progress') {
      target = awaitingRespondent(record) ? 'record-progress' : 'record';
    }
    const needsPatient = ['patient', 'assessment', 'edit-patient'].includes(target);
    const patient = needsPatient || record
      ? database.patients.find(item => item.id === (record?.patientId ?? id)) : undefined;
    if ((needsPatient || record) && !patient) return false;

    const previous = navigationHistory.at(-1);
    if (replace && previous?.screen === target && previous.id === id) restore = previous;
    const changedPage = target !== screen || id !== screenId;
    if (restore) {
      navigationHistory.pop();
      restorePage(restore);
    } else {
      if (changedPage && !replace) navigationHistory.push({ ...capturePage(), registration });
      if (defaultAssessmentTab) assessmentTab = 'work';
      if (target === 'review-queue' && changedPage) reviewListTab = 'pending';
    }

    if (target === 'encounter') activeVisit = visit;
    if (target === 'care-plan') followUpVisitId = id ?? '';
    if (patient) activePatient = patient;
    if (record) {
      activeRecord = record;
      workingCopy = structuredClone(record.data);
    }
    dirty = false;
    doctorMessage = '';
    saveOutcome = '';
    validationMode = undefined;
    screen = target;
    screenId = id;
    draw();
    window.scrollTo(0, restore?.scrollTop ?? 0);
    const chatLog = app.querySelector('.doctor-chat-log');
    if (chatLog && restore?.chatScrollTop !== undefined) chatLog.scrollTop = restore.chatScrollTop;
    const threadList = app.querySelector('.doctor-thread-list');
    if (threadList && restore?.threadScrollTop !== undefined) threadList.scrollTop = restore.threadScrollTop;
    app.querySelector('h1').focus({ preventScroll: true });
    if (restore?.registration) restoreRegistration(restore.registration);
    return true;
  }

  function restoreRegistration(values) {
    const form = app.querySelector('#register');
    for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value;
    dirty = true;
    confirmDistinctPatient(form, values.patientName.trim(), values.birthDate);
  }

  function draw() {
    const nav = [['doctor-home', '工作台', 'clock'], ['patients', '患者档案', 'document'], ['evaluations', '量表记录', 'edit'], ['care-plan', '就诊摘要与随访', 'check'], ['doctor-inbox', '消息', 'message'], ['doctor-help', '帮助', 'help']];
    const unread = database.doctorInbox.filter(thread => thread.unread).length;
    const section = { encounter: 'doctor-home', patient: 'patients', register: 'patients', 'edit-patient': 'patients', assessment: 'evaluations', overview: 'evaluations', record: 'evaluations', 'record-progress': 'evaluations', 'review-queue': 'evaluations', review: 'evaluations' }[screen] ?? screen;
    topbar.innerHTML = `<div class="brand"><span class="brand-mark" aria-hidden="true">${icon('brand')}</span>AD 量表工作台</div>
      <nav aria-label="主要导航">${nav.map(([id, label, glyph]) => `<button type="button" class="nav-button" data-action="${id}" ${section === id ? 'aria-current="page"' : ''}>${icon(glyph)}${label}${id === 'doctor-inbox' && unread ? `<span class="doctor-message-count" aria-label="${unread} 条未读会话">${unread}</span>` : ''}</button>`).join('')}</nav>
      <div class="account"><div><span class="account-name">录入员 01</span>
        <span class="account-role">医务人员 · ${hospital}</span></div>
        <button type="button" class="nav-button" data-action="logout">
          ${icon('logout')}退出当前用户</button></div>`;
    const views = {
      'doctor-home': doctorHome, encounter: encounterPage, evaluations: evaluationsPage, 'care-plan': carePlanPage,
      'review-queue': reviewQueuePage, review: reviewPage, patients: patientsPage, patient: patientPage, register: registerPage,
      'edit-patient': registerPage, assessment: assessmentPage, overview: overviewPage, record: recordPage,
      'record-progress': recordPage, 'doctor-help': doctorHelpPage, 'doctor-inbox': doctorInboxPage
    };
    const threadScrollTop = app.querySelector('.doctor-thread-list')?.scrollTop;
    app.innerHTML = back() + views[screen]();
    if (screen === 'record' && editable(activeRecord) && activeRecord.scaleId !== mmse.id) syncForm();
    if (screen === 'doctor-inbox') {
      const log = app.querySelector('.doctor-chat-log');
      if (log) log.scrollTop = log.scrollHeight;
      const threadList = app.querySelector('.doctor-thread-list');
      if (threadList && threadScrollTop !== undefined) threadList.scrollTop = threadScrollTop;
    }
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

  function recordRows(records) {
    return records.map(record => {
      const [label, action] = assessmentEntry(record, '');
      return `<tr>
        <td class="code">${record.id}</td>
        <td class="code">${record.date}</td><td>${scaleFor(record).name}</td><td>${status(record.state)}</td>
        <td><div class="row">${button(label, action, { id: record.id, link: true })}
        ${button('评估概览', 'overview', { id: record.id, link: true })}</div></td>
      </tr>`;
    });
  }

  function patientPage() {
    const patient = activePatient;
    const history = historyFor(patient.id);
    const visits = clinic.visits.filter(visit => visit.patientId === patient.id)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || b.id.localeCompare(a.id));
    return `${heading(escapeHtml(patient.name), `${patient.id} · ${hospital}`,
        `<div class="row">${button('编辑档案', 'edit-patient', { id: patient.id })}${button('创建评估', 'assessment', { id: patient.id, primary: true, glyph: 'plus' })}</div>`)}
      <div class="stack">
        <section class="panel profile-banner" aria-label="患者评估概览">
          ${meta([['本院编号', patient.id], ['评估次数', `${history.length} 次`],
            ['最近评估', history[0]?.date ?? '暂无评估']])}
        </section>
        ${doctorPanel('患者资料', `${meta([['性别', patient.sex || '未填写'], ['出生日期', patient.birthDate || '未填写'], ['联系电话', patient.phone || '未填写']])}
          ${patient.contactName || patient.contactRelation || patient.contactPhone ? meta([['协助联系人', patient.contactName || '未填写'],
            ['与患者关系', patient.contactRelation || '未填写'], ['联系人电话', patient.contactPhone || '未填写']]) : ''}
          ${patient.notes ? `<div><h3>建档备注</h3><p class="doctor-copy">${escapeHtml(patient.notes)}</p></div>` : ''}`)}
        ${doctorPanel('历次就诊', doctorList(visits.map(patientVisitHistory), '暂无就诊记录。'))}
        <section class="panel stack" aria-labelledby="history-title">
          <div class="section-title"><h2 id="history-title">历史评估</h2><span>按评估日期倒序</span></div>
          ${renderTable(['评估编号', '日期', '量表', '状态', '操作'], recordRows(history), '该患者暂无评估。')}
        </section>
      </div>`;
  }

  function patientVisitHistory(visit) {
    const summary = visit.published;
    const summaryRows = summaryFields.filter(key => summary?.[key]).map(key =>
      `<div><dt>${summaryLabels[key]}</dt><dd class="doctor-copy">${escapeHtml(summary[key])}</dd></div>`);
    const reports = reportsForVisit(visit);
    return `<div class="doctor-visit-history" data-visit-id="${escapeHtml(visit.id)}">
      <div class="row between">
        <div class="row"><h3>${escapeHtml([visit.date, visit.time].filter(Boolean).join(' '))}</h3>${visitBadge(visit)}</div>
        ${button('查看接诊', 'encounter', { id: visit.id, link: true })}
      </div>
      <div class="doctor-visit-summary">
        <h4>已发布就诊摘要</h4>
        ${summaryRows.length ? `<dl class="doctor-visit-summary-fields">${summaryRows.join('')}</dl>` : '<p class="hint">暂无已发布摘要。</p>'}
      </div>
      <div class="doctor-visit-reports">
        <h4>关联检查报告</h4>
        ${reports.length ? `<ul>${reports.map(report => `<li><span>${escapeHtml(report.title)}</span>
          <span class="hint">${escapeHtml(reportStatusText(report))}</span></li>`).join('')}</ul>
          ${button('查看检查与报告', 'todo-report', { id: visit.id, link: true })}` : '<p class="hint">暂无关联报告。</p>'}
      </div>
    </div>`;
  }

  function registerPage() {
    const patient = screen === 'edit-patient' ? activePatient : null;
    const actions = `<div class="row">${button('取消', 'go-back')}
      <button class="button primary" type="submit" form="register">保存并查看档案</button></div>`;
    return `<div class="doctor-register-head">${heading(patient ? '编辑患者' : '新建患者', `${hospital} · 请填写虚构资料`, actions)}</div>
      <div class="doctor-columns"><form id="register" class="stack">
        ${doctorPanel('基本资料', `<div class="patient-form-fields">
          ${field('患者姓名（必填）', 'patientName', { value: patient?.name, placeholder: '例如 示例患者丁', required: true })}
          ${selectField('性别', 'sex', [['', '请选择'], ['男', '男'], ['女', '女'], ['其他', '其他']], patient?.sex)}
          ${field('出生日期', 'birthDate', { type: 'date', value: patient?.birthDate })}</div><p class="field-error" role="alert" hidden></p>
          ${patient ? '' : '<div id="duplicate-patients" class="notice stack" tabindex="-1" hidden></div>'}`)}
        ${doctorPanel('联系方式', `<div class="patient-form-fields patient-contact-fields">
          ${field('患者联系电话', 'phone', { type: 'tel', value: patient?.phone })}
          ${field('协助联系人姓名', 'contactName', { value: patient?.contactName })}
          ${field('与患者关系', 'contactRelation', { value: patient?.contactRelation, placeholder: '例如 子女' })}
          ${field('联系人电话', 'contactPhone', { type: 'tel', value: patient?.contactPhone })}</div>`)}
        <section class="panel">${doctorText('建档备注', 'notes', patient?.notes)}</section>
      </form><aside aria-label="建档信息">${doctorPanel('建档信息', `${meta([['所属医院', hospital], ['本院编号', patient?.id ?? '保存后自动生成']])}
        <p class="hint">姓名为必填项，其余信息可以之后从患者档案补充。</p>`)}</aside></div>`;
  }

  function confirmDistinctPatient(form, name, birthDate, submitter) {
    const normalizedName = name.replace(/\s+/g, '').toLowerCase();
    const matches = database.patients.filter(patient => patient.name.replace(/\s+/g, '').toLowerCase() === normalizedName &&
      (!birthDate || !patient.birthDate || patient.birthDate === birthDate));
    if (!matches.length) return true;
    const notice = form.querySelector('#duplicate-patients');
    const ids = matches.map(patient => patient.id).join(',');
    if (submitter?.value === 'create-duplicate' && !notice.hidden && notice.dataset.matches === ids) return true;
    notice.dataset.matches = ids;
    notice.innerHTML = `<div><h3>发现疑似重复档案</h3><p class="hint">核对患者编号和出生日期后，可查看已有档案或继续新建。</p></div>
      ${doctorList(matches.map(patient => taskRow(escapeHtml(patient.name),
        `${escapeHtml(patient.id)} · 出生日期 ${escapeHtml(patient.birthDate || '未填写')}`,
        button('查看已有档案', 'inspect-duplicate-patient', { id: patient.id, link: true }))), '')}
      <div><button class="button" type="submit" value="create-duplicate">继续新建</button></div>`;
    notice.hidden = false;
    notice.focus();
    return false;
  }

  function assessmentPage() {
    return `${heading('创建评估', `${escapeHtml(activePatient.name)} · ${activePatient.id} · ${hospital}`)}
      <form id="assessment" class="panel form-narrow stack">
        <div class="filters">${field('评估日期', 'date', { type: 'date', value: today(), required: true })}</div>
        <fieldset><legend>选择量表</legend>${scales.map(item => `<label class="option"><input type="radio" name="scale" value="${item.id}" required>
          <span>${item.name} <span class="hint">· ${item.version}</span></span></label>`).join('')}</fieldset>
        <div class="row"><button class="button primary" type="submit" value="record">创建并开始填写</button>
          <button class="button" type="submit" value="overview">创建并查看概览</button></div>
      </form>`;
  }

  function doctorPanel(title, contents, id) {
    return `<section class="panel stack${id ? ' doctor-section' : ''}"${id ? ` id="${id}" tabindex="-1"` : ''}><h2>${title}</h2>${contents}</section>`;
  }

  function doctorList(items, empty) {
    return items.length ? `<ul class="doctor-list">${items.map(item => `<li>${item}</li>`).join('')}</ul>` : `<p class="hint">${empty}</p>`;
  }

  function taskRow(title, description, action) {
    return `<div class="row between"><div><strong>${title}</strong><span class="hint">${description}</span></div>${action}</div>`;
  }

  function visitBadge(visit) {
    const tone = { booked: 'draft', waiting: 'pending', started: 'pending', finished: 'done', cancelled: 'returned' };
    return `<span class="status ${tone[visit.state]}">${visitStates[visit.state]}</span>`;
  }

  function draftDiffers(visit) {
    return visit.draft && summaryFields.some(key => (visit.draft[key] ?? '') !== (visit.published?.[key] ?? ''));
  }

  function doctorHome() {
    const date = today();
    ensureTodayVisitExamples(date);
    const todayVisits = clinic.visits.filter(visit => visit.date === date).sort((a, b) => a.time.localeCompare(b.time));
    const rows = todayVisits.map(visit => {
      const patient = database.patients.find(item => item.id === visit.patientId);
      const label = nextVisitState[visit.state] ? '进入接诊' : '查看接诊';
      return `<tr><td>${patientIdentity(patient, true)}</td><td>${escapeHtml(visit.time)}</td>
        <td>${visitBadge(visit)}</td><td>${button(label, 'encounter', { id: visit.id, link: true })}</td></tr>`;
    });
    const work = [];
    for (const record of database.records.filter(record => record.state === 'pending')) {
      work.push(taskRow(recordTitle(record), `待复核 · ${record.id}`, button('查看并复核', 'review', { id: record.id, link: true })));
    }
    for (const item of clinic.reports.filter(item => item.returned && !item.publishedAt)) {
      const visit = clinic.visits.find(visit => visit.id === item.visitId);
      if (visit) work.push(taskRow(`${patientName(visit.patientId)} · ${escapeHtml(item.title)}`, `新回传报告 · ${visit.date}`,
        button('处理报告', 'todo-report', { id: visit.id, link: true })));
    }
    for (const visit of clinic.visits) {
      if (draftDiffers(visit) || (visit.state === 'finished' && !visit.published)) {
        work.push(taskRow(`${patientName(visit.patientId)} · 就诊摘要`, `${visit.published ? '更正待发布' : '待发布'} · ${visit.date}`,
          button('打开摘要', 'todo-summary', { id: visit.id, link: true })));
      }
      const latest = followUpHistory(visit)[0];
      const followUpDate = latest?.outcome === 'unreached' ? latest.nextDate : latest?.nextDate || visit.published?.followUp;
      const followUpState = followUpStatus(visit);
      const needsFollowUp = followUpDate ? followUpDate <= today() && ['pending', 'waiting'].includes(followUpState) : followUpState === 'pending';
      if (needsFollowUp) {
        const detail = [followUpState === 'pending' ? '待跟进' : '待随访', followUpDate].filter(Boolean).join(' · ');
        work.push(taskRow(`${patientName(visit.patientId)} · 复诊随访`, detail,
          button('查看随访', 'open-follow-up', { id: visit.id, link: true })));
      }
    }
    for (const record of database.records.filter(record => editable(record) && !['family', 'self'].includes(record.respondent))) {
      work.push(taskRow(recordTitle(record), `${states[record.state]} · ${record.id}`,
        button(record.state === 'returned' ? '继续修订' : '继续记录', 'record', { id: record.id, link: true })));
    }
    const shortcuts = `<div class="row" role="group" aria-label="患者快捷操作">
      ${button('查找患者', 'find-patient')}${button('新建患者', 'register', { primary: true, glyph: 'plus' })}</div>`;
    return heading('医生工作台', `${hospital} · 记忆门诊 · ${today()}`, shortcuts) + `<div class="doctor-columns">
      ${doctorPanel(`今日接诊 · ${rows.length} 人`, renderTable(['患者', '预约时间', '状态', '操作'], rows, '今日暂无接诊安排。'))}
      <aside class="doctor-rail doctor-tasks${work.length ? ' has-tasks' : ''}" aria-label="待办事项">${doctorPanel(`待办事项 · ${work.length} 项`, `<div>${button('查看全部待复核', 'review-queue', { link: true })}</div>
        ${doctorList(work, '暂无待办。')}`)}</aside></div>`;
  }

  function patientName(id) {
    return escapeHtml(database.patients.find(patient => patient.id === id)?.name ?? id);
  }

  function recordTitle(record) {
    return `${patientName(record.patientId)} · ${scaleFor(record).name}`;
  }

  function doctorText(label, name, value) {
    return `<label class="field">${label}<textarea name="${name}" maxlength="500">${escapeHtml(value)}</textarea></label>`;
  }

  function encounterCompletion(visit, reports) {
    if (visit.state !== 'finished') return '';
    const tasks = [];
    if (!visit.published || draftDiffers(visit)) {
      tasks.push(taskRow(visit.published ? '摘要更正待发布' : '摘要待发布', '',
        '<a class="link" href="#doctor-summary-focus">继续编辑摘要</a>'));
    }
    const scales = visitRecords(visit);
    const scaleTasks = ['draft', 'pending', 'returned'].map(state => {
      const count = scales.filter(record => record.state === state).length;
      const label = state === 'draft' ? '待填写' : states[state];
      return count ? `${label} ${count} 份` : '';
    }).filter(Boolean);
    if (scaleTasks.length) {
      tasks.push(taskRow('本次量表', scaleTasks.join(' · '), '<a class="link" href="#doctor-scales">查看量表</a>'));
    }
    const awaitingReport = reports.filter(item => !item.returned && !item.publishedAt).length;
    const unpublishedReport = reports.filter(item => item.returned && !item.publishedAt).length;
    const reportTasks = [
      awaitingReport && `待回传 ${awaitingReport} 份`,
      unpublishedReport && `已回传待发布 ${unpublishedReport} 份`
    ].filter(Boolean);
    if (reportTasks.length) {
      tasks.push(taskRow('检查报告', reportTasks.join(' · '), '<a class="link" href="#doctor-report-focus">查看报告</a>'));
    }
    return `<section class="panel stack doctor-completion${tasks.length ? ' has-tasks' : ''}"
        id="doctor-encounter-completion" tabindex="-1" aria-labelledby="doctor-completion-title">
      <h2 id="doctor-completion-title">接诊已完成</h2>
      ${doctorList(tasks, '本次接诊暂无待处理的摘要、量表或报告。')}
    </section>`;
  }

  function reportsForVisit(visit) {
    return clinic.reports.filter(item => item.visitId === visit.id);
  }

  function reportStatusText(report) {
    if (report.publishedAt) return `已发布 · ${report.publishedAt}`;
    return report.returned ? '已回传，待发布' : '尚未回传';
  }

  function encounterPage() {
    const visit = activeVisit;
    const cancelled = visit.state === 'cancelled';
    const draft = visit.draft ?? visit.published ?? {};
    const next = nextVisitState[visit.state];
    const history = clinic.visits.filter(item => item.patientId === visit.patientId && item.id !== visit.id && item.published)
      .sort((a, b) => b.date.localeCompare(a.date)).map(item => `<strong>${escapeHtml(item.date)}</strong> · ${escapeHtml(item.published.conclusion || '已发布就诊摘要')}`);
    const visitReports = reportsForVisit(visit);
    const reports = visitReports.map(item => taskRow(escapeHtml(item.title),
      escapeHtml(reportStatusText(item)),
      cancelled || item.publishedAt ? '' : button(item.returned ? '发布报告样例' : '模拟报告回传', 'clinic-report', { id: item.id })));
    return `<div class="page-head"><h1 tabindex="-1">本次接诊</h1></div>
      <header class="doctor-context"><div class="row doctor-visit-identity"><strong>${patientName(visit.patientId)}</strong>
        <span class="hint">${visit.patientId} · ${escapeHtml(visit.date)} ${escapeHtml(visit.time)}</span>${visitBadge(visit)}</div>
        <nav class="doctor-jumps" aria-label="本次接诊章节"><a href="#doctor-record">本次记录</a><a href="#doctor-scales">量表</a>
          <a href="#doctor-report-focus">报告</a><a href="#doctor-summary-focus">摘要与复诊</a></nav>
        ${cancelled ? '' : `<div class="row doctor-visit-actions">
        <button class="button" type="submit" form="encounter-form" value="save">保存草稿</button>
        ${next ? `<button class="button primary" type="submit" form="encounter-form" value="advance">${next[1]}</button>` : ''}</div>`}</header>
      ${doctorFeedback()}${encounterCompletion(visit, visitReports)}
      <div class="doctor-columns">${cancelled ? cancelledEncounter(visit) : `<form id="encounter-form" class="stack">
        ${doctorPanel('诊疗记录', `<div class="filters">${doctorText('主诉', 'complaint', draft.complaint)}${doctorText('病史', 'history', draft.history)}</div>`, 'doctor-record')}
        ${doctorPanel('本次评估与量表', encounterScales(visit), 'doctor-scales')}
        ${doctorPanel('就诊摘要与复诊', `<p class="hint">${visit.published ? `${draftDiffers(visit) ? '更正待发布 · ' : '已发布 · '}${escapeHtml(visit.published.publishedAt)}` : '待发布'}</p>
          <div class="filters">${doctorText('诊断或初步判断', 'conclusion', draft.conclusion)}${doctorText('诊疗建议', 'advice', draft.advice)}</div>
          <div class="filters">${field('建议复诊日期', 'followUp', { type: 'date', value: draft.followUp })}${field('复诊说明', 'note', { value: draft.note })}</div>
          <p id="summary-error" class="field-error" role="alert" hidden></p><div class="row">
          <button class="button primary" type="submit" value="preview">预览就诊摘要</button>
          ${visit.published?.followUp || visit.followUps?.length ? button('记录随访', 'open-follow-up', { id: visit.id }) : ''}</div>`, 'doctor-summary-focus')}</form>`}
        <aside class="doctor-rail doctor-reference stack" aria-label="接诊参考">
          ${doctorPanel('既往就诊', `${doctorList(history, '暂无已发布的既往就诊摘要。')}${button('打开患者档案', 'patient', { id: visit.patientId, link: true })}`)}
          ${doctorPanel('检查与报告', doctorList(reports, '本次暂无关联检查报告。'), 'doctor-report-focus')}</aside></div>`;
  }

  function cancelledEncounter(visit) {
    const draft = visit.draft ?? {};
    const summaries = [];
    if (visit.published) summaries.push(['已发布摘要', visit.published]);
    if (draftDiffers(visit)) summaries.push(['已保存的摘要草稿', draft]);
    const summary = summaries.map(([label, values]) => `<div><h3>${label}</h3>${meta(
      summaryFields.filter(key => values[key]).map(key => [summaryLabels[key], values[key]])
    )}</div>`).join('');
    return `<div class="stack">
      <p class="notice">接诊已取消，现有记录可供查看。</p>
      ${doctorPanel('诊疗记录', meta([['主诉', draft.complaint || '暂无记录'], ['病史', draft.history || '暂无记录']]), 'doctor-record')}
      ${doctorPanel('本次评估与量表', encounterScales(visit), 'doctor-scales')}
      ${doctorPanel('就诊摘要与复诊', summary || '<p class="hint">暂无就诊摘要。</p>', 'doctor-summary-focus')}
    </div>`;
  }

  function encounterScales(visit) {
    const readOnly = visit.state === 'cancelled';
    const records = visitRecords(visit);
    const rows = records.map(record => {
      const [label, action] = readOnly ? ['查看记录', 'record'] : assessmentEntry(record, '');
      const assignment = !readOnly && canAssignRecord(record) ? `<details class="doctor-assignment"><summary>改派</summary><div class="row">
        ${Object.entries(respondents).filter(([key]) => key !== record.respondent).map(([key, label]) =>
          button(label, 'assign-task', { id: `${record.id}:${key}`, link: true })).join('')}</div></details>` : '';
      return `<tr><td>${scaleFor(record).name}<p class="hint">${record.id}</p></td><td>${respondents[record.respondent] ?? '待分配'}</td>
        <td>${status(record.state)}</td><td>${button(label, action, { id: record.id, link: true })}${assignment}</td></tr>`;
    });
    const missing = scales.filter(item => !records.some(record => record.scaleId === item.id));
    return `${renderTable(['量表', '填写人', '状态', '操作'], rows, '本次尚未关联量表。')}
      ${!readOnly && missing.length ? `<div class="row">${missing.map(item => button(`添加 ${item.name}`, 'add-visit-scale', { id: item.id })).join('')}</div>` : ''}`;
  }

  function overviewPage() {
    const visit = visitForRecord(activeRecord);
    const rows = (visit ? visitRecords(visit) : [activeRecord]).map(record => {
      const [label, action] = assessmentEntry(record, '打开记录');
      return `<tr><td>${scaleFor(record).name}</td><td>${scaleFor(record).version}</td>
      <td>${status(record.state)}</td><td>${button(label, action, { id: record.id, link: true })}</td></tr>`;
    });
    return `${heading('评估概览', `${patientName(activePatient.id)} · ${visit?.id ?? activeRecord.id}`)}
      ${doctorPanel('量表记录', renderTable(['量表', '版本', '状态', '操作'], rows, '暂无量表。'))}`;
  }

  function carePlanPage() {
    const selected = clinic.visits.find(visit => visit.id === followUpVisitId);
    if (selected) return followUpDetails(selected);
    const visits = clinic.visits.filter(visit => visit.state === 'finished' || visit.published || visit.draft || visit.followUps?.length);
    const rows = visits.filter(visit => !followUpFilter || followUpStatus(visit) === followUpFilter).map(visit => {
      const latest = followUpHistory(visit)[0];
      return `<tr><td>${patientName(visit.patientId)}</td><td>${escapeHtml(visit.date)}</td><td>${visit.published ? draftDiffers(visit) ? '更正待发布' : '已发布' : '待发布'}</td>
        <td>${escapeHtml(visit.published?.followUp || '—')}</td><td>${followUpBadge(visit)}${latest?.nextDate ? `<p class="hint">下次 ${escapeHtml(latest.nextDate)}</p>` : ''}</td>
        <td><div class="row">${button('查看接诊', 'todo-summary', { id: visit.id, link: true })}
        ${button(latest ? '随访详情' : '记录随访', 'open-follow-up', { id: visit.id, link: true })}</div></td></tr>`;
    });
    const filter = selectField('随访状态', 'follow-up-filter', [['', '全部状态'], ['waiting', '待随访'], ['pending', '待跟进'], ['done', '已记录']], followUpFilter);
    return heading('就诊摘要与随访', `${hospital} · 检查摘要状态及复诊安排`) +
      doctorPanel('摘要与随访记录', `<div class="row doctor-followup-filter">${filter}</div>${renderTable(['患者', '就诊日期', '摘要状态', '建议复诊', '随访状态', '操作'], rows,
        followUpFilter ? '当前筛选条件下没有记录。' : '暂无摘要或随访记录。')}`);
  }

  function followUpHistory(visit) {
    return [...(visit.followUps ?? [])].reverse().sort((a, b) => b.date.localeCompare(a.date));
  }

  function followUpStatus(visit) {
    const latest = followUpHistory(visit)[0];
    if (latest?.outcome === 'unreached') return 'pending';
    if (latest?.nextDate) return 'waiting';
    if (visit.followedUp || (latest && !visit.published?.followUp)) return 'done';
    return visit.published?.followUp ? 'waiting' : '';
  }

  function followUpBadge(visit) {
    const state = followUpStatus(visit);
    const labels = { pending: '待跟进', waiting: '待随访', done: '已记录' };
    return state ? `<span class="status ${state === 'waiting' ? 'draft' : state}">${labels[state]}</span>` : '—';
  }

  function followUpDetails(visit) {
    const history = followUpHistory(visit).map(item => `<div class="stack">
      <div class="row between"><strong>${escapeHtml(item.date)} · ${escapeHtml(item.method)}</strong>
      <span class="status ${item.outcome === 'unreached' ? 'pending' : 'done'}">${item.outcome === 'unreached' ? '未联系上' : '已联系'}</span></div>
      <div><h3>随访结果</h3><p class="doctor-copy">${escapeHtml(item.result || '未填写详细结果。')}</p></div>
      <div><h3>下次计划${item.nextDate ? ` · ${escapeHtml(item.nextDate)}` : ''}</h3><p class="doctor-copy">${escapeHtml(item.plan || '未记录计划说明。')}</p></div></div>`);
    const oldRecord = visit.followedUp && !history.length ? `<p class="hint">既有记录已标记为随访完成 · ${escapeHtml(visit.followedUp)}</p>` : '';
    return `${heading('随访详情', `${patientName(visit.patientId)} · ${visit.patientId} · 就诊日期 ${escapeHtml(visit.date)}`, followUpBadge(visit))}
      ${doctorFeedback()}<div class="doctor-columns">
      ${doctorPanel('记录本次随访', `<form id="follow-up-form" class="stack" data-id="${visit.id}">
        <div class="filters">${field('随访日期', 'follow-date', { type: 'date', value: today(), required: true })}
        ${selectField('随访方式', 'method', followUpMethods.map(method => [method, method]))}
        ${selectField('联系状态', 'outcome', [['reached', '已联系'], ['unreached', '未联系上，待跟进']])}</div>
        ${doctorText('随访结果', 'result')}${field('下次随访日期（可选）', 'next-date', { type: 'date' })}
        ${doctorText('下次计划', 'plan')}<p class="field-error" role="alert" hidden></p>
        <div><button class="button primary" type="submit">保存随访记录</button></div></form>`)}
      ${doctorPanel('随访历史', `${oldRecord}${doctorList(history, oldRecord ? '暂无补充的随访详情。' : '暂无随访记录。')}`)}</div>`;
  }

  function saveFollowUp(form, values) {
    const visit = clinic.visits.find(item => item.id === followUpVisitId);
    if (!visit || form.dataset.id !== visit.id || screen !== 'care-plan') return;
    const date = values['follow-date'];
    const nextDate = values['next-date'];
    const error = form.querySelector('.field-error');
    if (!date || date > today() || (nextDate && nextDate < date)) {
      error.hidden = false;
      error.textContent = !date || date > today() ? '请输入今天或之前的随访日期。' : '下次随访日期不能早于本次随访。';
      form.elements[!date || date > today() ? 'follow-date' : 'next-date'].focus();
      return;
    }
    const record = { date, method: values.method, outcome: values.outcome, result: values.result.trim(), nextDate, plan: values.plan.trim() };
    (visit.followUps ??= []).push(record);
    const latest = followUpHistory(visit)[0];
    if (latest.outcome === 'unreached') delete visit.followedUp;
    else visit.followedUp = latest.date;
    updateDoctor(latest.outcome === 'unreached' ? '随访记录已保存，当前状态为待跟进。' : '随访记录已保存。');
  }

  function doctorFeedback() {
    return doctorMessage ? `<p class="notice ok doctor-feedback" role="status">${escapeHtml(doctorMessage)}</p>` : '';
  }

  function doctorHelpPage() {
    const guides = [
      ['开始接诊', '在今日接诊打开患者，核对就诊信息后更新接诊状态。填写主诉和病史时，可随时保存草稿。', '医生工作台', 'doctor-home'],
      ['添加或分配量表', '在本次接诊的「本次评估与量表」添加量表。草稿或已退回的 SCD-Q9 可在详情页点击「填写人」旁的「设置」，也可在接诊页展开「改派」。', '量表记录', 'evaluations'],
      ['通过或退回量表', '打开待复核记录查看本次作答。退回时填写原因。重新提交后，可在复核详情点击已修改的题目。', '待复核列表', 'review-queue'],
      ['发布摘要与记录随访', '在接诊页填写医生结论、诊疗建议和复诊安排，预览后确认发布。需要修正时，可发布更正版本。', '就诊摘要与随访', 'care-plan']
    ];
    const questions = [
      ['保存失败后，刚才的作答还在吗？', '当前页面会保留本次输入。确认内容后点「重试暂存」。如果离开页面再打开，会显示上一次成功保存的内容。'],
      ['接诊已经完成，报告后来回传怎么办？', '从工作台的「待办事项」点击「处理报告」，回到这次接诊的报告区。演示记录可以从这里发布。'],
      ['如何筛选和导出量表记录？', '在「量表记录」切换到「全部记录」后应用筛选，导出范围与筛选结果一致。']
    ];
    const guideItems = guides.map(([title, description, label, target]) => taskRow(title, description, button(label, target, { link: true })));
    const answers = questions.map(([question, answer]) => `<details><summary>${question}</summary><p class="hint">${answer}</p></details>`).join('');
    return heading('帮助', '查看医生端常用操作和处理方式。') + `<div class="doctor-columns">
      ${doctorPanel('常用操作', doctorList(guideItems, ''))}
      <aside class="doctor-help-faq" aria-label="常见问题">${doctorPanel('常见问题', answers)}</aside></div>`;
  }

  function threadName(thread) {
    return thread.sender ? escapeHtml(thread.sender) : patientName(thread.patientId);
  }

  function doctorInboxPage() {
    const threads = database.doctorInbox.filter(thread => inboxFilter === 'all' || thread.unread);
    const selected = database.doctorInbox.find(thread => thread.id === selectedThread);
    const rows = threads.map(thread => {
      const latest = thread.messages.at(-1);
      return `<li><button type="button" class="doctor-thread" data-action="open-thread" data-id="${thread.id}"
        aria-pressed="${thread.id === selectedThread}"><span class="row between"><strong>${threadName(thread)}</strong>
        <span class="hint">${thread.role}${thread.unread ? ' · 未读' : ''}</span></span>
        <span class="doctor-thread-preview">${latest.from === 'doctor' ? '我：' : ''}${escapeHtml(latest.text)}</span>
        <time class="hint">${escapeHtml(latest.time)}</time></button></li>`;
    });
    const filters = [['all', '全部'], ['unread', '未读']].map(([id, label]) => `<button type="button" class="button${inboxFilter === id ? ' primary' : ''}"
      data-action="filter-inbox" data-id="${id}" aria-pressed="${inboxFilter === id}">${label}</button>`).join('');
    return heading('消息', '查看患者和家属的留言，并从会话打开关联记录。') + `<div class="doctor-inbox-grid">
      <section class="panel doctor-thread-panel" aria-labelledby="doctor-thread-list-title">
        <h2 id="doctor-thread-list-title">会话列表</h2>
        <div class="row" aria-label="筛选会话">${filters}</div>
        ${rows.length ? `<ul class="doctor-thread-list">${rows.join('')}</ul>` : '<p class="hint">当前没有未读会话。</p>'}
      </section>
      ${selected ? doctorThreadPage(selected) : doctorPanel('留言详情', '<p class="hint">选择左侧会话查看和回复留言。</p>')}</div>`;
  }

  function doctorThreadPage(thread) {
    const patient = database.patients.find(item => item.id === thread.patientId);
    const record = database.records.find(item => item.id === thread.recordId && item.patientId === thread.patientId);
    const evaluationLink = record ? linkedAssessment(record) : '';
    const draft = loadReplyDraft(thread.id);
    const messages = thread.messages.map(item => `<li class="doctor-chat-item${item.from === 'doctor' ? ' outgoing' : ''}">
      <div class="doctor-chat-bubble"><p class="hint">${item.from === 'doctor' ? '我' : threadName(thread)} · <time>${escapeHtml(item.time)}</time></p>
      <p class="doctor-copy">${escapeHtml(item.text)}</p></div></li>`).join('');
    return `<section class="panel doctor-chat-panel" aria-labelledby="doctor-thread-title">
      <div class="row between"><div><h2 id="doctor-thread-title" tabindex="-1">${threadName(thread)}</h2>
      <p class="hint">${thread.role}留言 · ${patientName(thread.patientId)}</p></div>
      <button type="button" class="button" data-action="toggle-thread-unread" data-id="${thread.id}">${thread.unread ? '标为已读' : '标为未读'}</button></div>
      <div class="row doctor-thread-links" aria-label="关联记录">
      ${patient ? button(`查看患者档案 · ${patient.id}`, 'patient', { id: patient.id, link: true }) : ''}
      ${evaluationLink}</div>
      <ol class="doctor-chat-log" aria-label="会话记录" tabindex="0">${messages}</ol>
      <form id="doctor-reply" data-id="${thread.id}" class="stack" novalidate>
      <label class="field" for="doctor-reply-text">回复</label><textarea id="doctor-reply-text" name="reply" maxlength="500" required>${escapeHtml(draft)}</textarea>
      <p class="field-error" role="alert" hidden></p>
      <div class="row between"><p class="hint" role="status">${escapeHtml(doctorMessage)}</p><button class="button primary" type="submit"${draft.trim() ? '' : ' disabled'}>发送回复</button></div></form></section>`;
  }

  function linkedAssessment(record) {
    const [label, action] = assessmentEntry(record, '查看评估');
    return `<div class="row">${button(`${label} · ${scaleFor(record).name} · ${record.id}`, action, { id: record.id, link: true })}
      ${status(record.state)}</div>`;
  }

  function assessmentEntry(record, label = '查看记录') {
    if (awaitingRespondent(record)) return ['查看进度', 'record-progress'];
    if (record.state === 'pending') return assessmentActions.pending;
    return label ? [label, 'record'] : assessmentActions[record.state] ?? ['查看记录', 'record'];
  }

  function loadReplyDraft(id) {
    if (replyDrafts.has(id)) return replyDrafts.get(id);
    try {
      return localStorage.getItem(`${storageKey}:reply-draft:${id}`) ?? '';
    } catch {
      return '';
    }
  }

  function saveReplyDraft(id, text) {
    replyDrafts.set(id, text);
    try {
      const key = `${storageKey}:reply-draft:${id}`;
      if (text) localStorage.setItem(key, text);
      else localStorage.removeItem(key);
    } catch {
      // Browser storage can be disabled while the current session remains usable.
    }
  }

  function handleInboxAction(action, id) {
    if (screen !== 'doctor-inbox') return;
    doctorMessage = '';
    if (action === 'filter-inbox') {
      inboxFilter = id;
      draw();
      app.querySelector(`[data-action="filter-inbox"][data-id="${id}"]`)?.focus();
      return;
    }
    const thread = database.doctorInbox.find(item => item.id === id);
    if (!thread) return;
    selectedThread = id;
    thread.unread = action === 'toggle-thread-unread' && !thread.unread;
    persist();
    draw();
    app.querySelector(action === 'open-thread' ? '#doctor-thread-title' : '[data-action="toggle-thread-unread"]')?.focus({ preventScroll: true });
  }

  function sendDoctorReply(form, text) {
    if (screen !== 'doctor-inbox' || form.dataset.id !== selectedThread) return;
    const thread = database.doctorInbox.find(item => item.id === selectedThread);
    if (!thread) return;
    const body = text.trim();
    if (!body) {
      const error = form.querySelector('.field-error');
      error.hidden = false;
      error.textContent = '请输入回复内容。';
      form.elements.reply.focus();
      return;
    }
    thread.messages.push({ from: 'doctor', time: new Date().toLocaleString('zh-CN', { hour12: false }), text: body });
    thread.unread = false;
    persist();
    if (storageAvailable) {
      replyDrafts.delete(thread.id);
      try {
        const key = `${storageKey}:reply-draft:${thread.id}`;
        if (localStorage.getItem(key)?.trim() === body) localStorage.removeItem(key);
      } catch {
        // A separate draft may still be available in this session.
      }
    }
    doctorMessage = storageAvailable ? '回复已保存到演示会话。' : '回复已添加，刷新后可能丢失。';
    draw();
    app.querySelector('#doctor-reply-text').focus({ preventScroll: true });
  }

  function updateDoctor(message) {
    persist();
    dirty = false;
    doctorMessage = message;
    draw();
    app.querySelector('h1').focus({ preventScroll: true });
  }

  function captureVisitDraft() {
    const form = app.querySelector('#encounter-form');
    activeVisit.draft = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  }

  function previewSummary() {
    exportDialog.innerHTML = `<div class="panel stack"><h2 id="export-title">预览患者可见摘要</h2>
      ${summaryFields.map(key => `<div><h3>${summaryLabels[key]}</h3><p class="doctor-copy">${escapeHtml(activeVisit.draft[key] || '暂无记录')}</p></div>`).join('')}
      <div class="row"><form method="dialog"><button class="button">返回编辑</button></form>
      ${button(activeVisit.published ? '发布更正版本' : '确认发布', 'publish-summary', { primary: true })}</div></div>`;
    exportDialog.showModal();
  }

  function createRecord(patientId, scaleId, date) {
    const record = { id: newId('E', database.records), patientId, scaleId, date, state: 'draft', respondent: 'staff',
      data: scaleId === mmse.id ? { observation: '' } : { age: '', assisted: '', relation: '', answers: {} } };
    database.records.push(record);
    return record;
  }

  function recordHasDraft(record) {
    const { age, assisted, relation, answers } = record.data;
    return Boolean(age || assisted || relation || Object.values(answers).some(Boolean));
  }

  function assignRecord(record, respondent) {
    if (!canAssignRecord(record) || !Object.hasOwn(respondents, respondent) || record.respondent === respondent) return '';
    record.respondent = respondent;
    return `已将填写人更新为「${respondents[respondent]}」。`;
  }

  function assignEncounterRecord(id, respondent) {
    const record = visitRecords(activeVisit).find(item => item.id === id);
    if (!canAssignRecord(record)) return;
    if (recordHasDraft(record) && !window.confirm('改派后，新的填写人会继续使用已保存的草稿。确定改派？')) return;
    const message = assignRecord(record, respondent);
    if (!message) return;
    if (dirty) captureVisitDraft();
    updateDoctor(message);
  }

  function toggleRespondentSettings(open) {
    const form = app.querySelector('#respondent-settings');
    const trigger = app.querySelector('[data-action="set-respondent"]');
    form.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      form.elements.respondent.value = Object.hasOwn(respondents, activeRecord.respondent) ? activeRecord.respondent : '';
      form.querySelector('#respondent-saved-draft').hidden = !recordHasDraft(activeRecord);
      form.querySelector('#respondent-unsaved').hidden = !dirty;
      form.elements.respondent.focus();
    } else {
      trigger.focus({ preventScroll: true });
    }
  }

  function pendingReviews() {
    return database.records.filter(record => record.state === 'pending').sort(comparePendingReviews);
  }

  function comparePendingReviews(first, second) {
    const submittedTime = record => record.submittedAtMs ||
      Date.parse(record.submittedAt) || Date.parse(record.date) || 0;
    return submittedTime(second) - submittedTime(first) || second.id.localeCompare(first.id);
  }

  function fromPendingReviewQueue() {
    const source = navigationHistory.at(-1);
    return source?.screen === 'review-queue' && source.reviewListTab === 'pending';
  }

  function reviewQueuePage() {
    const pending = pendingReviews();
    const processed = database.records.filter(record => ['done', 'returned'].includes(record.state));
    const showProcessed = reviewListTab === 'processed';
    const records = showProcessed ? processed.filter(record => !reviewStateFilter || record.state === reviewStateFilter) : pending;
    const tabs = [['pending', '待复核', pending.length], ['processed', '已处理', processed.length]].map(([key, label, count]) =>
      `<button type="button" class="button${reviewListTab === key ? ' primary' : ''}" data-action="select-review-tab"
        data-id="${key}" aria-pressed="${reviewListTab === key}">${label} · ${count}</button>`).join('');
    const rows = records.map(record => {
      const recentReview = record.reviewLog?.findLast(entry => ['通过', '退回'].includes(entry.action));
      return `<tr><td>${patientName(record.patientId)}</td><td>${record.id}</td><td>${scaleFor(record).name}</td>
        <td>${showProcessed ? status(record.state) : escapeHtml(record.submittedBy ?? '演示录入员')}</td>
        <td>${escapeHtml((showProcessed ? recentReview?.time : record.submittedAt) ?? '样例未记录')}</td>
        <td>${button(showProcessed ? '查看详情' : '查看并复核', 'review', { id: record.id, link: true })}</td></tr>`;
    });
    const headers = ['患者', '评估编号', '量表', showProcessed ? '复核结果' : '提交人', showProcessed ? '处理时间' : '提交时间', '操作'];
    const filter = showProcessed ? selectField('复核结果', 'review-state', [['', '全部结果'], ['done', '已通过'], ['returned', '已退回']], reviewStateFilter) : '';
    const empty = showProcessed ? (reviewStateFilter ? '当前筛选条件下没有记录。' : '暂无已处理的复核记录。') : '当前没有待复核记录。';
    return `${heading('量表复核', `${hospital} · 查看待复核记录和处理结果`)}
      <section class="panel stack"><div class="row between"><div class="row" role="group" aria-label="复核记录类别">${tabs}</div>${filter}</div>
      <h2>${showProcessed ? '已处理记录' : '待复核记录'} · ${rows.length} 项</h2>${renderTable(headers, rows, empty)}</section>`;
  }

  function reviewQueueProgress() {
    if (!doctorMessage || !fromPendingReviewQueue()) {
      return doctorFeedback();
    }
    const pending = pendingReviews();
    return `<div id="doctor-review-progress" class="notice ok doctor-feedback row between" tabindex="-1">
      <p role="status">${escapeHtml(doctorMessage)}${pending.length ? `队列还有 ${pending.length} 条待复核。` : '待复核队列已清空。'}</p>
      ${pending.length ? button('查看下一条待复核', 'next-review', { primary: true }) : button('返回复核队列', 'go-back')}
    </div>`;
  }

  function reviewPage() {
    const record = activeRecord;
    const visit = visitForRecord(record);
    const previous = navigationHistory.at(-1);
    const encounterLink = visit && !(previous?.screen === 'encounter' && previous.id === visit.id)
      ? button('查看本次接诊', 'encounter', { id: visit.id, link: true }) : '';
    const log = (record.reviewLog ?? []).map(entry => `<li>${escapeHtml(entry.time)} · ${escapeHtml(entry.actor)} · ${escapeHtml(entry.action)}
      ${entry.reason ? `<p class="hint">退回原因：${escapeHtml(entry.reason)}</p>` : ''}</li>`);
    return `${heading('复核详情', `${recordTitle(record)} · ${record.id}`, `<div class="row">${encounterLink}${status(record.state)}</div>`)}
      ${reviewQueueProgress()}
      <div class="doctor-columns"><div class="stack doctor-readonly">
        ${doctorPanel('本次提交', meta([['提交人', record.submittedBy ?? '演示录入员'], ['提交时间', record.submittedAt ?? '样例未记录'], ['量表版本', scaleFor(record).version]]))}
        ${submissionChanges()}${readOnlyRecord(true)}${doctorPanel('作答附件', '<p class="hint">附件预览占位。</p>')}</div>
        <aside class="doctor-rail stack" aria-label="复核处理">${doctorPanel('复核结论', record.state === 'pending' ? `<div class="row">
          ${button('通过复核', 'approve-review', { primary: true })}${button('填写退回原因', 'show-return')}</div>
          <form id="return-review" class="stack" hidden>${doctorText('退回原因', 'reason')}
          <p class="field-error" role="alert" hidden></p><div><button class="button" type="submit">确认退回</button></div></form>` :
          `<p class="notice">${states[record.state]}</p>${record.state === 'returned' ? `<div><h3>退回原因</h3><p class="doctor-copy">${escapeHtml(record.returnReason || '样例未记录原因。')}</p></div>` : ''}`,
          record.state === 'pending' ? 'doctor-pending-decision' : undefined)}
        ${doctorPanel('操作记录', log.length ? `<ol class="stack doctor-log">${log.join('')}</ol>` : '<p class="hint">样例暂无操作记录。</p>')}</aside></div>`;
  }

  function submissionChanges() {
    const { previousSubmission: before, lastSubmission: after, scaleId } = activeRecord;
    if (!before || !after) return '';
    const changes = scaleId === mmse.id ? (before.observation !== after.observation ? [['review-observation', '施测备注']] : []) : [
      ...[['age', '年龄'], ['assisted', '陪同者协助'], ['relation', '陪同者关系']].filter(([key]) => before[key] !== after[key])
        .map(([, label]) => ['review-context', label]),
      ...questions.filter(({ key }) => before.answers?.[key] !== after.answers?.[key]).map(({ number }) => [`review-answer-${number}`, `第 ${number} 题`])
    ];
    return doctorPanel('与上一次提交对比', changes.length ? `<div class="row"><span class="hint">已修改</span>${changes.map(([target, label]) =>
      `<a class="review-change" href="#${target}">${label}</a>`).join('')}</div>` : '<p>作答和填写资料与上一次提交一致。</p>');
  }

  function reviewEvent(action, reason = '') {
    const time = new Date().toLocaleString('zh-CN');
    (activeRecord.reviewLog ??= []).push({ time, actor: '医务人员', action, reason });
    return time;
  }

  function submitActiveRecord() {
    activeRecord.submittedAt = reviewEvent(activeRecord.state === 'returned' ? '重新提交' : '提交');
    activeRecord.submittedAtMs = Date.now();
    activeRecord.submittedBy = '医务人员';
    activeRecord.previousSubmission = activeRecord.lastSubmission;
    activeRecord.lastSubmission = structuredClone(activeRecord.data);
    activeRecord.state = 'pending';
  }

  function finishReview(result, reason = '') {
    if (screen !== 'review' || activeRecord.state !== 'pending') return;
    activeRecord.lastSubmission ??= structuredClone(activeRecord.data);
    activeRecord.state = result;
    if (result === 'returned') activeRecord.returnReason = reason;
    reviewEvent(result === 'returned' ? '退回' : '通过', reason);
    updateDoctor(result === 'returned' ? '已退回记录。' : '已通过复核。');
    app.querySelector('#doctor-review-progress')?.focus();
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
    const definition = scaleFor(activeRecord);
    const source = navigationHistory.at(-1);
    const fromCancelledVisit = source?.screen === 'encounter' &&
      clinic.visits.some(visit => visit.id === source.id && visit.state === 'cancelled');
    const progress = awaitingRespondent(activeRecord);
    const canAssign = !fromCancelledVisit && canAssignRecord(activeRecord);
    const settings = canAssign ? {
      valueId: 'record-respondent',
      button: `<button type="button" class="link" data-action="set-respondent"
        aria-label="设置填写人" aria-expanded="false" aria-controls="respondent-settings">设置</button>`
    } : undefined;
    const head = `${heading(definition.name, `${escapeHtml(activePatient.name)} · ${activePatient.id} · ${hospital}`, status(state))}
      <section class="panel profile-banner" aria-label="评估信息" style="margin-bottom:18px">
        ${meta([['评估编号', id], ['评估日期', date], ['量表版本', definition.version], ['填写人', respondents[activeRecord.respondent] ?? '待分配', settings]])}
        ${canAssign ? `<form id="respondent-settings" class="stack doctor-respondent-settings" hidden>
          <div class="row doctor-respondent-controls">
            <label class="field">填写角色<select name="respondent" required>
              <option value="" disabled>请选择填写角色</option>
              ${Object.entries(respondents).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}
            </select></label>
            <div class="row">
              <button type="submit" class="button primary">保存分配</button>
              ${button('取消', 'cancel-respondent')}
            </div>
          </div>
          <p id="respondent-saved-draft" class="hint" hidden>改派后会沿用已保存的草稿。</p>
          <p id="respondent-unsaved" class="hint" hidden>请先暂存当前作答，再更换填写人。</p>
        </form><p id="respondent-feedback" class="hint doctor-respondent-feedback" role="status"></p>` : ''}
      </section>${doctorFeedback()}`;
    if (fromCancelledVisit) return head + readOnlyRecord(false, '接诊已取消，可查看已保存的量表内容。');
    if (progress) {
      const message = state === 'returned' ? '量表已退回，等待填写人修订并重新提交。' : '等待填写人完成并提交量表。';
      const reason = state === 'returned' && activeRecord.returnReason
        ? doctorPanel('退回原因', `<p class="doctor-copy">${escapeHtml(activeRecord.returnReason)}</p>`) : '';
      return head + (reason ? `<div class="stack">${reason}${readOnlyRecord(false, message)}</div>` : readOnlyRecord(false, message));
    }
    return head + (editable(activeRecord) ? definition.id === mmse.id ? observationPage() : editableRecord() : readOnlyRecord());
  }

  function observationPage() {
    return `<form id="observation-form" class="stack">
      ${activeRecord.state === 'returned' ? `<p class="notice error">退回原因：${escapeHtml(activeRecord.returnReason)}</p>` : ''}
      ${doctorPanel('专业施测记录', `<p class="hint">MMSE 题目、题图和评分区域为占位。施测备注用于演示保存及复核。</p>
        ${doctorText('施测备注', 'observation', activeRecord.data.observation)}<p class="field-error" role="alert" hidden></p>
        <div class="row"><button class="button" type="submit" value="save">暂存草稿</button>
        <button class="button primary" type="submit" value="submit">${activeRecord.state === 'returned' ? '重新提交' : '提交待复核'}</button></div>`)}</form>`;
  }

  function editableRecord() {
    return `<div class="workspace">
      <form id="questionnaire" class="stack" novalidate>
        ${activeRecord.state === 'returned' ? `<p class="notice error">退回原因：${escapeHtml(activeRecord.returnReason)}</p>` : ''}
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

  function readOnlyRecord(forReview = false, readOnlyMessage = '') {
    const data = (forReview ? activeRecord.lastSubmission : null) ?? activeRecord.data;
    if (activeRecord.scaleId === mmse.id) {
      return `${readOnlyMessage ? `<p class="notice doctor-feedback">${escapeHtml(readOnlyMessage)}</p>` : ''}
        ${doctorPanel('施测备注', `<p class="doctor-copy">${escapeHtml(data.observation || '暂无备注')}</p>`, forReview ? 'review-observation' : undefined)}`;
    }
    const entries = [['年龄（演示资料）', data.age === '' ? '未填' : `${data.age} 岁`],
      ['陪同者协助', { yes: '有', no: '无' }[data.assisted] ?? '未填']];
    if (data.assisted === 'yes') entries.push(['陪同者与患者的关系', data.relation]);
    const rows = questions.map(({ key, label, number, options }) => {
      const answer = options.find(([code]) => code === data.answers[key]);
      return `<tr${forReview ? ` id="review-answer-${number}" tabindex="-1"` : ''}><td style="white-space:normal">${number}. ${label}</td><td>${answer?.[1] ?? '未填'}</td></tr>`;
    });
    return `<div class="stack">
      ${forReview ? '' : `<div class="notice">${escapeHtml(readOnlyMessage || (activeRecord.state === 'pending'
        ? '记录已提交，当前可查看已提交内容。' : '记录已通过复核，可查看当时提交的内容。'))}</div>`}
      <section class="panel"${forReview ? ' id="review-context" tabindex="-1"' : ''}>${meta(entries)}</section>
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
    if (screen !== 'record' || !editable(activeRecord) || awaitingRespondent(activeRecord)) return;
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
    if (!hasLatestDoctorData()) {
      showStorageNotice('其他标签页更新了数据，本次未保存。本页输入仍在。');
      return;
    }
    activeRecord.data = structuredClone(workingCopy);
    activeRecord.data.age = activeRecord.data.age.trim();
    activeRecord.data.relation = workingCopy.assisted === 'yes' ? workingCopy.relation.trim() : '';
    workingCopy = structuredClone(activeRecord.data);
    dirty = false;
    if (mode === 'submit') submitActiveRecord();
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
    const report = assessmentFilters[assessmentTab];
    const search = (report.keyword ?? '').trim().toLowerCase();
    return database.records.filter(record => {
      const patient = database.patients.find(item => item.id === record.patientId);
      return (assessmentTab === 'all' || Object.hasOwn(assessmentActions, record.state))
        && [patient.name, patient.id, record.id].some(value => value.toLowerCase().includes(search))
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
    const report = assessmentFilters[assessmentTab];
    const filters = [
      report.keyword?.trim() && `关键词 ${report.keyword.trim()}`,
      report.start && `开始：${report.start}`,
      report.end && `结束：${report.end}`,
      report.scale && `量表：${scales.find(item => item.id === report.scale)?.name ?? report.scale}`,
      report.state && `状态：${states[report.state]}`
    ].filter(Boolean);
    return filters.length
      ? `<div class="row" aria-label="已应用筛选">
          ${filters.map(value => `<span class="filter-tag">${escapeHtml(value)}</span>`).join('')}
        </div>`
      : '<p class="hint">当前显示本院全部演示记录。</p>';
  }

  function evaluationsPage() {
    const showAll = assessmentTab === 'all';
    const report = assessmentFilters[assessmentTab];
    const records = reportRecords();
    const pending = records.filter(record => record.state === 'pending').length;
    const otherState = showAll ? 'done' : 'returned';
    const otherCount = records.filter(record => record.state === otherState).length;
    const stateOptions = Object.entries(states).filter(([key]) => showAll || Object.hasOwn(assessmentActions, key));
    const tabs = [['work', '待处理'], ['all', '全部记录']].map(([key, label]) =>
      `<button type="button" class="doctor-report-tab" data-action="select-assessment-tab"
        data-id="${key}" aria-pressed="${assessmentTab === key}">${label}</button>`).join('');
    const rows = records.map(record => {
      const [label, action] = assessmentEntry(record, showAll ? '查看记录' : '');
      return `<tr>
        <td>${patientName(record.patientId)}<span class="hint code doctor-report-id">${escapeHtml(record.patientId)}</span></td>
        <td class="code">${escapeHtml(record.date)}<span class="hint doctor-report-id">${escapeHtml(record.id)}</span></td>
        <td>${scaleFor(record).name}</td><td>${respondents[record.respondent] ?? '待分配'}</td><td>${status(record.state)}</td>
        <td>${button(label, action, { id: record.id, link: true })}</td></tr>`;
    });
    const hasFilters = Object.values(report).some(value => value.trim());
    const empty = hasFilters
      ? `没有符合条件的记录。${button('清空筛选', 'clear-report', { link: true })}`
      : (showAll ? '暂无量表记录。' : '暂无待处理记录。');
    return `${heading('量表记录', hospital, button('量表复核', 'review-queue'))}
      <section class="panel doctor-report" aria-labelledby="results-title">
        <div class="row doctor-report-tabs" role="group" aria-label="量表记录范围">${tabs}</div>
        <form id="report-form" class="doctor-report-form" aria-label="筛选评估记录">
          <div class="doctor-report-tools">
            ${field('姓名、患者编号或评估编号', 'keyword', { value: report.keyword, placeholder: '例如 P-001 或 E-003' })}
            ${field('开始日期', 'start', { type: 'date', value: report.start })}
            ${field('结束日期', 'end', { type: 'date', value: report.end })}
            ${selectField('状态', 'state', [['', '全部状态'], ...stateOptions], report.state)}
          </div>
          <p id="report-error" class="field-error" role="alert" hidden></p>
          <div class="row between doctor-report-options">
            <details class="doctor-report-more"${report.scale ? ' open' : ''}><summary>更多筛选</summary>
              ${selectField('量表', 'scale', [['', '全部量表'], ...scales.map(item => [item.id, item.name])], report.scale)}
            </details>
            <div class="row">${button('重置', 'clear-report')}<button class="button primary" type="submit">查询</button></div>
          </div>
        </form>
        <div class="row between doctor-report-results">
          <div class="row doctor-report-summary"><h2 id="results-title">评估记录</h2>
            <p class="hint">共 ${records.length} 条 · 待复核 ${pending} 条 · ${states[otherState]} ${otherCount} 条</p></div>
          ${showAll ? `<button type="button" class="button" data-action="export" data-count="${records.length}"
            ${records.length ? '' : 'disabled'}>预览导出</button>` : ''}
        </div>
        ${showAll ? '<p class="notice" id="doctor-export-unapplied" role="status" hidden>筛选条件有改动，请先点「查询」应用，再预览导出。</p>' : ''}
        ${hasFilters ? appliedFilters() : ''}
        ${renderTable(['患者', '评估日期', '量表', '填写人', '状态', '操作'], rows, empty)}
      </section>`;
  }

  const exportHeaders = ['来源医院', '本院患者编号', '评估编号', '评估日期', '量表', '量表版本', '状态'];

  function exportCells(record) {
    const definition = scaleFor(record);
    return [hospital, record.patientId, record.id, record.date, definition.name, definition.version, states[record.state]];
  }

  function reportFiltersChanged(form) {
    const current = assessmentFilters[assessmentTab];
    return [...new FormData(form)].some(([key, value]) => value.trim() !== (current[key] ?? '').trim());
  }

  function updateReportExport(event) {
    const form = event.target.closest('#report-form');
    if (!form || assessmentTab !== 'all') return;
    const button = app.querySelector('[data-action="export"]');
    const changed = reportFiltersChanged(form);
    button.disabled = changed || button.dataset.count === '0';
    app.querySelector('#doctor-export-unapplied').hidden = !changed;
  }

  function canExportReport() {
    return screen === 'evaluations' && assessmentTab === 'all' && !reportFiltersChanged(app.querySelector('#report-form'));
  }

  function openExport() {
    if (!canExportReport()) return;
    const records = reportRecords();
    if (!records.length) return;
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
    if (!canExportReport() || !exportDialog.open) return;
    const records = reportRecords();
    if (!records.length) return;
    const rows = [exportHeaders, ...records.map(exportCells)];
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
    if (!control || busy || writePending) return;
    if (writeActions.has(control.dataset.action)) void runDoctorWrite(() => handleDoctorAction(control));
    else void handleDoctorAction(control);
  });

  async function handleDoctorAction(control) {
    const { action, id } = control.dataset;
    switch (action) {
      case 'retry-doctor-write':
        if (retryDoctorWrite?.page === app.querySelector('h1')) await runDoctorWrite(retryDoctorWrite.write);
        break;
      case 'inspect-duplicate-patient':
        if (screen === 'register') {
          const registration = Object.fromEntries(new FormData(app.querySelector('#register')));
          navigate('patient', id, { registration });
        }
        break;
      case 'sync-doctor-data':
        syncDoctorData();
        break;
      case 'discard-and-sync':
        if (window.confirm('载入最新记录会清除本页未保存的输入。确定载入？')) syncDoctorData(true);
        break;
      case 'go-back':
        goBack();
        break;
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
      case 'doctor-home':
      case 'doctor-help':
      case 'doctor-inbox':
      case 'encounter':
      case 'care-plan':
      case 'overview':
      case 'review-queue':
      case 'review':
      case 'patient':
      case 'register':
      case 'edit-patient':
      case 'assessment':
      case 'record':
      case 'record-progress':
        navigate(action, id);
        break;
      case 'evaluations':
        navigate(action, id, { defaultAssessmentTab: topbar.contains(control) });
        break;
      case 'find-patient':
        navigate('patients');
        app.querySelector('#patient-search [name="keyword"]')?.focus();
        break;
      case 'open-thread':
      case 'toggle-thread-unread':
      case 'filter-inbox':
        handleInboxAction(action, id);
        break;
      case 'select-review-tab':
        if (screen !== 'review-queue') break;
        reviewListTab = id;
        draw();
        app.querySelector(`[data-action="select-review-tab"][data-id="${id}"]`)?.focus();
        break;
      case 'select-assessment-tab':
        if (screen !== 'evaluations' || !Object.hasOwn(assessmentFilters, id)) break;
        assessmentTab = id;
        draw();
        app.querySelector(`[data-action="select-assessment-tab"][data-id="${id}"]`)?.focus();
        break;
      case 'todo-report':
      case 'todo-summary':
        if (navigate('encounter', id)) {
          app.querySelector(action === 'todo-report' ? '#doctor-report-focus' : '#doctor-summary-focus')?.focus();
        }
        break;
      case 'open-follow-up':
        navigate('care-plan', id);
        break;
      case 'add-visit-scale':
        if (screen !== 'encounter' || activeVisit.state === 'cancelled' ||
          !scales.some(item => item.id === id) || visitRecords(activeVisit).some(record => record.scaleId === id)) break;
        if (dirty) captureVisitDraft();
        activeVisit.assessmentIds.push(createRecord(activeVisit.patientId, id, activeVisit.date).id);
        updateDoctor('已添加量表。');
        break;
      case 'assign-task':
        if (screen === 'encounter' && activeVisit.state !== 'cancelled') assignEncounterRecord(...id.split(':'));
        break;
      case 'set-respondent':
      case 'cancel-respondent':
        if (['record', 'record-progress'].includes(screen) && canAssignRecord(activeRecord)) {
          const form = app.querySelector('#respondent-settings');
          if (form) toggleRespondentSettings(action === 'set-respondent' && form.hidden);
        }
        break;
      case 'publish-summary':
        if (screen !== 'encounter' || activeVisit.state === 'cancelled' || !exportDialog.open || !activeVisit.draft) break;
        if (activeVisit.draft.followUp !== activeVisit.published?.followUp) delete activeVisit.followedUp;
        activeVisit.published = Object.fromEntries(summaryFields.map(key => [key, activeVisit.draft[key]]));
        activeVisit.published.publishedAt = new Date().toLocaleString('zh-CN');
        updateDoctor('就诊摘要已发布。');
        exportDialog.close();
        break;
      case 'clinic-report': {
        if (screen !== 'encounter' || activeVisit.state === 'cancelled') break;
        const item = clinic.reports.find(report => report.id === id && report.visitId === activeVisit.id);
        if (!item || item.publishedAt) break;
        if (dirty) captureVisitDraft();
        if (item.returned) item.publishedAt = new Date().toLocaleString('zh-CN');
        else item.returned = true;
        updateDoctor(item.publishedAt ? '报告样例已发布。' : '报告已回传，待医生发布。');
        break;
      }
      case 'approve-review':
        finishReview('done');
        break;
      case 'next-review': {
        if (screen !== 'review' || activeRecord.state === 'pending' || !fromPendingReviewQueue()) break;
        const pending = pendingReviews();
        const next = pending.find(record => comparePendingReviews(record, activeRecord) > 0) ?? pending[0];
        if (next) navigate('review', next.id, { replace: true });
        break;
      }
      case 'show-return': {
        const form = app.querySelector('#return-review');
        form.hidden = false;
        form.elements.reason.focus();
        break;
      }
      case 'clear-patients':
        patientSearch = '';
        navigate('patients');
        break;
      case 'clear-report':
        assessmentFilters[assessmentTab] = {};
        navigate('evaluations');
        break;
      case 'save':
      case 'fail':
      case 'retry':
      case 'submit':
        await saveRecord(action);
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
  }

  app.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    if (busy || writePending) return;
    const submitter = event.submitter;
    if (writeForms.has(form.id)) void runDoctorWrite(() => handleDoctorSubmit(form, submitter));
    else handleDoctorSubmit(form, submitter);
  });

  function handleDoctorSubmit(form, submitter) {
    const values = Object.fromEntries(new FormData(form));
    if (form.id === 'respondent-settings') {
      if (!['record', 'record-progress'].includes(screen) || form.hidden || !canAssignRecord(activeRecord)) return;
      if (dirty && values.respondent !== activeRecord.respondent) {
        form.querySelector('#respondent-unsaved').hidden = false;
        return;
      }
      const message = assignRecord(activeRecord, values.respondent);
      if (!message) {
        toggleRespondentSettings(false);
        return;
      }
      persist();
      const target = awaitingRespondent(activeRecord) ? 'record-progress' : 'record';
      if (screen !== target) navigate(target, activeRecord.id, { replace: true });
      else {
        toggleRespondentSettings(false);
        app.querySelector('#record-respondent').textContent = respondents[activeRecord.respondent];
      }
      app.querySelector('#respondent-feedback').textContent = message;
      return;
    }
    if (form.id === 'follow-up-form') {
      saveFollowUp(form, values);
      return;
    }
    if (form.id === 'doctor-reply') {
      sendDoctorReply(form, values.reply);
      return;
    }
    if (form.id === 'encounter-form') {
      if (screen !== 'encounter' || activeVisit.state === 'cancelled') return;
      const intent = submitter?.value || 'save';
      if (intent === 'preview' && !values.conclusion.trim() && !values.advice.trim()) {
        const error = form.querySelector('#summary-error');
        error.hidden = false;
        error.textContent = '请先填写医生结论或诊疗建议。';
        form.elements.conclusion.focus();
        return;
      }
      captureVisitDraft();
      const nextState = intent === 'advance' ? nextVisitState[activeVisit.state]?.[0] : undefined;
      if (nextState) activeVisit.state = nextState;
      if (nextState === 'finished') {
        updateDoctor('');
        app.querySelector('#doctor-encounter-completion').focus();
      } else {
        updateDoctor(nextState ? '接诊状态已更新。' : '接诊草稿已保存。');
      }
      if (intent === 'preview') previewSummary();
      return;
    }
    if (form.id === 'observation-form' || form.id === 'return-review') {
      const returning = form.id === 'return-review';
      const submitting = submitter?.value === 'submit';
      const name = returning ? 'reason' : 'observation';
      const value = values[name].trim();
      if (!value && (returning || submitting)) {
        const error = form.querySelector('.field-error');
        error.hidden = false;
        error.textContent = returning ? '请填写退回原因。' : '请填写施测备注后再提交。';
        form.elements[name].focus();
        return;
      }
      if (returning) finishReview('returned', value);
      else {
        activeRecord.data = { observation: value };
        if (submitting) submitActiveRecord();
        updateDoctor(submitting ? '施测备注已提交复核。' : '施测草稿已暂存。');
      }
      return;
    }
    if (form.id === 'patient-search') {
      patientSearch = values.keyword;
      navigate('patients');
    }
    if (form.id === 'register') {
      const name = values.patientName.trim();
      if (!name || values.birthDate > today()) {
        const error = form.querySelector('.field-error');
        error.textContent = name ? '出生日期不能晚于今天。' : '请输入虚构患者姓名。';
        error.hidden = false;
        form.elements[name ? 'birthDate' : 'patientName'].focus();
        return;
      }
      if (screen === 'register' && !confirmDistinctPatient(form, name, values.birthDate, submitter)) return;
      const id = screen === 'edit-patient' ? activePatient.id : newId('P', database.patients);
      const details = {
        name, sex: values.sex, birthDate: values.birthDate, phone: values.phone.trim(),
        contactName: values.contactName.trim(), contactRelation: values.contactRelation.trim(),
        contactPhone: values.contactPhone.trim(), notes: values.notes.trim()
      };
      if (screen === 'edit-patient') Object.assign(activePatient, details);
      else database.patients.push({ id, ...details });
      dirty = false;
      persist();
      navigate('patient', id, { replace: true });
    }
    if (form.id === 'assessment') {
      const record = createRecord(activePatient.id, values.scale, values.date);
      dirty = false;
      persist();
      navigate(submitter?.value === 'overview' ? 'overview' : 'record', record.id, { replace: true });
    }
    if (form.id === 'report-form') {
      const error = form.querySelector('#report-error');
      if (values.start && values.end && values.start > values.end) {
        error.textContent = '结束日期不能早于开始日期。当前结果仍使用上次应用的筛选条件。';
        error.hidden = false;
        form.elements.end.focus();
        return;
      }
      assessmentFilters[assessmentTab] = values;
      navigate('evaluations');
    }
  }

  app.addEventListener('input', updateReportExport);
  app.addEventListener('change', updateReportExport);

  app.addEventListener('input', event => {
    const { name, value } = event.target;
    const replyForm = event.target.closest('#doctor-reply');
    if (replyForm) {
      saveReplyDraft(selectedThread, value);
      replyForm.querySelector('[type="submit"]').disabled = !value.trim();
      replyForm.querySelector('.field-error').hidden = true;
      return;
    }
    if (event.target.closest('#encounter-form, #observation-form, #return-review, #follow-up-form, #register, #assessment')) {
      if (name === 'patientName' || name === 'birthDate') {
        const duplicateNotice = app.querySelector('#duplicate-patients');
        if (duplicateNotice) duplicateNotice.hidden = true;
      }
      dirty = true;
      return;
    }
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

  app.addEventListener('change', event => {
    if (screen === 'care-plan' && event.target.name === 'follow-up-filter') {
      followUpFilter = event.target.value;
      draw();
      app.querySelector('[name="follow-up-filter"]')?.focus();
      return;
    }
    if (screen !== 'review-queue' || event.target.name !== 'review-state') return;
    reviewStateFilter = event.target.value;
    draw();
    app.querySelector('[name="review-state"]')?.focus();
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
