<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'

/**
 * 主题切换器：浅色主题、深色主题
 */
const theme = ref<'light' | 'dark'>('light')

const emit = defineEmits<{
  (e: 'theme-change', theme: 'light' | 'dark'): void
}>()

function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
  emit('theme-change', theme.value)
  applyTheme(theme.value)
  localStorage.setItem('chat-theme', theme.value)
}

function applyTheme(selectedTheme: 'light' | 'dark') {
  document.documentElement.setAttribute('data-theme', selectedTheme)
}

onMounted(() => {
  const savedTheme = localStorage.getItem('chat-theme') as 'light' | 'dark' | null
  if (savedTheme) {
    theme.value = savedTheme
    applyTheme(savedTheme)
  }
})
</script>

<template>
  <button class="theme-toggle" :title="theme === 'light' ? '切换到深色模式' : '切换到浅色模式'" @click="toggleTheme">
    <svg v-if="theme === 'light'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  </button>
</template>

<style scoped>
.theme-toggle {
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 10px;
  background: #f1f5f9;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s, transform 0.15s;
}

.theme-toggle:hover {
  background: #e2e8f0;
  transform: scale(1.05);
}

.theme-toggle svg {
  width: 18px;
  height: 18px;
  color: #475569;
}
</style>
