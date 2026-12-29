"""MMSE 语音播报（speech-broadcast）端到端检查：服务、T-004、T-005 与 Vue 前端。

前置：
  1. 语音播报服务：cd prototypes/speech-broadcast && python server.py（默认 http://127.0.0.1:8787）
  2. 最新前端演示服务：cd frontend && node tests/t019-demo.mjs（默认 http://127.0.0.1:52921）
  3. 本机 Chrome 或 Edge（可用环境变量 AD_SCALE_CHROME 指定路径）、Python 包 websocket-client。

用法：
    python frontend/tests/speech-broadcast-check.py [base_url] [speech_base]

检查：
  - /api/speech/health、/api/speech/tts（auto 与 piper 本地兜底）返回音频与 X-TTS-Source 头
  - Vite 提供 /speech-broadcast/speech-client.js
  - T-004 原型页（patient/family/t004-fe1）自动注入 .speech-btn 朗读按钮
  - MMSE 医生评分版点击「朗读题目」提示使用语音播报服务（mode=speech-broadcast）
  - MMSE 患者版 MMSE.SPEECH.tts 使用 ADSpeech 播报并在结束时回调
  - Vue 前端新建 SCD-Q9 记录后，ScaleFieldInput 每题有朗读按钮，点击会请求 TTS
"""

import base64
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

import websocket

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='backslashreplace')

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:52921').rstrip('/')
SPEECH_BASE = (
    sys.argv[2] if len(sys.argv) > 2 else 'http://127.0.0.1:8787'
).rstrip('/')

CHROME_CANDIDATES = [
    os.environ.get('AD_SCALE_CHROME'),
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
]


def find_chrome():
    for path in CHROME_CANDIDATES:
        if path and os.path.isfile(path):
            return path
    raise SystemExit('未找到 Chrome/Edge，可用环境变量 AD_SCALE_CHROME 指定浏览器可执行文件')


def free_port():
    sock = socket.socket()
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def check_service():
    try:
        health = json.loads(
            urllib.request.urlopen(SPEECH_BASE + '/api/speech/health', timeout=5).read()
        )
    except Exception as exc:
        raise SystemExit(
            '无法访问语音播报服务 %s：%s\n请先运行 python prototypes/speech-broadcast/server.py'
            % (SPEECH_BASE, exc)
        )
    print('[speech health]', health)
    if not (health.get('edge') or health.get('piper')):
        raise SystemExit('语音播报服务没有任何可用引擎（edge/piper 均不可用）')

    def tts(engine):
        url = (
            SPEECH_BASE
            + '/api/speech/tts?text='
            + urllib.parse.quote('语音播报检查四十二')
            + '&engine='
            + engine
        )
        try:
            with urllib.request.urlopen(url, timeout=40) as resp:
                body = resp.read()
                return resp.status, resp.headers.get('X-TTS-Source'), body
        except urllib.error.HTTPError as err:
            return err.code, None, err.read()

    status, source, body = tts('auto')
    print('[tts auto]', status, source, len(body), 'bytes')
    if status != 200 or source not in ('edge', 'piper') or not body:
        raise SystemExit('auto 合成失败：%s %s' % (status, source))

    if health.get('piper') and health.get('piperModel'):
        status, source, body = tts('piper')
        print('[tts piper]', status, source, len(body), 'bytes')
        if status != 200 or source != 'piper' or not body:
            raise SystemExit('Piper 本地兜底合成失败：%s %s' % (status, source))
    else:
        print('[tts piper] 跳过：本机未提供 Piper 模型（health 显示 piperModel 为空）')


def main():
    check_service()
    try:
        client = urllib.request.urlopen(
            BASE + '/speech-broadcast/speech-client.js', timeout=5
        ).read().decode('utf-8')
    except Exception as exc:
        raise SystemExit(
            '无法访问演示服务或 /speech-broadcast/speech-client.js：%s\n'
            '请先确认已在 frontend 目录运行 node tests/t019-demo.mjs' % exc
        )
    if 'ADSpeech' not in client:
        raise SystemExit('speech-client.js 内容不完整')
    print('[vite] speech-client.js served')

    chrome = find_chrome()
    port = free_port()
    profile = os.path.join(tempfile.gettempdir(), 'ad-scale-speech-check-%d' % port)
    proc = subprocess.Popen(
        [
            chrome,
            '--headless=new',
            '--remote-debugging-port=%d' % port,
            '--user-data-dir=%s' % profile,
            '--no-first-run',
            '--no-default-browser-check',
            '--autoplay-policy=no-user-gesture-required',
            '--mute-audio',
            '--window-size=1280,900',
            'about:blank',
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    ws = None
    try:
        for _ in range(40):
            try:
                urllib.request.urlopen(
                    'http://127.0.0.1:%d/json/version' % port, timeout=2
                ).read()
                break
            except Exception:
                time.sleep(0.5)
        else:
            raise SystemExit('浏览器调试端口未就绪')

        targets = json.loads(
            urllib.request.urlopen(
                'http://127.0.0.1:%d/json/list' % port, timeout=2
            ).read()
        )
        page = next(t for t in targets if t['type'] == 'page')
        ws = websocket.create_connection(page['webSocketDebuggerUrl'], timeout=30)
        seq = [0]

        def call(method, params=None):
            seq[0] += 1
            ws.send(json.dumps({'id': seq[0], 'method': method, 'params': params or {}}))
            while True:
                msg = json.loads(ws.recv())
                if msg.get('id') == seq[0]:
                    if 'error' in msg:
                        raise RuntimeError(msg['error'])
                    return msg.get('result', {})

        def js(expr, await_promise=False):
            r = call(
                'Runtime.evaluate',
                {
                    'expression': expr,
                    'returnByValue': True,
                    'awaitPromise': await_promise,
                },
            )
            if 'exceptionDetails' in r:
                raise RuntimeError(
                    'JS error: '
                    + json.dumps(r['exceptionDetails'], ensure_ascii=False)[:500]
                )
            return r.get('result', {}).get('value')

        def wait_for(expr, timeout=40, interval=0.4):
            end = time.time() + timeout
            while time.time() < end:
                if js(expr):
                    return True
                time.sleep(interval)
            return False

        def open_url(url, ready_expr, timeout=30):
            call('Page.navigate', {'url': url})
            time.sleep(1.0)
            ok = wait_for(
                "document.readyState === 'complete' && !!document.querySelector('#app') && ("
                + ready_expr
                + ')',
                timeout,
            )
            if not ok:
                preview = js(
                    "document.body ? document.body.innerText.slice(0, 300) : ''"
                )
                raise AssertionError('页面未就绪：%s\n%s' % (url, preview))

        tts_count = (
            "performance.getEntriesByType('resource')"
            ".filter(function (e) { return e.name.indexOf('/api/speech/tts') >= 0; }).length"
        )

        call('Page.enable')
        call('Runtime.enable')

        # 登录学生/医生演示账号
        open_url(BASE + '/login', "document.querySelector('#app').innerText.length > 10")
        login = js(
            """(async () => {
              const csrf = await (await fetch('/api/auth/csrf', { credentials: 'same-origin' })).json()
              const resp = await fetch('/api/auth/login', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf.token },
                body: JSON.stringify({ username: 'doctor', password: 'test-fixture' })
              })
              return resp.status
            })()""",
            await_promise=True,
        )
        print('[login] doctor ->', login)
        if login != 200:
            raise AssertionError('医生账号登录失败')

        # ---- T-004 原型页：自动模式注入朗读按钮 ----
        for path, expr, label in [
            (
                '/docs/week1/prototype/patient.html',
                "document.querySelectorAll('.assessment-card .speech-btn').length",
                'patient 门户评估卡片',
            ),
            (
                '/docs/week1/prototype/family.html',
                "document.querySelectorAll('.assessment-card .speech-btn').length",
                'family 门户评估卡片',
            ),
        ]:
            open_url(
                BASE + path,
                "document.body.innerText.length > 100 && typeof window.ADSpeech === 'object' && "
                + expr
                + ' > 0',
                25,
            )
            count = js(expr)
            print('[T-004 %s] 朗读按钮 %s 个' % (label, count))
            if not count:
                raise AssertionError('T-004 页面未注入朗读按钮：' + path)

        # t004-fe1 自带演示登录，需登录后进入患者档案 → 打开草稿记录表单才会渲染题目 legend
        open_url(
            BASE + '/docs/week1/prototype/t004-fe1.html',
            "document.querySelector('[data-action=\"fill-login\"]') && typeof window.ADSpeech === 'object'",
            25,
        )
        js("document.querySelector('[data-action=\"fill-login\"]').click()")
        js("document.querySelector('#login-form button[type=\"submit\"]').click()")
        if not wait_for(
            "!!document.querySelector('[data-action=\"patient\"]')", 15
        ):
            raise AssertionError('t004-fe1 演示登录未进入患者列表')
        js("document.querySelector('[data-action=\"patient\"]').click()")
        if not wait_for("!!document.querySelector('[data-action=\"record\"]')", 10):
            raise AssertionError('t004-fe1 患者档案未显示记录入口')
        js("document.querySelectorAll('[data-action=\"record\"]')[0].click()")
        if not wait_for(
            "document.querySelectorAll('.question fieldset legend .speech-btn').length > 0",
            15,
        ):
            raise AssertionError('t004-fe1 记录表单未注入题目朗读按钮')
        t004_count = js(
            "document.querySelectorAll('.question fieldset legend .speech-btn').length"
        )
        print('[T-004 t004-fe1 题目标题] 朗读按钮 %s 个' % t004_count)

        # ---- T-005 MMSE 医生评分版：朗读题目走语音播报服务 ----
        open_url(
            BASE + '/mmse-prototype/mmse-form-scored.html',
            "document.querySelectorAll('.mmse-tts').length > 0 && typeof window.ADSpeech === 'object'",
            30,
        )
        js("document.querySelector('[data-action=\"speak\"]').click()")
        ok = wait_for(
            "(document.getElementById('app').innerText.indexOf('语音播报服务 edge-tts / Piper') >= 0)"
            ' || (document.getElementById(\'app\').innerText.indexOf(\'正在朗读\') >= 0)',
            10,
        )
        feedback = js(
            "(document.querySelector('.mmse-feedback') || {}).innerText || ''"
        )
        print('[MMSE scored 朗读题目] feedback:', feedback)
        if not ok or '语音播报服务' not in feedback:
            raise AssertionError('医生评分版「朗读题目」未使用语音播报服务：' + feedback)
        if not wait_for(tts_count + ' >= 1', 15):
            raise AssertionError('未观察到 TTS 请求')

        # ---- T-005 MMSE 患者版：MMSE.SPEECH.tts 走 ADSpeech 并在结束时回调 ----
        open_url(
            BASE + '/mmse-prototype/mmse-form-patient.html',
            "document.body.innerText.length > 200 && typeof window.ADSpeech === 'object'",
            30,
        )
        result = json.loads(
            js(
                """(async () => {
                  const before = performance.getEntriesByType('resource')
                    .filter(function (e) { return e.name.indexOf('/api/speech/tts') >= 0; }).length
                  let ended = false
                  const ret = await new Promise(function (resolve) {
                    const r = MMSE.SPEECH.tts('请闭上您的眼睛', function () {
                      ended = true
                    })
                    const done = function () { resolve({ mode: r.mode, ok: r.ok }) }
                    setTimeout(function () {
                      const started = Date.now()
                      const timer = setInterval(function () {
                        if (ended || Date.now() - started > 25000) {
                          clearInterval(timer)
                          done()
                        }
                      }, 100)
                    }, 10)
                  })
                  const after = performance.getEntriesByType('resource')
                    .filter(function (e) { return e.name.indexOf('/api/speech/tts') >= 0; }).length
                  return JSON.stringify({
                    mode: ret.mode, ok: ret.ok, ended: ended,
                    ttsBefore: before, ttsAfter: after
                  })
                })()""",
                await_promise=True,
            )
        )
        print('[MMSE patient SPEECH.tts]', result)
        if result.get('mode') != 'speech-broadcast' or result.get('ok') is not True:
            raise AssertionError('患者版 MMSE.SPEECH.tts 未走语音播报服务：%r' % result)
        if result.get('ttsAfter', 0) <= result.get('ttsBefore', 0):
            raise AssertionError('患者版朗读未请求 TTS 服务：%r' % result)
        if not result.get('ended'):
            raise AssertionError('语音播报结束回调未触发（onEnd）')

        # ---- Vue 正式前端：新建 SCD-Q9 记录并检查题目朗读按钮 ----
        created = json.loads(
            js(
                """(async () => {
                  const csrf = await (await fetch('/api/auth/csrf', { credentials: 'same-origin' })).json()
                  const patients = await (await fetch('/api/patients', { credentials: 'same-origin' })).json()
                  const pid = patients.items[0].patientId
                  const resp = await fetch('/api/patients/' + pid + '/assessments', {
                    method: 'POST', credentials: 'same-origin',
                    headers: {
                      'Content-Type': 'application/json',
                      'X-XSRF-TOKEN': csrf.token
                    },
                    body: JSON.stringify({
                      assessedAt: new Date().toISOString(),
                      scales: [{ scaleCode: 'SCD-Q9', scaleVersion: '1' }]
                    })
                  })
                  const data = await resp.json()
                  return JSON.stringify({
                    status: resp.status, pid: pid,
                    recordId: data.records && data.records[0] ? data.records[0].recordId : null
                  })
                })()""",
                await_promise=True,
            )
        )
        print('[Vue create SCD-Q9]', created)
        if created.get('status') != 201 or not created.get('recordId'):
            raise AssertionError('创建 SCD-Q9 记录失败：%r' % created)
        open_url(
            BASE
            + '/patients/'
            + created['pid']
            + '/scales/'
            + created['recordId'],
            "document.querySelectorAll('.speech-button').length >= 9 && typeof window.ADSpeech === 'object'",
            40,
        )
        vue_count = js("document.querySelectorAll('.speech-button').length")
        first_text = js(
            "(document.querySelector('legend') || {}).innerText || ''"
        )
        print('[Vue ScaleFieldInput] 朗读按钮 %s 个，首题：%s' % (vue_count, first_text.strip()))
        if vue_count < 9:
            raise AssertionError('Vue 题目朗读按钮数量不足：%s' % vue_count)
        before = js(tts_count)
        js("document.querySelector('.speech-button').click()")
        if not wait_for(tts_count + ' > ' + str(before), 20):
            raise AssertionError('Vue 朗读按钮未请求 TTS 服务')
        after = js(tts_count)
        speaking = js(
            "!!document.querySelector('.speech-button.speaking') || "
            "(document.querySelector('.speech-button') || {}).getAttribute('aria-pressed') === 'true'"
        )
        print('[Vue 朗读] TTS 请求 %s -> %s，speaking=%s' % (before, after, speaking))
        if not speaking:
            raise AssertionError('Vue 朗读按钮未进入播放状态')

        print('ALL SPEECH BROADCAST CHECKS PASSED')
    finally:
        try:
            if ws is not None:
                ws.close()
        except Exception:
            pass
        try:
            proc.terminate()
        except Exception:
            pass


if __name__ == '__main__':
    main()
