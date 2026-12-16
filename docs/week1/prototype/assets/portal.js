// 患者端 / 家属端共用的交互：视图切换、消息中心、聊天抽屉和演示提示。
// 所有动作均为演示，不连接真实接口。

const portalViews = [...document.querySelectorAll('[data-view-panel]')];
const portalNav = [...document.querySelectorAll('.topbar [data-view]')];

function normalizeView(name) {
  return portalViews.some(view => view.dataset.viewPanel === name) ? name : 'assessments';
}

function showView(name, options = {}) {
  const target = normalizeView(name);
  const navTarget = target === 'security' ? 'account' : target;
  for (const view of portalViews) view.hidden = view.dataset.viewPanel !== target;
  for (const button of portalNav) {
    if (button.dataset.view === navTarget) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (location.hash.slice(1) !== target) {
    window.history.replaceState(null, '', `#${target}`);
  }
  window.scrollTo(0, 0);
  if (options.focus !== false) {
    document.querySelector(`[data-view-panel="${target}"] h1`)?.focus({ preventScroll: true });
  }
}

for (const button of portalNav) {
  button.addEventListener('click', () => showView(button.dataset.view));
}
for (const button of document.querySelectorAll('[data-view-link]')) {
  button.addEventListener('click', () => showView(button.dataset.viewLink));
}
window.addEventListener('hashchange', () => showView(location.hash.slice(1), { focus: false }));

function toast(message) {
  let stack = document.querySelector('.toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'toast-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    document.body.append(stack);
  }
  const item = document.createElement('div');
  item.className = 'toast';
  item.textContent = message;
  stack.append(item);
  window.setTimeout(() => item.remove(), 3400);
}

// ---------- 左下角头像菜单 ----------
const userMenuButton = document.querySelector('[data-user-menu]');
const userMenuPanel = document.querySelector('.user-menu');

function closeUserMenu() {
  if (!userMenuButton || !userMenuPanel) return;
  userMenuPanel.hidden = true;
  userMenuButton.setAttribute('aria-expanded', 'false');
}

userMenuButton?.addEventListener('click', event => {
  event.stopPropagation();
  if (!userMenuPanel) return;
  const open = userMenuPanel.hidden;
  userMenuPanel.hidden = !open;
  userMenuButton.setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', event => {
  if (!event.target.closest('.account-menu-wrap')) closeUserMenu();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeUserMenu();
});

// ---------- 消息中心 ----------
const inboxSets = {
  patient: [
    {
      id: 'p1', kind: 'assessment', label: '评估', icon: 'document', tone: '',
      title: '张医生发送了新的评估', summary: 'SCD-Q9 认知自评 · 请在 12-18 前完成',
      time: '10 分钟前', from: '张医生 · 示例一院', unread: true,
      body: [
        '张医生为你发送了「SCD-Q9 认知自评」，共 9 题，预计用时约 5 分钟。',
        '你可以在「我的评估 → 未完成的评估」中继续填写，提交后由医生复核。'
      ],
      action: { label: '去填写', view: 'assessments' }
    },
    {
      id: 'p2', kind: 'assessment', label: '退回', icon: 'alert', tone: 'bad',
      title: '评估被退回：SCD-Q9', summary: '复核意见：第 4 题与既往记录不一致',
      time: '12-08 10:20', from: '张医生 · 示例一院', unread: true,
      body: [
        '你提交的「SCD-Q9 认知自评」已被退回。',
        '复核意见：第 4 题选择与既往记录不一致，请确认当时情况后重新提交。'
      ],
      action: { label: '查看退回内容', view: 'assessments' }
    },
    {
      id: 'p3', kind: 'assessment', label: '结果', icon: 'check', tone: 'good',
      title: '复核通过：SCD-Q9 评分 4 分', summary: '评估结果已同步到历史记录',
      time: '11-16 09:30', from: '张医生 · 示例一院', unread: false,
      body: [
        '你于 11-15 提交的「SCD-Q9 认知自评」已通过复核，评分 4 分。',
        '你可以在「我的评估 → 已完成的评估」中查看报告与医生建议。'
      ],
      action: { label: '查看评估结果', view: 'assessments' }
    },
    {
      id: 'p4', kind: 'auth', label: '授权', icon: 'shield', tone: 'auth',
      title: '家属授权已生效', summary: '示例家属甲已获得评估进度查看权限',
      time: '11-10 14:00', from: '示例一院 · 账号管理', unread: false,
      body: [
        '你确认的家属授权已生效。示例家属甲（子女）现在可以查看你的评估进度与结果。',
        '如需调整范围或撤销授权，可在「账号管理 → 管理家属授权」中操作。'
      ],
      action: { label: '查看授权', view: 'account' }
    },
    {
      id: 'p5', kind: 'system', label: '系统', icon: 'bell', tone: 'system',
      title: '系统维护通知', summary: '12-20 00:00-02:00 暂停服务',
      time: '12-01', from: '系统通知', unread: false,
      body: [
        '为完成例行维护，系统将于 12-20 00:00-02:00 暂停服务。',
        '维护期间已填写的内容不会丢失，完成后可继续填写。'
      ],
      action: null
    }
  ],
  family: [
    {
      id: 'f1', kind: 'assessment', label: '审核', icon: 'eye', tone: '',
      title: '患者已完成 SCD-Q9，等待你核对', summary: '9 题作答已提交，核对后提交复核',
      time: '30 分钟前', from: '示例患者甲 · 示例一院', unread: true,
      body: [
        '示例患者甲已完成「SCD-Q9 认知自评」的 9 题作答。',
        '请在「评估协助 → 需要审核的内容」中核对代填内容，确认后提交医生复核。'
      ],
      action: { label: '去核对', view: 'assessments' }
    },
    {
      id: 'f2', kind: 'assessment', label: '退回', icon: 'alert', tone: 'bad',
      title: '评估被退回：SCD-Q9', summary: '复核意见：第 6 题需与患者再次确认',
      time: '12-09 14:35', from: '张医生 · 示例一院', unread: true,
      body: [
        '你协助提交的「SCD-Q9 认知自评」已被退回。',
        '复核意见：第 6 题与患者既往回答差异较大，请与患者再次确认后修改。'
      ],
      action: { label: '查看退回内容', view: 'assessments' }
    },
    {
      id: 'f3', kind: 'auth', label: '授权', icon: 'shield', tone: 'auth',
      title: '患者授权已生效', summary: '示例患者甲已授权查看评估进度与结果',
      time: '12-05 09:10', from: '示例一院 · 账号管理', unread: false,
      body: [
        '示例患者甲已确认你的家属授权申请，授权有效期至 2027-06-30。',
        '授权范围包括评估进度、评估结果和代填权限。'
      ],
      action: { label: '查看绑定详情', view: 'account' }
    },
    {
      id: 'f4', kind: 'assessment', label: '结果', icon: 'check', tone: 'good',
      title: '复核通过：SCD-Q9 评分 3 分', summary: '评估报告已可查看',
      time: '11-21 16:40', from: '张医生 · 示例一院', unread: false,
      body: [
        '示例患者甲于 11-20 提交的「SCD-Q9 认知自评」已通过复核，评分 3 分。',
        '你可以在「评估协助 → 已完成的评估」中查看报告。'
      ],
      action: { label: '查看报告', view: 'assessments' }
    },
    {
      id: 'f5', kind: 'system', label: '系统', icon: 'bell', tone: 'system',
      title: '授权即将到期提醒', summary: '示例患者甲的授权将于 2027-06-30 到期',
      time: '12-01', from: '系统通知', unread: false,
      body: [
        '你对示例患者甲的评估查看授权将于 2027-06-30 到期。',
        '到期后如需继续协助，请在「账号管理 → 申请授权」中重新提交申请。'
      ],
      action: { label: '查看授权', view: 'account' }
    }
  ]
};

const portalRole = document.body.dataset.portal || 'patient';
const inboxItems = inboxSets[portalRole] || [];
let inboxFilter = 'all';
let inboxSelected = inboxItems[0]?.id ?? null;

function inboxMatches(item) {
  if (inboxFilter === 'all') return true;
  if (inboxFilter === 'unread') return item.unread;
  return item.kind === inboxFilter;
}

function refreshInboxBadge() {
  const count = inboxItems.filter(item => item.unread).length;
  for (const badge of document.querySelectorAll('[data-inbox-badge]')) {
    badge.textContent = count;
    badge.hidden = count === 0;
  }
  const summary = document.querySelector('[data-inbox-summary]');
  if (summary) {
    summary.textContent = count ? `${count} 条未读` : '全部已读';
    summary.className = `status ${count ? 'review' : 'done'}`;
  }
}

function renderInboxPreview(item) {
  const preview = document.querySelector('[data-inbox-preview]');
  if (!preview) return;
  if (!item) {
    preview.innerHTML = `<div class="inbox-empty">${icon('bell')}<p>选择一条通知查看详情。</p></div>`;
    return;
  }
  preview.innerHTML = `
    <div class="inbox-preview-head">
      <span class="inbox-tag">${escapeHtml(item.label)}</span>
      <h2>${escapeHtml(item.title)}</h2>
      <div class="inbox-preview-meta"><span>${escapeHtml(item.time)}</span><span>${escapeHtml(item.from)}</span></div>
    </div>
    <div class="inbox-preview-body">${item.body.map(text => `<p>${escapeHtml(text)}</p>`).join('')}</div>
    <div class="inbox-preview-actions">
      ${item.action ? `<button type="button" class="button primary" data-notification-action="${item.action.view}">${escapeHtml(item.action.label)}</button>` : ''}
      ${item.unread ? `<button type="button" class="button" data-notification-read="${item.id}">标为已读</button>` : ''}
    </div>`;
}

function renderInboxList() {
  const list = document.querySelector('[data-inbox-list]');
  if (!list) return;
  const visible = inboxItems.filter(inboxMatches);
  if (!visible.some(item => item.id === inboxSelected)) {
    inboxSelected = visible[0]?.id ?? null;
  }
  list.innerHTML = visible.length
    ? visible.map(item => `
      <button type="button" class="inbox-item${item.unread ? ' unread' : ''}"
        data-notification="${item.id}" aria-selected="${item.id === inboxSelected}">
        <span class="inbox-icon ${item.tone}">${icon(item.icon)}</span>
        <span class="inbox-item-main">
          <b>${escapeHtml(item.title)}</b>
          <span>${escapeHtml(item.summary)}</span>
        </span>
        <span class="inbox-item-side">
          <span class="inbox-time">${escapeHtml(item.time)}</span>
          <span class="inbox-dot" aria-hidden="true"></span>
        </span>
      </button>`).join('')
    : '<div class="inbox-empty">没有符合条件的通知。</div>';
  renderInboxPreview(inboxItems.find(item => item.id === inboxSelected));
  refreshInboxBadge();
}

function markNotificationRead(id) {
  const item = inboxItems.find(notification => notification.id === id);
  if (!item || !item.unread) return;
  item.unread = false;
  document.querySelector(`[data-notification="${id}"]`)?.classList.remove('unread');
  refreshInboxBadge();
  if (item.id === inboxSelected) renderInboxPreview(item);
}

function selectInboxItem(id) {
  inboxSelected = id;
  for (const button of document.querySelectorAll('[data-notification]')) {
    button.setAttribute('aria-selected', String(button.dataset.notification === id));
  }
  markNotificationRead(id);
  renderInboxPreview(inboxItems.find(item => item.id === id));
}

function initInbox() {
  const list = document.querySelector('[data-inbox-list]');
  if (!list) return;
  for (const button of document.querySelectorAll('[data-inbox-filter]')) {
    button.addEventListener('click', () => {
      inboxFilter = button.dataset.inboxFilter;
      for (const peer of document.querySelectorAll('[data-inbox-filter]')) {
        peer.setAttribute('aria-pressed', String(peer === button));
      }
      renderInboxList();
    });
  }
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-notification]');
    if (button) selectInboxItem(button.dataset.notification);
  });
  document.querySelector('[data-inbox-read-all]')?.addEventListener('click', () => {
    for (const item of inboxItems) item.unread = false;
    renderInboxList();
    toast('已将全部通知标为已读。');
  });
  renderInboxList();
}

// ---------- 聊天抽屉 ----------
const chatProfiles = {
  '张医生': {
    tone: 'tone-1',
    role: '主治医师 · 认知障碍门诊',
    history: [
      { from: 'them', text: '你好，SCD-Q9 里第 4 题如果近期偶尔忘记重要日期，选「偶尔」即可。', time: '12-12 09:10' },
      { from: 'me', text: '好的，我再确认一下最近半年的情况。', time: '12-12 09:18' },
      { from: 'them', text: '有问题随时在这里留言。', time: '12-12 09:21' }
    ],
    prompts: ['量表应该怎么填？', '第 4 题不太确定', '结果什么时候出来？', '被退回了怎么办？']
  },
  '示例家属甲': {
    tone: 'tone-2',
    role: '家属 · 子女 · 已授权',
    history: [
      { from: 'them', text: '今天量表填到第几题了？', time: '12-13 19:05' },
      { from: 'me', text: '填到第 5 题了，晚上继续。', time: '12-13 19:08' },
      { from: 'them', text: '好，第 6 题别忘了确认一下。', time: '12-13 19:10' }
    ],
    prompts: ['量表今天要填完吗？', '第 6 题想和你确认', '我晚上继续填写', '记得看医生的通知']
  },
  '示例患者甲': {
    tone: 'tone-0',
    role: '患者 · P-001',
    history: [
      { from: 'them', text: '家属甲，今天医生发的量表我填到第 3 题了。', time: '12-13 18:20' },
      { from: 'me', text: '好，我晚上帮你看看剩下的。', time: '12-13 18:25' },
      { from: 'them', text: '第 6 题我有点不确定。', time: '12-13 18:27' }
    ],
    prompts: ['今天感觉怎么样？', '量表填到哪了？', '第 6 题确认一下', '我晚点帮你看']
  }
};

let activeChat = null;

function renderChat() {
  const log = document.querySelector('#chat-log');
  const quick = document.querySelector('#chat-quick');
  if (!activeChat || !log || !quick) return;
  log.innerHTML = '<div class="chat-day">今天</div>' + activeChat.profile.history.map(message => `
    <div class="chat-bubble${message.from === 'me' ? ' mine' : ''}">${escapeHtml(message.text)}<span class="chat-meta">${escapeHtml(message.time || '')}</span></div>`).join('');
  quick.innerHTML = activeChat.profile.prompts.map(prompt =>
    `<button type="button" class="chat-chip" data-chat-prompt="${escapeHtml(prompt)}">${escapeHtml(prompt)}</button>`).join('');
  log.scrollTop = log.scrollHeight;
}

function openChat(name = '张医生', role = '') {
  const dialog = document.querySelector('#chat-dialog');
  if (!dialog) return;
  const profile = chatProfiles[name] || { role: role || '示例联系人', tone: 'tone-1', history: [], prompts: [] };
  activeChat = { name, role: role || profile.role, profile };
  dialog.querySelector('#chat-title').textContent = name;
  dialog.querySelector('#chat-subtitle').textContent = role || profile.role;
  const avatar = dialog.querySelector('#chat-avatar');
  avatar.textContent = name.slice(-1) || '联';
  avatar.className = `avatar ${profile.tone || 'tone-1'}`;
  const input = dialog.querySelector('#chat-input');
  if (input) input.value = '';
  renderChat();
  dialog.showModal();
  input?.focus();
}

function sendChat(text) {
  const value = text.trim();
  const dialog = document.querySelector('#chat-dialog');
  const input = document.querySelector('#chat-input');
  if (!value || !activeChat || !dialog) return;
  const name = activeChat.name;
  activeChat.profile.history.push({ from: 'me', text: value, time: '刚刚' });
  if (input) input.value = '';
  renderChat();
  window.setTimeout(() => {
    if (!dialog.open || !activeChat || activeChat.name !== name) return;
    const reply = name === '张医生'
      ? '收到，我看一下再回复你。（演示消息）'
      : name === '示例家属甲'
        ? '好的，我看到了，晚点回复你。（演示消息）'
        : '好，我这边确认一下。（演示消息）';
    activeChat.profile.history.push({ from: 'them', text: reply, time: '刚刚' });
    renderChat();
  }, 800);
}

document.querySelector('#chat-form')?.addEventListener('submit', event => {
  event.preventDefault();
  sendChat(document.querySelector('#chat-input')?.value || '');
});
document.querySelector('#chat-quick')?.addEventListener('click', event => {
  const chip = event.target.closest('[data-chat-prompt]');
  if (chip) sendChat(chip.dataset.chatPrompt);
});
document.querySelector('[data-chat-close]')?.addEventListener('click', () => {
  document.querySelector('#chat-dialog')?.close();
});

// ---------- 演示弹窗与操作 ----------
function ask({ title, copy, label, placeholder, confirm = '提交', field = true, onConfirm }) {
  const dialog = document.querySelector('#portal-dialog');
  if (!dialog) return;
  dialog.querySelector('#portal-dialog-title').textContent = title;
  dialog.querySelector('#portal-dialog-copy').textContent = copy;
  dialog.querySelector('#portal-dialog-label').textContent = label;
  const fieldWrap = dialog.querySelector('#portal-dialog-field');
  if (fieldWrap) fieldWrap.hidden = field === false;
  const input = dialog.querySelector('#portal-dialog-input');
  input.value = '';
  input.placeholder = placeholder;
  dialog.querySelector('[value="confirm"]').textContent = confirm;
  dialog.returnValue = '';
  dialog.onclose = () => {
    if (dialog.returnValue === 'confirm') onConfirm(input.value.trim());
  };
  dialog.showModal();
  if (field === false) dialog.querySelector('[value="confirm"]').focus();
  else input.focus();
}

document.addEventListener('click', event => {
  const notificationAction = event.target.closest('[data-notification-action]');
  if (notificationAction) {
    if (inboxSelected) markNotificationRead(inboxSelected);
    showView(notificationAction.dataset.notificationAction);
    return;
  }
  const notificationRead = event.target.closest('[data-notification-read]');
  if (notificationRead) {
    markNotificationRead(notificationRead.dataset.notificationRead);
    return;
  }
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const action = control.dataset.action;

  if (action === 'open-security') {
    closeUserMenu();
    showView('security');
    return;
  }

  if (action === 'logout') {
    closeUserMenu();
    window.location.assign('login.html');
    return;
  }

  if (action === 'close-account') {
    closeUserMenu();
    ask({
      title: '注销账号',
      copy: '注销后当前账号将无法登录，评估记录和授权关系会按正式规则处理。演示环境不会真正删除数据。',
      label: '',
      placeholder: '',
      field: false,
      confirm: '确认注销',
      onConfirm: () => toast('演示：注销申请已提交，请联系管理员完成后续处理。')
    });
    return;
  }

  if (action === 'demo') {
    toast(control.dataset.message || '演示操作：正式版接入后可用。');
    return;
  }

  if (action === 'open-question' || action === 'open-chat') {
    openChat(control.dataset.contact || '张医生', control.dataset.role || '');
    return;
  }

  if (action === 'open-authorize') {
    const bound = control.dataset.patient || '示例患者甲';
    ask({
      title: '申请家属授权',
      copy: `演示：向「${bound}」及其绑定医生申请查看评估进度与结果。正式版会生成授权申请记录。`,
      label: '申请说明',
      placeholder: '例如：我是患者的子女，需要协助填写和查看评估结果。',
      confirm: '提交申请',
      onConfirm: value => {
        if (!value) {
          toast('请先填写申请说明。');
          return;
        }
        toast('演示：授权申请已提交，等待患者或医生确认。');
      }
    });
    return;
  }

  if (action === 'confirm-review') {
    const card = control.closest('.assessment-card');
    const badge = card?.querySelector('.assessment-top .status');
    if (badge) {
      badge.className = 'status pending';
      badge.textContent = '待复核';
    }
    control.disabled = true;
    control.textContent = '已提交';
    toast('演示：代填内容已确认并提交复核。');
    return;
  }

  if (action === 'view-report') {
    toast('演示：打开评估报告预览。正式版展示评分、复核状态和历史版本。');
  }
});

// ---------- 账号安全 ----------
function setupSecurityForms() {
  const profileForm = document.querySelector('#profile-form');
  if (profileForm) {
    profileForm.addEventListener('submit', event => {
      event.preventDefault();
      const input = profileForm.elements.displayName;
      const name = input.value.trim();
      const error = document.querySelector('#profile-error');
      if (!name) {
        error.textContent = '请输入姓名或显示名称。';
        error.hidden = false;
        input.focus();
        return;
      }
      error.hidden = true;
      const accountName = document.querySelector('.account-name');
      if (accountName) accountName.textContent = name;
      const profileName = document.querySelector('#account-profile-name');
      if (profileName) profileName.textContent = name;
      toast(`演示：显示姓名已更新为「${name}」。`);
    });
  }

  const passwordForm = document.querySelector('#password-form');
  if (passwordForm) {
    passwordForm.addEventListener('submit', event => {
      event.preventDefault();
      const { currentPassword, newPassword, confirmPassword } = passwordForm.elements;
      const error = document.querySelector('#password-error');
      const current = currentPassword.value;
      const next = newPassword.value;
      let message = '';
      if (!current) message = '请输入当前密码。';
      else if (next.length < 8) message = '新密码至少需要 8 位。';
      else if (next === current) message = '新密码不能与当前密码相同。';
      else if (next !== confirmPassword.value) message = '两次输入的新密码不一致。';
      error.textContent = message;
      error.hidden = !message;
      if (message) {
        const target = !current ? currentPassword
          : next.length < 8 || next === current ? newPassword : confirmPassword;
        target.focus();
        return;
      }
      passwordForm.reset();
      toast('演示：登录密码已更新（演示环境不会保存真实密码）。');
    });
  }

  const transferForm = document.querySelector('#transfer-form');
  if (transferForm) {
    transferForm.addEventListener('submit', event => {
      event.preventDefault();
      const hospital = transferForm.elements.hospital.value;
      const reason = transferForm.elements.reason.value.trim();
      const error = document.querySelector('#transfer-error');
      let message = '';
      if (!hospital) message = '请选择转入医院。';
      else if (!reason) message = '请填写转院原因。';
      error.textContent = message;
      error.hidden = !message;
      if (message) {
        (hospital ? transferForm.elements.reason : transferForm.elements.hospital).focus();
        return;
      }
      const status = document.querySelector('#transfer-status');
      if (status) {
        status.textContent = '审核中';
        status.className = 'status review';
      }
      toast(`演示：已提交转至「${hospital}」的申请，等待确认。`);
      transferForm.reset();
    });
  }
}

setupSecurityForms();
initInbox();
showView(location.hash.slice(1) || 'assessments', { focus: false });
