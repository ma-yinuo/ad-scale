export interface SpeechResult {
  source: string
}

interface SpeechClient {
  speak(
    text: string,
    options?: {
      voice?: string
      engine?: string
      onSource?: (result: SpeechResult) => void
      onEnd?: (result: SpeechResult | null) => void
    },
  ): Promise<SpeechResult>
  stop(): void
  pause?(): void
  resume?(): void
}

declare global {
  interface Window {
    ADSpeech?: SpeechClient
  }
}

let fallbackOnEnd: (() => void) | null = null

function finishFallback(): void {
  const callback = fallbackOnEnd
  fallbackOnEnd = null
  if (callback) callback()
}

export function stopSpeech(): void {
  if (window.ADSpeech) {
    try {
      window.ADSpeech.stop()
    } catch {
      /* ignore */
    }
    return
  }
  if (window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      /* ignore */
    }
  }
  finishFallback()
}

function browserSpeak(text: string, onEnd?: () => void): Promise<SpeechResult> {
  return new Promise((resolve, reject) => {
    if (
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      reject(new Error('当前浏览器不支持语音播报'))
      return
    }
    try {
      window.speechSynthesis.cancel()
    } catch {
      /* ignore */
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = 0.95
    fallbackOnEnd = onEnd ?? null
    utterance.onend = () => {
      finishFallback()
      resolve({ source: 'browser' })
    }
    utterance.onerror = (event) => {
      finishFallback()
      reject(new Error(event.error || '浏览器语音播报失败'))
    }
    window.speechSynthesis.speak(utterance)
  })
}

export function speakText(
  text: string,
  onEnd?: () => void,
): Promise<SpeechResult> {
  const content = String(text ?? '').trim()
  if (!content) return Promise.resolve({ source: 'none' })
  if (window.ADSpeech) {
    return window.ADSpeech.speak(content, {
      onEnd: () => {
        if (onEnd) onEnd()
      },
    })
  }
  return browserSpeak(content, onEnd)
}
