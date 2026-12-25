import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { AD_SCALE_API_TARGET } = loadEnv(mode, process.cwd(), 'AD_SCALE_')

  return {
    plugins: [vue()],
    server: {
      proxy: {
        '^/api(?:/|\\?|$)': {
          target: AD_SCALE_API_TARGET || 'http://127.0.0.1:8080',
        },
      },
    },
  }
})
