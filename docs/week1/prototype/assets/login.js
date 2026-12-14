// 登录页交互：演示账号校验、密码显示切换、登录成功跳转工作台。
const app = document.querySelector('#app');
const demoAccount = { account: 'fe1-demo', passcode: 'demo-t004' };

const foldSheet = {
  leftTop: [44, 66], creaseTop: [288, 49], rightTop: [455, 24],
  rightBottom: [535, 243], creaseBottom: [355, 283], leftBottom: [103, 305]
};

function mixPoint(from, to, portion) {
  return from.map((coordinate, index) => coordinate + (to[index] - coordinate) * portion);
}

function traceFoldPath(context, points, closed = false) {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  if (closed) context.closePath();
}

function paintFoldSheet(context) {
  const { leftTop, creaseTop, rightTop, rightBottom, creaseBottom, leftBottom } = foldSheet;
  const outline = [leftTop, creaseTop, rightTop, rightBottom, creaseBottom, leftBottom];
  context.save();
  context.shadowColor = '#081328aa';
  context.shadowBlur = 18;
  context.shadowOffsetY = 13;
  context.fillStyle = '#314f7a';
  traceFoldPath(context, outline, true);
  context.fill();
  context.restore();

  const leftShade = context.createLinearGradient(64, 64, 348, 286);
  leftShade.addColorStop(0, '#b0c2da');
  leftShade.addColorStop(1, '#7593b9');
  const rightShade = context.createLinearGradient(292, 67, 522, 239);
  rightShade.addColorStop(0, '#506f9b');
  rightShade.addColorStop(1, '#2a4470');
  for (const [points, fill] of [
    [[leftTop, creaseTop, creaseBottom, leftBottom], leftShade],
    [[creaseTop, rightTop, rightBottom, creaseBottom], rightShade]
  ]) {
    traceFoldPath(context, points, true);
    context.fillStyle = fill;
    context.fill();
  }

  context.lineWidth = 1;
  context.strokeStyle = '#bfd1ed85';
  traceFoldPath(context, outline, true);
  context.stroke();
  for (let row = 0; row < 7; row++) {
    const position = .23 + row * .091;
    const left = mixPoint(leftTop, leftBottom, position);
    const middle = mixPoint(creaseTop, creaseBottom, position);
    const right = mixPoint(rightTop, rightBottom, position);
    traceFoldPath(context, [mixPoint(left, middle, .24), middle, mixPoint(middle, right, row % 2 ? .68 : .8)]);
    context.strokeStyle = '#162d52a0';
    context.stroke();
    traceFoldPath(context, [middle, mixPoint(middle, right, row % 2 ? .68 : .8)]);
    context.strokeStyle = '#b9d2f579';
    context.stroke();

    const checkbox = [-.026, .026].map(offset => {
      const side = mixPoint(leftTop, leftBottom, position + offset);
      const fold = mixPoint(creaseTop, creaseBottom, position + offset);
      return [mixPoint(side, fold, .101), mixPoint(side, fold, .153)];
    });
    traceFoldPath(context, [checkbox[0][0], checkbox[0][1], checkbox[1][1], checkbox[1][0]], true);
    if (row === 0) {
      context.fillStyle = '#254f86b8';
      context.fill();
    }
    context.strokeStyle = '#23446fba';
    context.stroke();
  }

  const seam = context.createLinearGradient(...creaseTop, ...creaseBottom);
  seam.addColorStop(0, '#c8dbfa30');
  seam.addColorStop(.38, '#d8e6fdc8');
  seam.addColorStop(1, '#b5ccec48');
  context.strokeStyle = seam;
  context.lineWidth = 1.5;
  traceFoldPath(context, [creaseTop, creaseBottom]);
  context.stroke();
}

function paintFoldMotion(context, particles, portion) {
  for (const particle of particles) {
    const travel = Math.max(0, Math.min(1, (portion - particle.delay) / .72));
    const approach = 1 - (1 - travel) ** 2;
    const [x, y] = mixPoint(particle.origin, particle.destination, approach);
    const opacity = (1 - travel ** 5) * Math.min(1, .46 + portion * 5);
    context.globalAlpha = opacity * .24;
    context.fillStyle = '#83b4ff';
    context.beginPath();
    context.arc(x, y + Math.sin(travel * Math.PI) * particle.bend, particle.radius * 2.4, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = opacity;
    context.fillStyle = '#e2efff';
    context.beginPath();
    context.arc(x, y + Math.sin(travel * Math.PI) * particle.bend, particle.radius, 0, Math.PI * 2);
    context.fill();
  }
}

function mountFoldArtwork() {
  const canvas = app.querySelector('#login-fold');
  const front = canvas.getContext('2d');
  const paper = document.createElement('canvas');
  paper.width = canvas.width;
  paper.height = canvas.height;
  const back = paper.getContext('2d');
  if (!front || !back) return;
  back.scale(2, 2);
  paintFoldSheet(back);

  const particles = Array.from({ length: 18 }, (_, index) => {
    const destination = mixPoint(foldSheet.creaseTop, foldSheet.creaseBottom, .08 + index / 21);
    const angle = index * 2.39996;
    const distance = 56 + index % 5 * 15;
    return {
      destination,
      origin: [destination[0] + Math.cos(angle) * distance,
        Math.max(10, Math.min(325, destination[1] + Math.sin(angle) * distance))],
      radius: 1.45 + index % 4 * .54, delay: index % 6 * .02, bend: (index % 3 - 1) * 17
    };
  });
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motionToggle = app.querySelector('#toggle-fold-motion');
  const light = app.querySelector('.fold-light');
  const duration = 1320;
  const interval = 5800;
  const listeners = new AbortController();
  let paused = false;
  let inView = true;
  let frame = 0;
  let nextCycle = 0;
  let pulse;

  function render(portion) {
    front.clearRect(0, 0, canvas.width, canvas.height);
    front.drawImage(paper, 0, 0);
    if (portion < 1) {
      front.save();
      front.scale(2, 2);
      paintFoldMotion(front, particles, portion);
      front.restore();
    }
  }

  function stop() {
    window.clearTimeout(nextCycle);
    window.cancelAnimationFrame(frame);
    pulse?.cancel();
    render(1);
  }

  function canPlay() {
    return canvas.isConnected && inView && !paused && !reduced.matches && !document.hidden
      && canvas.getClientRects().length > 0;
  }

  function play() {
    if (!canPlay()) return;
    pulse = light.animate([
      { opacity: 0 },
      { opacity: 0, offset: .49 },
      { opacity: 1, offset: .75 },
      { opacity: 0 }
    ], duration);
    const tick = () => {
      if (!canPlay()) {
        stop();
        return;
      }
      const portion = Math.min((pulse.currentTime ?? 0) / duration, 1);
      render(portion);
      if (portion < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        nextCycle = window.setTimeout(play, interval - duration);
      }
    };
    render(0);
    frame = window.requestAnimationFrame(tick);
  }

  function refreshPlayback() {
    stop();
    play();
  }

  motionToggle.hidden = false;
  motionToggle.addEventListener('click', () => {
    paused = !paused;
    motionToggle.textContent = paused ? '播放动效' : '暂停动效';
    refreshPlayback();
  }, { signal: listeners.signal });
  document.addEventListener('visibilitychange', refreshPlayback, { signal: listeners.signal });
  reduced.addEventListener('change', refreshPlayback, { signal: listeners.signal });
  const observer = new IntersectionObserver(([entry]) => {
    if (inView === entry.isIntersecting) return;
    inView = entry.isIntersecting;
    refreshPlayback();
  });
  observer.observe(canvas);
  refreshPlayback();
  return () => {
    observer.disconnect();
    listeners.abort();
    stop();
  };
}

function signIn() {
  try {
    sessionStorage.setItem(AUTH_STORAGE_KEY, '1');
  } catch {
    // 浏览器禁用会话存储时，改用查询参数标记演示登录。
  }
  window.location.assign('index.html?demo-signed-in=1');
}

function showLoginFieldError(form, name, message) {
  const input = form.elements.namedItem(name);
  const error = form.querySelector(`#${name}-error`);
  error.textContent = message;
  error.hidden = !message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
}

function fillDemoLogin() {
  const form = app.querySelector('#login-form');
  for (const [name, value] of Object.entries(demoAccount)) {
    form.elements.namedItem(name).value = value;
    showLoginFieldError(form, name, '');
  }
  form.querySelector('#login-error').hidden = true;
  const statusText = form.querySelector('#login-status');
  statusText.hidden = false;
  statusText.textContent = '已填入医务人员演示账号。';
  form.querySelector('button[type="submit"]').focus();
}

async function login(form, values) {
  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton.disabled) return;
  const error = form.querySelector('#login-error');
  const statusText = form.querySelector('#login-status');
  error.hidden = true;
  statusText.hidden = true;
  const account = values.account.trim();
  const passcode = values.passcode;
  showLoginFieldError(form, 'account', account ? '' : '请输入演示账号。');
  showLoginFieldError(form, 'passcode', passcode ? '' : '请输入演示密码。');
  if (!account || !passcode) {
    form.elements.namedItem(account ? 'passcode' : 'account').focus();
    return;
  }
  for (const control of form.elements) control.disabled = true;
  submitButton.classList.add('is-busy');
  submitButton.innerHTML = '<span class="spinner" aria-hidden="true"></span>登录中…';
  statusText.hidden = false;
  statusText.textContent = '正在检查演示账号。';
  await new Promise(resolve => window.setTimeout(resolve, 300));
  if (account === demoAccount.account && passcode === demoAccount.passcode) {
    signIn();
    return;
  }
  for (const control of form.elements) control.disabled = false;
  submitButton.classList.remove('is-busy');
  submitButton.innerHTML = `登录工作台 ${icon('arrow')}`;
  statusText.hidden = true;
  error.textContent = '演示账号或密码不正确。可点击「填入演示账号」后重试。';
  error.hidden = false;
  form.elements.namedItem('account').focus();
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  if (control.dataset.action === 'fill-login') {
    fillDemoLogin();
    return;
  }
  if (control.dataset.action !== 'toggle-password') return;
  const input = app.querySelector('#login-password');
  const reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  control.textContent = reveal ? '隐藏' : '显示';
  control.setAttribute('aria-label', reveal ? '隐藏密码' : '显示密码');
});

app.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id !== 'login-form') return;
  void login(event.target, Object.fromEntries(new FormData(event.target)));
});

app.addEventListener('input', event => {
  const form = event.target.closest('#login-form');
  if (!form) return;
  const { name } = event.target;
  showLoginFieldError(form, name, '');
  form.querySelector('#login-error').hidden = true;
  form.querySelector('#login-status').hidden = true;
});

mountFoldArtwork();
