const dataApp = document.querySelector('#data-app');
const dataNav = document.querySelector('#data-navigation');
const dataDialog = document.querySelector('#data-dialog');
const dataKey = 'ad-scale-t004-data-v1';
const hospitals = ['示例一院', '示例二院'];
const statuses = ['草稿', '待复核', '已退回', '已通过'];
const columns = [
  ['hospital', '来源医院'], ['patient', '本院患者编号'], ['id', '评估编号'], ['date', '评估日期'],
  ['scale', '量表'], ['version', '量表版本'], ['status', '状态']
];
const resultLabels = { added: '成功', duplicate: '重复', conflict: '冲突', error: '错误' };
const views = [
  ['query', '查询统计', 'chart'], ['import', '批量导入', 'document'],
  ['export', '数据导出', 'arrow'], ['conflicts', '冲突处理', 'check'], ['help', '帮助', 'help']
];
const firstRecord = { hospital: '示例一院', patient: 'P-001', id: 'E-001', date: '2026-11-15', scale: 'SCD-Q9', version: 'ad-course-scdq9-v1', status: '已通过' };
const sampleRecords = [firstRecord,
  { ...firstRecord, patient: 'P-002', id: 'E-003', date: '2026-12-02', status: '待复核' },
  { ...firstRecord, hospital: '示例二院', patient: 'P-001', id: 'E-001', date: '2026-12-06', status: '已退回' },
  { ...firstRecord, hospital: '示例二院', patient: 'P-008', id: 'E-008', date: '2026-12-07', scale: 'MMSE', version: '演示占位', status: '草稿' }
];
const database = loadData();
let view = viewFromHash() || 'query';
let queryFilters = {};
let exportFilters = {};
let selectedBatch = '';
let resultFilter = '';
let importFormOpen = false;
let importFailure;
let message = '';
let reading = false;

function viewFromHash() {
  const id = location.hash.slice(1);
  if (!id) return 'query';
  if (/^help-(import|export|conflicts)$/.test(id)) return 'help';
  if (id.startsWith('import?')) return 'import';
  return views.some(([key]) => key === id) ? id : '';
}

function focusHelpSection() {
  const section = document.getElementById(location.hash.slice(1));
  section?.focus({ preventScroll: true });
  section?.scrollIntoView();
}

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(dataKey));
    if (saved && Array.isArray(saved.records) && Array.isArray(saved.batches) && Array.isArray(saved.conflicts)) return saved;
  } catch {
    // 会话内仍可使用演示数据。
  }
  return { records: structuredClone(sampleRecords), batches: [], conflicts: [] };
}

function saveData() {
  try {
    localStorage.setItem(dataKey, JSON.stringify(database));
  } catch {
    message += ' 浏览器存储不可用，本次操作只保留在当前页面。';
  }
}

function button(label, action, id = '', style = '') {
  return `<button type="button" class="${style === 'link' ? 'link' : `button ${style}`}" data-action="${action}"${id ? ` data-id="${escapeHtml(id)}"` : ''}>${label}</button>`;
}

function heading(title, subtitle, actions = '') {
  return `<div class="page-head"><div><h1 tabindex="-1">${title}</h1><p class="subtitle">${subtitle}</p></div>${actions}</div>`;
}

function panel(title, body) {
  return `<section class="panel stack"><h2>${title}</h2>${body}</section>`;
}

function table(headers, rows, empty) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.length ? rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('') : `<tr><td class="empty" colspan="${headers.length}">${empty}</td></tr>`}</tbody></table></div>`;
}

function select(label, key, choices, value = '') {
  return `<label class="field">${label}<select name="${key}">${choices.map(([id, text]) => `<option value="${escapeHtml(id)}"${value === id ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('')}</select></label>`;
}

function input(label, key, value = '', type = 'text') {
  return `<label class="field">${label}<input type="${type}" name="${key}" value="${escapeHtml(value)}"></label>`;
}

function filterForm(filters, compact = false) {
  const scaleOptions = [...new Set(database.records.map(item => item.scale))].sort().map(item => [item, item]);
  const hospital = select('来源医院', 'hospital', [['', '全部演示医院'], ...hospitals.map(item => [item, item])], filters.hospital);
  const keyword = input('患者或评估编号', 'keyword', filters.keyword);
  const status = select('状态', 'status', [['', '全部状态'], ...statuses.map(item => [item, item])], filters.status);
  const advanced = input('起始日期', 'start', filters.start, 'date') + input('结束日期', 'end', filters.end, 'date') +
    select('量表', 'scale', [['', '全部量表'], ...scaleOptions], filters.scale);
  const error = '<p class="field-error" role="alert" hidden></p>';
  const actions = `<div class="row"><button class="button primary" type="submit">应用筛选</button>${button('清空筛选', 'clear')}</div>`;
  if (!compact) {
    return `<form id="data-filters" class="stack"><div class="filters data-filters">${hospital}${keyword}${advanced}${status}</div>${error}${actions}</form>`;
  }
  const hasAdvancedFilters = filters.start || filters.end || filters.scale;
  return `<form id="data-filters" class="data-query-filters" aria-label="筛选评估记录">
    <div class="filters data-filters">${hospital}${keyword}${status}</div>
    <div class="data-query-options">
      <details${hasAdvancedFilters ? ' open' : ''}><summary>更多筛选</summary>
        <div class="filters data-filters">${advanced}</div>
      </details>
      ${actions}
    </div>
    ${error}
  </form>`;
}

function filteredRecords(filters) {
  const query = (filters.keyword ?? '').trim().toLowerCase();
  return database.records.filter(item => (!filters.hospital || item.hospital === filters.hospital) &&
    (!filters.scale || item.scale === filters.scale) && (!filters.status || item.status === filters.status) &&
    (!filters.start || item.date >= filters.start) && (!filters.end || item.date <= filters.end) &&
    `${item.patient} ${item.id}`.toLowerCase().includes(query)).sort((a, b) => b.date.localeCompare(a.date));
}

function recordTable(records, empty = '当前筛选范围内没有记录。') {
  return table(columns.map(([, label]) => label), records.map(item => columns.map(([key]) => escapeHtml(item[key]))), empty);
}

function queryPage() {
  const records = filteredRecords(queryFilters);
  const approved = records.filter(item => item.status === '已通过').length;
  const pending = records.filter(item => item.status === '待复核').length;
  const exportAction = `<button type="button" class="button" data-action="export-query"${records.length ? '' : ' disabled'}>前往导出</button>`;
  return heading('查询统计', '查看两个示例医院的评估数据及来源。', exportAction) +
    `<section class="panel stack data-query" aria-labelledby="data-query-title">
      ${filterForm(queryFilters, true)}
      <div class="row data-query-summary"><h2 id="data-query-title">记录明细</h2>
        <p class="hint">共 ${records.length} 条 · 待复核 ${pending} 条 · 已通过 ${approved} 条</p>
      </div>
      ${records.length ? recordTable(records) : queryEmptyState()}
    </section>`;
}

function queryEmptyState() {
  const filters = queryFilters;
  const applied = [
    filters.hospital && `来源医院 ${filters.hospital}`,
    filters.keyword?.trim() && `患者或评估编号 ${filters.keyword.trim()}`,
    filters.status && `状态 ${filters.status}`,
    filters.start && `起始日期 ${filters.start}`,
    filters.end && `结束日期 ${filters.end}`,
    filters.scale && `量表 ${filters.scale}`
  ].filter(Boolean);
  return `<section class="data-empty-state" aria-labelledby="data-query-empty">
    <h3 id="data-query-empty">没有符合筛选条件的记录</h3>
    ${applied.length ? `<p class="hint"><strong>已应用的筛选</strong> ${escapeHtml(applied.join(' · '))}</p>` : ''}
    <div class="row">${button('调整筛选', 'adjust-filters', '', 'primary')}${button('清空筛选', 'clear')}</div>
  </section>`;
}

function importPage() {
  const batch = database.batches.find(item => item.id === selectedBatch) ?? database.batches.at(0);
  const showUpload = !batch || importFormOpen;
  const batchRows = database.batches.map(item => [escapeHtml(item.id), escapeHtml(item.name), escapeHtml(item.time), item.results.length,
    button(batch?.id === item.id ? '当前批次' : '查看结果', 'select-batch', item.id, 'link')]);
  const newImport = batch && !showUpload ? button('新建导入', 'new-import', '', 'primary') : '';
  const failure = importFailure ? `<div class="data-import-error" id="data-import-failure" role="alert" tabindex="-1">
      <p><strong>未导入任何记录</strong> · ${escapeHtml(importFailure.name)}</p>
      <p>${escapeHtml(importFailure.reason)}</p>
      <div class="row">${button('重新选择文件', 'choose-import-file')}${button('下载模板', 'template')}</div>
    </div>` : '';
  const upload = showUpload ? panel('新建导入批次', `<form class="stack" id="data-import-form"><label class="field">CSV 文件<input type="file" name="file" accept=".csv,text/csv" required></label>
      ${failure}
      <p class="hint">可下载模板、使用医生端导出的评估摘要，或载入虚构样例。</p>
      <div class="row"><button type="submit" class="button primary"${reading ? ' disabled' : ''}>${reading ? '正在读取…' : '导入文件'}</button>
      ${importFailure ? '' : button('下载模板', 'template')}${button('载入演示批次', 'sample')}${batch ? button('取消', 'cancel-import') : ''}</div></form>`) : '';
  return heading('批量导入', '导入约定格式的 CSV，按行核对处理结果。', newImport) + `<div class="stack">
    ${upload}
    ${batch ? importResults(batch) : ''}
    ${panel('导入历史', table(['批次', '文件', '时间', '记录数', '操作'], batchRows, '暂无导入批次。'))}
    </div>`;
}

function importResults(batch) {
  const exceptions = new Set(['conflict', 'error']);
  const resolutions = new Map(database.conflicts.map(item => [item.id, item.resolution]));
  const needsAttention = item => exceptions.has(item.state) && !resolutions.get(item.conflictId);
  const errorCount = batch.results.filter(item => item.state === 'error').length;
  const addedCount = batch.results.filter(item => item.state === 'added').length;
  const report = errorCount ? `<div class="data-import-error data-import-batch-notice">
      <div role="status">
        <p><strong>${errorCount === batch.results.length ? '本批次未导入任何记录' : `成功导入 ${addedCount} 条`}</strong> · ${errorCount} 行有错误</p>
        <p>根据下方的文件行号和错误原因修正 CSV，再重新导入。</p>
      </div>
      ${button('重新导入', 'new-import')}
    </div>` : '';
  const options = [['', '全部结果'], ...Object.entries(resultLabels)];
  const controls = options.map(([key, label]) => {
    const count = key ? batch.results.filter(item => item.state === key).length : batch.results.length;
    return `<button type="button" class="data-result-option${exceptions.has(key) && batch.results.some(item => item.state === key && needsAttention(item)) ? ' needs-attention' : ''}"
      data-action="filter-result" data-result="${key}" aria-pressed="${resultFilter === key}">
      <span>${label}</span><strong>${count}</strong></button>`;
  }).join('');
  const ordered = resultFilter ? batch.results.filter(item => item.state === resultFilter) :
    [...batch.results].sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)) || a.line - b.line);
  const rows = ordered.map(item => {
    const resolution = resolutions.get(item.conflictId);
    const resolvedConflict = item.state === 'conflict' && resolution;
    return [
      `<span data-batch-line="${escapeHtml(item.line)}">${escapeHtml(item.line)}</span>`,
      escapeHtml(item.recordId || '—'),
      resolvedConflict ? `<span class="status done">${escapeHtml(resolution.label)}</span>` : resultBadge(item.state),
      escapeHtml(resolvedConflict ? resolution.note || item.reason : item.reason),
      item.conflictId ? button(resolution ? '查看处理结果' : '查看冲突', 'open-conflict', item.conflictId, 'link') : '—'
    ];
  });
  const hint = !resultFilter && ordered.some(needsAttention) ? ' · 待核对的冲突和错误优先显示' : '';
  return `<section class="panel stack data-batch-results" aria-labelledby="data-batch-title">
    <div class="row data-query-summary"><h2 id="data-batch-title">批次结果 · ${escapeHtml(batch.id)}</h2>
      <p class="hint data-batch-file">${escapeHtml(batch.name)}</p></div>
    ${report}
    <div class="data-result-options" role="group" aria-label="按处理结果筛选">${controls}</div>
    <p class="hint" role="status">显示 ${rows.length} 行${hint}</p>
    ${table(['文件行号', '评估编号', '结果', '说明', '操作'], rows, '当前条件下没有逐行结果。')}
  </section>`;
}

function resultBadge(result) {
  const tone = { added: 'done', conflict: 'pending', error: 'data-status-error' };
  return `<span class="status ${tone[result] ?? ''}">${resultLabels[result]}</span>`;
}

function exportPage() {
  const filters = exportFilters;
  const records = filteredRecords(filters);
  const dates = filters.start && filters.end ? `${filters.start} 至 ${filters.end}` :
    filters.start ? `${filters.start} 起` : filters.end ? `截至 ${filters.end}` : '不限日期';
  const scope = [['来源医院', filters.hospital || '全部演示医院'], ['评估日期', dates], ['导出条数', `${records.length} 条`]];
  const extra = [filters.keyword?.trim() && `编号 ${filters.keyword.trim()}`,
    filters.scale && `量表 ${filters.scale}`, filters.status && `状态 ${filters.status}`].filter(Boolean);
  const back = history.state?.fromQuery ? button('返回查询统计', 'return-query') : '';
  return heading('数据导出', '核对范围和字段后下载评估摘要 CSV。', back) +
    `<section class="panel stack data-export" aria-labelledby="data-export-title">
      <div class="row between"><h2 id="data-export-title">导出预览</h2>
        <button type="button" class="button primary" data-action="download" data-count="${records.length}"${records.length ? '' : ' disabled'}>下载 CSV</button>
      </div>
      <div class="data-export-scope"><dl aria-label="已应用的导出范围">${scope.map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
        ${extra.length ? `<p class="hint">${escapeHtml(extra.join(' · '))}</p>` : ''}
      </div>
      <details class="data-export-filters"><summary>调整筛选条件</summary>${filterForm(filters)}</details>
      <p id="data-export-dirty" class="notice" role="status" hidden>筛选条件有改动，请应用筛选后再下载。</p>
      ${records.length > 8 ? '<p class="hint">预览前 8 条，CSV 包含当前范围内的全部记录。</p>' : ''}
      ${records.length ? recordTable(records.slice(0, 8)) : `<section class="data-empty-state" aria-labelledby="data-export-empty">
        <h3 id="data-export-empty">当前范围没有可导出的记录</h3>
        <p class="hint">调整筛选条件并应用后，再下载 CSV。</p>
        <div>${button('调整筛选条件', 'adjust-filters', '', 'primary')}</div>
      </section>`}
    </section>`;
}

function exportFiltersChanged() {
  const form = dataApp.querySelector('#data-filters');
  return [...new FormData(form)].some(([key, value]) => value.trim() !== (exportFilters[key] ?? '').trim());
}

function sourceBatchLink(conflict) {
  const batch = database.batches.find(item => item.id === conflict.batchId);
  const row = batch?.results.find(item => item.conflictId === conflict.id);
  if (!row) return escapeHtml(conflict.batchId);
  const params = new URLSearchParams({ batch: batch.id, line: row.line });
  return `<a class="link" href="#import?${escapeHtml(params.toString())}" aria-label="查看来源批次 ${escapeHtml(batch.id)}">${escapeHtml(batch.id)}</a>`;
}

function conflictsPage() {
  const rows = state => database.conflicts.filter(item => Boolean(item.resolution) === state).map(item => [
    escapeHtml(item.incoming.hospital), escapeHtml(item.incoming.id), escapeHtml(item.incoming.scale), sourceBatchLink(item),
    item.resolution ? escapeHtml(item.resolution.label) : '<span class="status pending">待核对</span>', button('查看详情', 'open-conflict', item.id, 'link')]);
  const headers = ['来源医院', '评估编号', '量表', '来源批次', '状态', '操作'];
  return heading('冲突处理', '对照已有记录和导入内容，记录核对结论。') + `<div class="stack">
    ${panel('待核对', table(headers, rows(false), '当前没有待核对的冲突。'))}
    ${panel('已处理', table(headers, rows(true), '暂无已处理冲突。'))}</div>`;
}

function dataHelpPage() {
  const guides = [
    ['批量导入', 'import', [
      '下载 CSV 模板并填写虚构数据，也可以使用医生端导出的评估摘要 CSV。保留原表头和列顺序，评估日期使用 YYYY-MM-DD。',
      '已有导入批次时，先点右上角的「新建导入」。选择 CSV 后点「导入文件」，也可以点「载入演示批次」。',
      '在「批次结果」点击成功、重复、冲突或错误筛选明细。根据文件行号修正错误后可再次导入。往期批次可在「导入历史」查看。'
    ]],
    ['数据导出', 'export', [
      '展开「调整筛选条件」，设置医院、日期、量表等条件后点「应用筛选」。从「查询统计」点「前往导出」时，会沿用已应用的筛选条件。',
      '在「导出预览」确认记录条数和字段，再点「下载 CSV」。预览最多显示 8 条，下载包含筛选范围内的全部记录。'
    ]],
    ['冲突处理', 'conflicts', [
      '在「待核对」列表点「查看详情」，也可从导入批次的冲突行进入。',
      '先对照有差异的字段，必要时展开「一致字段」。',
      '填写核对说明，选择「保留已有记录」或「采用导入记录」。采用前核对变更并确认。完成后可在「已处理」查看结论和时间。'
    ]]
  ];
  return heading('帮助', '查看数据管理端的操作步骤。') + `<div class="stack data-help">
    <nav class="data-help-index" aria-label="帮助目录">${guides.map(([title, target]) =>
      `<a href="#help-${target}">${title}</a>`).join('')}</nav>
    ${guides.map(([title, target, steps]) => `<section class="panel stack" aria-labelledby="help-${target}">
      <h2 id="help-${target}" tabindex="-1">${title}</h2>
      <ol>${steps.map(step => `<li>${step}</li>`).join('')}</ol>
      <div>${button(`前往${title}`, 'navigate', target, 'link')}</div>
    </section>`).join('')}
  </div>`;
}

function renderData(focus) {
  dataNav.innerHTML = views.map(([id, label, glyph]) => `<a class="nav-button data-exit" href="#${id}"${id === view ? ' aria-current="page"' : ''}>${icon(glyph)}${label}</a>`).join('');
  const content = { query: queryPage, import: importPage, export: exportPage, conflicts: conflictsPage, help: dataHelpPage }[view]();
  dataApp.innerHTML = `${message ? `<p class="notice" role="status">${escapeHtml(message)}</p>` : ''}${content}`;
  if (focus) dataApp.querySelector('h1').focus({ preventScroll: true });
}

function selectSourceBatch() {
  if (view !== 'import' || !location.hash.startsWith('#import?')) return '';
  const params = new URLSearchParams(location.hash.slice('#import?'.length));
  const batch = database.batches.find(item => item.id === params.get('batch'));
  if (!batch) return '';
  selectedBatch = batch.id;
  resultFilter = '';
  importFormOpen = false;
  return params.get('line') || '';
}

function focusBatchLine(line) {
  const target = [...dataApp.querySelectorAll('[data-batch-line]')].find(cell => cell.dataset.batchLine === line);
  const row = target?.closest('tr');
  if (!row) {
    dataApp.querySelector('h1').focus({ preventScroll: true });
    return;
  }
  row.classList.add('data-batch-target');
  row.scrollIntoView({ block: 'nearest' });
  row.querySelector('button')?.focus({ preventScroll: true });
}

function recordKey(item) {
  return JSON.stringify([item.hospital, item.id, item.scale]);
}

function sameRecord(a, b) {
  return columns.every(([key]) => a[key] === b[key]);
}

function processBatch(name, imported) {
  const id = `B-${String(database.batches.length + 1).padStart(3, '0')}`;
  const index = new Map(database.records.map(item => [recordKey(item), item]));
  const results = imported.map(({ line, record, error }) => {
    const result = { line, recordId: record?.id };
    if (error) return { ...result, state: 'error', reason: error };
    const key = recordKey(record);
    const existing = index.get(key);
    if (!existing) {
      index.set(key, record);
      database.records.push(record);
      return { ...result, state: 'added', reason: '已加入评估记录。' };
    }
    if (sameRecord(existing, record)) return { ...result, state: 'duplicate', reason: '已有相同记录。' };
    const repeat = database.conflicts.find(item => item.key === key && sameRecord(item.incoming, record) &&
      (!item.resolution || sameRecord(item.resolution.existing, existing)));
    if (repeat) return { ...result, state: 'duplicate', reason: repeat.resolution ? '相同差异已有核对结论。' : '相同差异已在待核对队列。', conflictId: repeat.id };
    const conflictId = `${id}-${line}`;
    database.conflicts.push({ id: conflictId, key, batchId: id, incoming: record });
    return { ...result, state: 'conflict', reason: '已有同一来源的记录，部分字段不同。', conflictId };
  });
  database.batches.unshift({ id, name, time: new Date().toLocaleString('zh-CN'), results });
  selectedBatch = id;
  if (view === 'import' && location.hash.startsWith('#import?')) history.replaceState(null, '', '#import');
  resultFilter = results.every(item => item.state === 'error') ? 'error' : '';
  importFormOpen = false;
  importFailure = undefined;
  message = results.some(item => item.state === 'error') ? '' : `${id} 已处理 ${results.length} 行。`;
  saveData();
}

function showBatch() {
  renderData(true);
  if (view === 'import') window.scrollTo(0, 0);
}

function sampleImport() {
  const items = [
    { ...firstRecord, hospital: '示例二院', id: 'E-012', patient: 'P-012', date: '2026-12-10' },
    firstRecord,
    { ...firstRecord, status: '待复核' },
    { ...firstRecord, hospital: '未授权医院' }
  ];
  processBatch('虚构评估样例.csv', items.map((record, index) => ({ line: index + 2, record, error: validateRecord(record) })));
  showBatch();
}

function parseCsv(text) {
  const entries = [];
  let row = [];
  let value = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let start = 1;
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const pushCell = () => { row.push(value); value = ''; closed = false; };
  const pushRow = () => {
    pushCell();
    if (row.some(cell => cell.trim())) entries.push({ line: start, row });
    row = [];
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else { value += char; if (char === '\n') line++; }
    } else if (char === ',') pushCell();
    else if (char === '\n') { pushRow(); start = ++line; }
    else if (char === '"' && !value && !closed) quoted = true;
    else if (closed || char === '"') throw new Error(`第 ${line} 行的引号格式有误。`);
    else value += char;
  }
  if (quoted) throw new Error(`第 ${start} 行存在未闭合的引号。`);
  pushRow();
  return entries;
}

function validateRecord(record) {
  const missing = columns.filter(([key]) => !record[key]).map(([, label]) => label);
  if (missing.length) return `缺少必填字段 · ${missing.join('、')}`;
  if (!hospitals.includes(record.hospital)) return '来源医院超出演示授权范围。';
  if (!statuses.includes(record.status)) return '状态不在模板约定范围内。';
  const date = new Date(`${record.date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== record.date) return '评估日期无效，请使用 YYYY-MM-DD。';
  return '';
}

async function importFile(file) {
  reading = true;
  message = '';
  importFailure = undefined;
  renderData();
  try {
    const content = await file.text().catch(() => { throw new Error('无法读取这个文件，请重新选择 CSV 文件后导入。'); });
    const [header, ...rows] = parseCsv(content);
    if (!header) throw new Error('CSV 文件为空，请按模板填入评估记录后重新导入。');
    if (header.row.length !== columns.length || columns.some(([, label], index) => header.row[index].trim() !== label)) {
      throw new Error('CSV 表头与模板不一致。请核对列名和顺序，或下载模板后重新填写。');
    }
    if (!rows.length) throw new Error('CSV 只有表头。请填写数据行后重新导入。');
    const records = rows.map(({ line, row }) => {
      const record = Object.fromEntries(columns.map(([key], index) => [key, row[index]?.trim() ?? '']));
      return { line, record, error: row.length !== columns.length ? '字段数量与模板不一致。' : validateRecord(record) };
    });
    processBatch(file.name, records);
  } catch (error) {
    importFormOpen = true;
    importFailure = { name: file.name, reason: error.message || '无法读取文件，请重新选择 CSV 文件后导入。' };
  } finally {
    reading = false;
    showBatch();
    dataApp.querySelector('#data-import-failure')?.focus({ preventScroll: true });
  }
}

function downloadCsv(name, records) {
  const quote = value => {
    const text = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [columns.map(([, label]) => quote(label)), ...records.map(item => columns.map(([key]) => quote(item[key])))].map(row => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openConflict(id, sourceLine = '') {
  const item = database.conflicts.find(conflict => conflict.id === id);
  if (!item) return;
  dataDialog.dataset.sourceLine = sourceLine;
  const existing = item.resolution?.existing ?? database.records.find(record => recordKey(record) === item.key);
  const changes = columns.filter(([key]) => existing?.[key] !== item.incoming[key]);
  const matches = columns.filter(([key]) => existing?.[key] === item.incoming[key]);
  const comparison = fields => table(['字段', '已有值', '导入值'], fields.map(([key, label]) => [
    label, `<span class="data-compare">${escapeHtml(existing?.[key] || '—')}</span>`,
    `<span class="data-compare">${escapeHtml(item.incoming[key] || '—')}</span>`
  ]), '当前记录与导入内容一致。');
  dataDialog.innerHTML = `<div class="panel stack data-conflict-detail"><div class="row between"><h2 id="data-dialog-title">冲突详情</h2>
    <form method="dialog"><button class="button">关闭</button></form></div>
    <p class="hint">${escapeHtml(item.incoming.hospital)} · ${escapeHtml(item.incoming.id)} · 来源批次 ${escapeHtml(item.batchId)}</p>
    <section class="data-conflict-differences" aria-labelledby="data-conflict-differences-title">
      <h3 id="data-conflict-differences-title">有差异的字段 · ${changes.length} 项</h3>${comparison(changes)}
    </section>
    ${matches.length ? `<details class="data-conflict-matches"><summary>一致字段 · ${matches.length} 项</summary>${comparison(matches)}</details>` : ''}
    ${item.resolution ? `<p class="notice">${escapeHtml(item.resolution.label)} · ${escapeHtml(item.resolution.time)}</p>
      <p class="data-compare">${escapeHtml(item.resolution.note)}</p>` : `<form id="data-resolution" class="stack" data-id="${escapeHtml(id)}">
      <label class="field">核对说明<textarea name="note" required maxlength="300"></textarea></label><p class="field-error" role="alert" hidden></p>
      <div class="row" id="data-conflict-actions"><button type="submit" class="button" value="keep">保留已有记录</button>
        ${changes.length ? '<button type="submit" class="button" value="replace">采用导入记录</button>' : ''}
      </div>
      ${changes.length ? `<div class="notice" id="data-conflict-confirm" hidden>
        <p id="data-conflict-confirm-text" tabindex="-1">确认采用导入记录？以下字段将被更新。</p>
        <ul>${changes.map(([key, label]) => `<li>${label}：${escapeHtml(existing?.[key] || '—')} → ${escapeHtml(item.incoming[key] || '—')}</li>`).join('')}</ul>
        <div class="row"><button type="button" class="button" data-action="cancel-replace">返回核对</button>
          <button type="submit" class="button primary" value="confirm-replace">确认采用</button></div>
      </div>` : ''}</form>`}</div>`;
  dataDialog.showModal();
}

function resolveConflict(form, choice) {
  const item = database.conflicts.find(conflict => conflict.id === form.dataset.id);
  if (!item || item.resolution || !['keep', 'replace', 'confirm-replace'].includes(choice)) return;
  const note = form.elements.note.value.trim();
  const error = form.querySelector('.field-error');
  if (!note) {
    error.hidden = false;
    error.textContent = '请填写核对说明。';
    form.elements.note.focus();
    return;
  }
  error.hidden = true;
  const confirmation = form.querySelector('#data-conflict-confirm');
  if (choice === 'replace') {
    if (!confirmation) return;
    form.querySelector('#data-conflict-actions').hidden = true;
    confirmation.hidden = false;
    confirmation.querySelector('p').focus();
    return;
  }
  if (choice === 'confirm-replace' && (!confirmation || confirmation.hidden)) return;
  const index = database.records.findIndex(record => recordKey(record) === item.key);
  if (index === -1) return;
  const replacing = choice === 'confirm-replace';
  const label = replacing ? '已采用导入记录' : '已保留已有记录';
  item.resolution = { label, note, existing: structuredClone(database.records[index]), time: new Date().toLocaleString('zh-CN') };
  if (replacing) database.records[index] = item.incoming;
  message = label;
  saveData();
  dataDialog.close();
  const sourceLine = view === 'import' && dataDialog.dataset.sourceLine;
  renderData(!sourceLine);
  if (sourceLine) focusBatchLine(sourceLine);
}

dataApp.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target || reading) return;
  const { action, id } = target.dataset;
  if (action === 'navigate') location.hash = id;
  if (action === 'export-query' && filteredRecords(queryFilters).length) {
    exportFilters = { ...queryFilters };
    history.pushState({ fromQuery: true }, '', '#export');
    renderCurrentView();
  }
  if (action === 'return-query' && history.state?.fromQuery) history.back();
  if (action === 'adjust-filters') {
    const filters = view === 'export' ? exportFilters : queryFilters;
    const key = ['keyword', 'hospital', 'status', 'start', 'end', 'scale'].find(name => filters[name]?.trim()) || 'keyword';
    const field = dataApp.querySelector('#data-filters').elements.namedItem(key);
    const details = field.closest('details');
    if (details) details.open = true;
    field.focus();
  }
  if (action === 'clear') {
    if (view === 'export') exportFilters = {};
    else queryFilters = {};
    renderData(true);
  }
  if (action === 'template') downloadCsv('AD-评估数据模板.csv', []);
  if (action === 'sample') sampleImport();
  if (action === 'choose-import-file') dataApp.querySelector('#data-import-form [name="file"]')?.click();
  if (action === 'new-import' || action === 'cancel-import') {
    importFormOpen = action === 'new-import';
    importFailure = undefined;
    message = '';
    renderData();
    dataApp.querySelector(importFormOpen ? '#data-import-form [name="file"]' : '[data-action="new-import"]')?.focus();
  }
  if (action === 'filter-result') {
    resultFilter = target.dataset.result;
    renderData();
    dataApp.querySelector('[data-action="filter-result"][aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  if (action === 'download' && view === 'export' && !exportFiltersChanged()) {
    const records = filteredRecords(exportFilters);
    if (records.length) downloadCsv('AD-评估摘要.csv', records);
  }
  if (action === 'select-batch') {
    if (location.hash.startsWith('#import?')) history.replaceState(null, '', '#import');
    selectedBatch = id;
    resultFilter = '';
    importFormOpen = false;
    importFailure = undefined;
    message = '';
    showBatch();
  }
  if (action === 'open-conflict') {
    const line = target.closest('tr')?.querySelector('[data-batch-line]')?.dataset.batchLine;
    openConflict(id, line);
  }
});

function updateExportControls(event) {
  if (view !== 'export' || !event.target.closest('#data-filters')) return;
  const changed = exportFiltersChanged();
  const download = dataApp.querySelector('[data-action="download"]');
  download.disabled = changed || download.dataset.count === '0';
  dataApp.querySelector('#data-export-dirty').hidden = !changed;
}

dataApp.addEventListener('input', updateExportControls);
dataApp.addEventListener('change', updateExportControls);

dataApp.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  if (form.id === 'data-filters') {
    if (values.start && values.end && values.end < values.start) {
      const error = form.querySelector('.field-error');
      error.hidden = false;
      error.textContent = '结束日期不能早于起始日期。';
      const details = form.elements.end.closest('details');
      if (details) details.open = true;
      form.elements.end.focus();
      return;
    }
    if (view === 'export') exportFilters = values;
    else queryFilters = values;
    renderData(true);
  }
  if (form.id === 'data-import-form' && !reading && form.elements.file.files[0]) void importFile(form.elements.file.files[0]);
});

dataDialog.addEventListener('click', event => {
  if (!event.target.closest('[data-action="cancel-replace"]')) return;
  const actions = dataDialog.querySelector('#data-conflict-actions');
  dataDialog.querySelector('#data-conflict-confirm').hidden = true;
  actions.hidden = false;
  actions.querySelector('[value="replace"]').focus();
});

dataDialog.addEventListener('submit', event => {
  if (event.target.id !== 'data-resolution') return;
  event.preventDefault();
  resolveConflict(event.target, event.submitter?.value);
});

function renderCurrentView() {
  const id = viewFromHash();
  if (!id) return;
  const helpSection = id === 'help' && location.hash !== '#help';
  if (helpSection && view === 'help') {
    focusHelpSection();
    return;
  }
  view = id;
  const sourceLine = selectSourceBatch();
  message = '';
  if (dataDialog.open) dataDialog.close();
  if (!helpSection) window.scrollTo(0, 0);
  renderData(!helpSection && !sourceLine);
  if (helpSection) focusHelpSection();
  if (sourceLine) focusBatchLine(sourceLine);
}

window.addEventListener('hashchange', renderCurrentView);

const initialBatchLine = selectSourceBatch();
renderData();
if (view === 'help' && location.hash !== '#help') focusHelpSection();
if (initialBatchLine) focusBatchLine(initialBatchLine);
