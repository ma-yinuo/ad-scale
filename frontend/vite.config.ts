import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'

const rootDir = fileURLToPath(new URL('.', import.meta.url))
// T-005 复杂记录与复核原型：正式前端直接打开这几份 MMSE 原型页
const PROTOTYPE_DIR = resolve(
  rootDir,
  '../prototypes/week1/T-005-复杂记录与复核原型',
)
// 原型页内部链接指向 docs/week1/prototype/（患者端/工作台演示页）
const DOCS_PROTOTYPE_DIR = resolve(rootDir, '../docs/week1/prototype')
// 主平台导航接入脚本与样式（只注入到原型 MMSE 页，不改原型文件）
const CHROME_DIR = resolve(rootDir, 'prototype-chrome')
// 语音播报原型：speech-client.js + 本地 TTS 服务（原型，见 prototypes/speech-broadcast）
const SPEECH_DIR = resolve(rootDir, '../prototypes/speech-broadcast')
// 模拟患者问卷：患者版一键预填 + 复核页展示的提交快照
const QUESTIONNAIRE_FILE = join(CHROME_DIR, 'simulated-questionnaire.json')
const REVIEW_SCRIPT_PATH = 'assets/mmse-review.js'

const PROTOTYPE_PREFIX = '/mmse-prototype/'
const SPEECH_CLIENT_FILE = 'speech-client.js'
const SPEECH_CLIENT_PREFIX = '/speech-broadcast/'
const SPEECH_CLIENT = `<script src="${SPEECH_CLIENT_PREFIX}${SPEECH_CLIENT_FILE}"></script>`
const SPEECH_CLIENT_AUTO = `<script src="${SPEECH_CLIENT_PREFIX}${SPEECH_CLIENT_FILE}" data-speech-auto="1"></script>`
const CHROME_CSS =
  '<link rel="stylesheet" href="/mmse-prototype/platform-chrome.css">'
const CHROME_SCRIPT =
  '<script src="/mmse-prototype/platform-chrome.js"></script>'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
}

const isMmsePage = (name: string) => /^mmse-[a-z-]+\.html$/.test(name)

function injectBeforeBody(html: string, tags: string[]) {
  if (!html.includes('</body>')) return html
  const missing = tags.filter((tag) => !html.includes(tag))
  if (!missing.length) return html
  return html.replace(
    '</body>',
    `${missing.map((tag) => `  ${tag}`).join('\n')}\n</body>`,
  )
}

function withPlatformChrome(html: string) {
  const withCss = html.includes('</head>')
    ? html.replace('</head>', `  ${CHROME_CSS}\n</head>`)
    : html
  return injectBeforeBody(withCss, [CHROME_SCRIPT, SPEECH_CLIENT])
}

// T-004 原型页（docs/week1/prototype）：注入语音播报客户端自动模式，给题目/评估卡片加朗读按钮
function withSpeechClientAuto(html: string) {
  return injectBeforeBody(html, [SPEECH_CLIENT_AUTO])
}

// 只对外提供语音播报客户端脚本（语音服务与本地模型不通过 Vite 暴露）
function speechClientMount(req: IncomingMessage, res: ServerResponse): boolean {
  const url = (req.url ?? '').split('?')[0] ?? ''
  if (url !== SPEECH_CLIENT_PREFIX + SPEECH_CLIENT_FILE) return false
  const file = join(SPEECH_DIR, SPEECH_CLIENT_FILE)
  if (!existsSync(file)) return false
  const data = readFileSync(file)
  res.writeHead(200, {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  })
  res.end(data)
  return true
}

// /docs/week1/prototype/ 下的 HTML 返回前注入语音播报客户端（不改原文件）
function docsPrototypeHtmlMount(
  req: IncomingMessage,
  res: ServerResponse,
): boolean {
  const url = (req.url ?? '').split('?')[0] ?? ''
  const prefix = '/docs/week1/prototype/'
  if (!url.startsWith(prefix)) return false
  const name = decodeURIComponent(url.slice(prefix.length))
  if (name.includes('/') || !name.endsWith('.html')) return false
  const file = join(DOCS_PROTOTYPE_DIR, name)
  if (!existsSync(file)) return false
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
  })
  res.end(withSpeechClientAuto(readFileSync(file, 'utf8')))
  return true
}

function staticMount(prefix: string, dir: string) {
  return (req: IncomingMessage, res: ServerResponse): boolean => {
    const url = (req.url ?? '').split('?')[0] ?? ''
    if (!url.startsWith(prefix)) return false
    const rel = decodeURIComponent(url.slice(prefix.length))
    const file = normalize(join(dir, rel === '' ? 'index.html' : rel))
    if (file !== dir && !file.startsWith(dir + sep)) return false
    if (!existsSync(file) || !statSync(file).isFile()) return false
    const size = statSync(file).size
    const headers: Record<string, string | number> = {
      'Content-Type':
        MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    }
    const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
    if (range) {
      const start = range[1]
        ? Number(range[1])
        : Math.max(0, size - Number(range[2] || 0))
      const end =
        range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` })
        res.end()
        return true
      }
      res.writeHead(206, {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': end - start + 1,
      })
      createReadStream(file, { start, end }).pipe(res)
      return true
    }
    res.writeHead(200, { ...headers, 'Content-Length': size })
    createReadStream(file).pipe(res)
    return true
  }
}

// 注入主平台导航后再返回原型 MMSE 页（HTML 源文件不修改）
function prototypeHtmlMount(
  req: IncomingMessage,
  res: ServerResponse,
): boolean {
  const url = (req.url ?? '').split('?')[0] ?? ''
  if (!url.startsWith(PROTOTYPE_PREFIX)) return false
  const name = decodeURIComponent(url.slice(PROTOTYPE_PREFIX.length))
  if (name.includes('/') || !isMmsePage(name)) return false
  const file = join(PROTOTYPE_DIR, name)
  if (!existsSync(file)) return false
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
  })
  res.end(withPlatformChrome(readFileSync(file, 'utf8')))
  return true
}

interface QuestionnaireItem {
  answer: string
  score?: string
  voice?: string
  transcript?: string
  video?: string
  evidence?: string
}
interface Questionnaire {
  patient: {
    name: string
    localNo: string
    age: string
    sex: string
    education: string
    recordLabel: string
  }
  submitter: string
  items: Record<string, QuestionnaireItem>
}

const pad2 = (value: number) => String(value).padStart(2, '0')

// 供 mmse-review.js 使用的模拟患者问卷：把提交快照 SNAPSHOT、患者信息与提交人替换为模拟患者问卷
function reviewScriptWithQuestionnaire(source: string) {
  const questionnaire = JSON.parse(
    readFileSync(QUESTIONNAIRE_FILE, 'utf8'),
  ) as Questionnaire
  const now = new Date()
  const isoDate = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
  const cnDate = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`
  let out = source
  const snapshotStart = out.indexOf('var SNAPSHOT = {')
  if (snapshotStart >= 0) {
    const snapshotEnd = out.indexOf('\n  };', snapshotStart)
    if (snapshotEnd > snapshotStart) {
      out =
        out.slice(0, snapshotStart) +
        'var SNAPSHOT = ' +
        JSON.stringify(questionnaire.items) +
        ';' +
        out.slice(snapshotEnd + 5)
    }
  }
  const info = {
    id: 'MMSE-' + questionnaire.patient.localNo,
    age: questionnaire.patient.age,
    sex: questionnaire.patient.sex,
    education: questionnaire.patient.education,
    scale: 'MMSE',
    date: cnDate,
  }
  out = out.replace(
    /var PATIENT_INFO = \{[\s\S]*?\n  \};/,
    () => `var PATIENT_INFO = ${JSON.stringify(info)};`,
  )
  const swaps: [string, string][] = [
    [
      '示例患者甲 · P-001',
      `${questionnaire.patient.name} · ${questionnaire.patient.localNo}`,
    ],
    ['录入员 01（zhang）', questionnaire.submitter],
    ['<dd>rec-01</dd>', `<dd>${questionnaire.patient.recordLabel}</dd>`],
    [
      '<dt>评估日期</dt><dd>2026-12-16</dd>',
      `<dt>评估日期</dt><dd>${isoDate}</dd>`,
    ],
    ["accountName: '录入员 01'", "accountName: '演示医生'"],
    ['医务人员 · 示例一院', '医务人员 · 虚构甲医院'],
  ]
  for (const [from, to] of swaps) out = out.split(from).join(to)
  return out
}

// 复核页脚本注入模拟患者问卷后再返回（原型文件不修改）
function reviewScriptMount(req: IncomingMessage, res: ServerResponse): boolean {
  const url = (req.url ?? '').split('?')[0] ?? ''
  if (url !== PROTOTYPE_PREFIX + REVIEW_SCRIPT_PATH) return false
  const file = join(PROTOTYPE_DIR, REVIEW_SCRIPT_PATH)
  if (!existsSync(file)) return false
  res.writeHead(200, {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Cache-Control': 'no-cache',
  })
  res.end(reviewScriptWithQuestionnaire(readFileSync(file, 'utf8')))
  return true
}

function mmsePrototypeServe(): Plugin {
  return {
    name: 'mmse-prototype-serve',
    apply: 'serve',
    configureServer(server) {
      const mounts = [
        prototypeHtmlMount,
        reviewScriptMount,
        speechClientMount,
        docsPrototypeHtmlMount,
        staticMount(PROTOTYPE_PREFIX, CHROME_DIR),
        staticMount(PROTOTYPE_PREFIX, PROTOTYPE_DIR),
        staticMount('/docs/week1/prototype/', DOCS_PROTOTYPE_DIR),
      ]
      server.middlewares.use(((req, res, next) => {
        if (mounts.some((mount) => mount(req, res))) return
        next()
      }) as Connect.NextHandleFunction)
    },
  }
}

function copyDir(src: string, dst: string) {
  mkdirSync(dst, { recursive: true })
  for (const name of readdirSync(src)) {
    const from = join(src, name)
    const to = join(dst, name)
    if (statSync(from).isDirectory()) copyDir(from, to)
    else copyFileSync(from, to)
  }
}

function mmsePrototypeCopy(): Plugin {
  let outDir = 'dist'
  return {
    name: 'mmse-prototype-copy',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const target = resolve(rootDir, outDir, 'mmse-prototype')
      copyDir(PROTOTYPE_DIR, target)
      for (const name of readdirSync(target)) {
        if (!isMmsePage(name)) continue
        const file = join(target, name)
        writeFileSync(file, withPlatformChrome(readFileSync(file, 'utf8')))
      }
      const reviewFile = join(target, REVIEW_SCRIPT_PATH)
      if (existsSync(reviewFile)) {
        writeFileSync(
          reviewFile,
          reviewScriptWithQuestionnaire(readFileSync(reviewFile, 'utf8')),
        )
      }
      for (const name of readdirSync(CHROME_DIR))
        copyFileSync(join(CHROME_DIR, name), join(target, name))
      const docsTarget = resolve(rootDir, outDir, 'docs', 'week1', 'prototype')
      copyDir(DOCS_PROTOTYPE_DIR, docsTarget)
      for (const name of readdirSync(docsTarget)) {
        if (!name.endsWith('.html')) continue
        const file = join(docsTarget, name)
        writeFileSync(file, withSpeechClientAuto(readFileSync(file, 'utf8')))
      }
      const speechTarget = resolve(rootDir, outDir, 'speech-broadcast')
      mkdirSync(speechTarget, { recursive: true })
      copyFileSync(
        join(SPEECH_DIR, SPEECH_CLIENT_FILE),
        join(speechTarget, SPEECH_CLIENT_FILE),
      )
    },
  }
}

export default defineConfig(({ mode }) => {
  const { AD_SCALE_API_TARGET, AD_SCALE_STT_TARGET } = loadEnv(
    mode,
    process.cwd(),
    'AD_SCALE_',
  )

  return {
    plugins: [vue(), mmsePrototypeServe(), mmsePrototypeCopy()],
    server: {
      proxy: {
        '^/api(?:/|\\?|$)': {
          target: AD_SCALE_API_TARGET || 'http://127.0.0.1:8080',
        },
        // 患者语音识别（faster-whisper 本地服务，见 services/speech-stt）
        '^/speech(?:/|\\?|$)': {
          target: AD_SCALE_STT_TARGET || 'http://127.0.0.1:8090',
        },
      },
    },
  }
})
