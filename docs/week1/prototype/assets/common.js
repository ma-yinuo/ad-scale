// 登录页与工作台共享的常量和小工具。
// 由 common.js 先于页面脚本加载。

const AUTH_STORAGE_KEY = 'ad-scale-t004-demo-signed-in';

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}

function icon(name) {
  return `<span class="icon icon-${name}" aria-hidden="true"></span>`;
}
