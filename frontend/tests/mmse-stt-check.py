"""MMSE 患者语音识别（faster-whisper）端到端检查：医生评分版 / 复核页 / 患者版 SPEECH.stt。

前置（缺一不可）：
  1. 本地语音识别服务：cd services/speech-stt && python server.py（默认 http://127.0.0.1:8090）
  2. 最新前端演示服务：cd frontend && node tests/t019-demo.mjs（默认 http://127.0.0.1:52921）
  3. 本机 Chrome 或 Edge（可用环境变量 AD_SCALE_CHROME 指定可执行文件路径），
     Python 包 websocket-client（pip install websocket-client）。
  4. 演示服务需要刚启动的干净状态时，本脚本本身不改写记录数据；若此前跑过
     mmse-api-isolation.py，请重启演示服务。

用法：
    python frontend/tests/mmse-stt-check.py [base_url]

检查内容：
  - 医生评分版 18 处「转文字」按钮（2.1–2.10、2.11–2.13、2.14–2.18、2.19–2.21、2.22–2.25、2.29），
    点击 2.4 / 2.11–2.13 / 2.14–2.18 后相邻「录音转文字」显示 faster-whisper 识别结果；
    患者录音音轨可播放。
  - 医生复核页「查看原回答」弹窗中 2.1 / 2.24 / 2.29 的患者语音有音频与「转文字」按钮，
    点击后转写内容更新。
  - 患者版 SPEECH.stt：上传示例录音 blob 返回识别文本与 source=faster-whisper。
  - 患者版「语音输入」按钮：演示模式与真实接口模式（doctor，MMSE 草稿）均显示且可用。
"""

import base64
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='backslashreplace')

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:52921').rstrip('/')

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


def main():
    try:
        urllib.request.urlopen(BASE + '/api/auth/csrf', timeout=5).read()
        health = json.loads(urllib.request.urlopen(BASE + '/speech/health', timeout=5).read())
    except Exception as exc:
        raise SystemExit(
            '无法访问演示服务或语音识别服务（%s）：%s\n请先启动 node frontend/tests/t019-demo.mjs 与 python services/speech-stt/server.py'
            % (BASE, exc)
        )
    print('[services] speech:', health.get('model'), health.get('device'), health.get('computeType'))
    if health.get('status') != 'ok':
        raise SystemExit('语音识别服务未就绪：%r' % health)

    chrome = find_chrome()
    port = free_port()
    profile = os.path.join(tempfile.gettempdir(), 'ad-scale-stt-check-%d' % port)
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
                urllib.request.urlopen('http://127.0.0.1:%d/json/version' % port, timeout=2).read()
                break
            except Exception:
                time.sleep(0.5)
        else:
            raise SystemExit('浏览器调试端口未就绪')

        targets = json.loads(
            urllib.request.urlopen('http://127.0.0.1:%d/json/list' % port, timeout=2).read()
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
                {'expression': expr, 'returnByValue': True, 'awaitPromise': await_promise},
            )
            if 'exceptionDetails' in r:
                raise RuntimeError(
                    'JS error: ' + json.dumps(r['exceptionDetails'], ensure_ascii=False)[:500]
                )
            return r.get('result', {}).get('value')

        def wait_for(expr, timeout=60, interval=0.4):
            end = time.time() + timeout
            while time.time() < end:
                if js(expr):
                    return True
                time.sleep(interval)
            return False

        def open_url(url):
            call('Page.navigate', {'url': url})
            time.sleep(1.0)
            ok = wait_for(
                "document.readyState === 'complete' && !!document.querySelector('#app')"
                " && document.querySelector('#app').innerText.length > 10",
                30,
            )
            if not ok:
                raise AssertionError('页面加载失败：' + url)

        call('Page.enable')
        call('Runtime.enable')

        # 原型页由 platform-chrome.js 校验登录态；先用演示医生账号登录
        open_url(BASE + '/login')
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

        # ---- 医生评分版 ----
        open_url(BASE + '/mmse-prototype/mmse-form-scored.html')
        counts = json.loads(
            js(
                """JSON.stringify({
                  transcribe: document.querySelectorAll('[data-action="transcribe"]').length,
                  tracks: document.querySelectorAll('.mmse-track').length,
                  emptyHints: document.querySelectorAll('.mmse-stt-empty').length
                })"""
            )
        )
        print('[scored] buttons/tracks:', counts)
        if counts['transcribe'] != 18 or counts['tracks'] != 18:
            raise AssertionError('医生评分版应有 18 处患者录音与转文字按钮：%r' % counts)

        js("document.querySelector('[data-action=\"transcribe\"][data-item=\"4\"]').click()")
        if not wait_for(
            "document.querySelector('[data-action=\"transcribe\"][data-item=\"4\"]').textContent === '重新转文字'"
            " && document.getElementById('transcript-04').textContent.indexOf('16') >= 0",
        ):
            raise AssertionError('2.4 转文字未返回预期结果')
        print('[scored 2.4]', js("document.getElementById('transcript-04').textContent"))

        js("document.querySelector('[data-action=\"transcribe\"][data-item=\"11\"]').click()")
        if not wait_for(
            "document.querySelector('[data-action=\"transcribe\"][data-item=\"11\"]').textContent === '重新转文字'"
            " && document.getElementById('transcript-11').textContent.indexOf('皮球') >= 0"
        ):
            raise AssertionError('2.11–2.13 题组转文字未返回预期结果')
        print('[scored 2.11–2.13]', js("document.getElementById('transcript-11').textContent"))

        js("document.querySelector('[data-action=\"transcribe\"][data-item=\"14\"]').click()")
        if not wait_for(
            "document.querySelector('[data-action=\"transcribe\"][data-item=\"14\"]').textContent === '重新转文字'"
            " && document.getElementById('transcript-14').textContent.indexOf('93') >= 0",
            60,
        ):
            raise AssertionError('2.14–2.18 题组转文字未返回预期结果')
        print('[scored 2.14–2.18]', js("document.getElementById('transcript-14').textContent"))

        js("document.querySelector('[data-action=\"track-toggle\"][data-item=\"1\"]').click()")
        time.sleep(1.0)
        playing = js(
            "!!document.querySelector('[data-action=\"track-toggle\"][data-item=\"1\"]').classList.contains('is-playing')"
        )
        print('[scored track 2.1] playing =', playing)
        js("document.querySelector('[data-action=\"track-toggle\"][data-item=\"1\"]').click()")
        if not playing:
            raise AssertionError('患者录音未能播放')

        # ---- 医生复核页（患者语音在“查看原回答”弹窗） ----
        open_url(BASE + '/mmse-prototype/mmse-review.html')
        js("document.querySelector('[data-action=\"open-domain\"][data-section=\"section-1\"]').click()")
        time.sleep(0.4)
        if js("document.querySelectorAll('dialog.mmse-domain-dialog [data-action=\"transcribe\"]').length") != 1:
            raise AssertionError('复核页 2.1 患者语音应有音频与转文字按钮')
        js("document.querySelector('dialog.mmse-domain-dialog [data-action=\"transcribe\"]').click()")
        if not wait_for(
            "document.querySelector('dialog.mmse-domain-dialog .mmse-voice-info').innerText.indexOf('2049') >= 0"
            " && document.querySelector('dialog.mmse-domain-dialog .mmse-voice-info').innerText.indexOf('重新转文字') >= 0",
        ):
            raise AssertionError('复核页 2.1 转文字未返回预期结果')
        print('[review 2.1]', js("document.querySelector('dialog.mmse-domain-dialog .mmse-voice-info .hint').innerText"))

        for section, item, keyword in [('section-5', 24, '齐心协力'), ('section-7', 29, '天气')]:
            js("document.querySelector('dialog.mmse-domain-dialog [data-action=\"close-domain\"]').click()")
            time.sleep(0.3)
            js(
                "document.querySelector('[data-action=\"open-domain\"][data-section=\"%s\"]').click()" % section
            )
            time.sleep(0.4)
            js("document.querySelector('dialog.mmse-domain-dialog [data-action=\"transcribe\"]').click()")
            if not wait_for(
                "document.querySelector('dialog.mmse-domain-dialog .mmse-voice-info')"
                ".innerText.indexOf('%s') >= 0" % keyword
            ):
                raise AssertionError('复核页 %d 转文字未返回预期结果' % item)
            print('[review %d]' % item, js("document.querySelector('dialog.mmse-domain-dialog .mmse-voice-info .hint').innerText"))

        # ---- 患者版 SPEECH.stt：浏览器内上传示例录音 blob ----
        open_url(BASE + '/mmse-prototype/mmse-form-patient.html')
        result = json.loads(
            js(
                """(async () => {
                  const blob = await (await fetch('assets/patient-voice/item-11.webm')).blob()
                  const r = await new Promise((resolve) => {
                    MMSE.SPEECH.stt(blob, 11, (err, text, meta) => resolve({
                      error: err && err.message, text: text || '', source: meta && meta.source
                    }))
                  })
                  return JSON.stringify(r)
                })()""",
                await_promise=True,
            )
        )
        print('[patient SPEECH.stt]', result)
        if result.get('error') or result.get('source') != 'faster-whisper' or '皮球' not in result.get('text', ''):
            raise AssertionError('患者版 SPEECH.stt 未返回 faster-whisper 识别结果')

        # ---- 患者版「语音输入」按钮：演示模式与真实接口模式都应显示且可用 ----
        voice_demo = json.loads(
            js(
                """JSON.stringify({
                  buttons: document.querySelectorAll('[data-action="voice"]').length,
                  enabled: Array.from(document.querySelectorAll('[data-action="voice"]')).filter(function (b) { return !b.disabled; }).length
                })"""
            )
        )
        print('[patient demo voice buttons]', voice_demo)
        if voice_demo['buttons'] <= 0 or voice_demo['enabled'] <= 0:
            raise AssertionError('患者版演示模式缺少可用的「语音输入」按钮：%r' % voice_demo)

        record = json.loads(
            js(
                """(async () => {
                  const patients = await (await fetch('/api/patients', { credentials: 'same-origin' })).json()
                  const pid = patients.items[0].patientId
                  const hist = await (await fetch('/api/patients/' + pid + '/assessments', { credentials: 'same-origin' })).json()
                  for (const a of hist.items) for (const r of a.records) {
                    if (r.scaleCode === 'MMSE' && r.status === 'DRAFT') {
                      return JSON.stringify({ pid: pid, recordId: r.recordId })
                    }
                  }
                  return JSON.stringify({ pid: pid, recordId: null })
                })()""",
                await_promise=True,
            )
        )
        if not record.get('recordId'):
            raise AssertionError('演示服务未找到 MMSE 草稿记录')
        open_url(
            BASE
            + '/mmse-prototype/mmse-form-patient.html?recordId='
            + record['recordId']
            + '&patientId='
            + record['pid']
        )
        if not wait_for(
            "document.body.innerText.indexOf('语音输入') >= 0"
            " && document.querySelectorAll('[data-action=\"voice\"]').length > 0",
            30,
        ):
            raise AssertionError('真实接口模式患者版未显示「语音输入」按钮')
        voice_api = json.loads(
            js(
                """JSON.stringify({
                  buttons: document.querySelectorAll('[data-action="voice"]').length,
                  enabled: Array.from(document.querySelectorAll('[data-action="voice"]')).filter(function (b) { return !b.disabled; }).length
                })"""
            )
        )
        print('[patient API voice buttons]', voice_api)
        if voice_api['buttons'] <= 0 or voice_api['enabled'] <= 0:
            raise AssertionError('真实接口模式患者版「语音输入」按钮不可用：%r' % voice_api)

        print('ALL MMSE STT CHECKS PASSED')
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
