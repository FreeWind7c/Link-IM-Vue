<script setup lang="ts">
/**
 * 通讯录空状态：未选中任何联系人时的占位图
 */
</script>

<template>
  <div class="contact-empty">
    <div class="empty-logo">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.contact-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  background: var(--bg-primary);
}

.empty-logo {
  width: 120px;
  height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.3;
}

.empty-logo svg {
  width: 100%;
  height: 100%;
  color: var(--text-tertiary);
}
</style>
