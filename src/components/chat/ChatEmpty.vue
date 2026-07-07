<script setup lang="ts">
/**
 * 未选中会话时的空状态占位。
 */
</script>

<template>
  <div class="chat-empty">
    <div class="chat-empty-illustration">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2Zm-2 12H7l-3 3V4h14v10Z"
        />
      </svg>
    </div>
    <p class="chat-empty-title">选择一个会话开始聊天</p>
    <p class="chat-empty-desc">从左侧列表中选择联系人或群组，消息会显示在这里</p>
  </div>
</template>
