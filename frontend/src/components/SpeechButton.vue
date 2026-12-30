<script setup lang="ts">
import { ref } from 'vue'
import { speakText, stopSpeech } from '../speech'

const props = withDefaults(
  defineProps<{
    text: string
    label?: string
  }>(),
  { label: '朗读' },
)

const speaking = ref(false)
const errorMessage = ref('')

async function toggle(): Promise<void> {
  if (speaking.value) {
    stopSpeech()
    speaking.value = false
    return
  }
  const content = props.text?.trim()
  if (!content) return
  errorMessage.value = ''
  speaking.value = true
  try {
    await speakText(content, () => {
      speaking.value = false
    })
  } catch (error) {
    speaking.value = false
    errorMessage.value =
      error instanceof Error && error.message ? error.message : '语音播报失败'
  }
}
</script>

<template>
  <button
    type="button"
    class="speech-button speech-btn"
    :class="{ speaking }"
    :title="errorMessage || '朗读：' + text.slice(0, 40)"
    :aria-label="label"
    :aria-pressed="speaking"
    @click.stop.prevent="toggle"
  >
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5 6 9H3v6h3l5 4V5z"></path>
      <path d="M15.5 8.5a5 5 0 0 1 0 7"></path>
      <path d="M18.5 5.5a9 9 0 0 1 0 13"></path>
    </svg>
  </button>
</template>

<style scoped>
.speech-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  margin-left: 6px;
  padding: 0;
  border: 1px solid #dbe3ee;
  border-radius: 999px;
  background: #fff;
  color: #2563eb;
  cursor: pointer;
  vertical-align: middle;
  line-height: 1;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  transition:
    background 0.15s,
    border-color 0.15s,
    color 0.15s,
    transform 0.1s;
  flex: none;
}
.speech-button:hover {
  background: #eff6ff;
  border-color: #bfdbfe;
}
.speech-button:active {
  transform: scale(0.94);
}
.speech-button:focus-visible {
  outline: 2px solid #93c5fd;
  outline-offset: 1px;
}
.speech-button.speaking {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
}
.speech-button svg {
  display: block;
}
</style>
