<script setup lang="ts">
/**
 * 用户菜单（侧边栏右上「三个点」下拉）。
 * 自身不持有显隐状态，由父级用 v-model:open 控制；菜单项通过 emit 通知父级。
 */
defineProps<{
  open: boolean
  pendingFriendCount: number
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'add-friend'): void
  (e: 'new-friends'): void
  (e: 'group-chat'): void
  (e: 'wallet'): void
  (e: 'logout'): void
}>()

function close() {
  emit('update:open', false)
}
</script>

<template>
  <div class="me-menu">
    <button class="icon-btn" title="更多" @click="emit('update:open', !open)">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"
        />
      </svg>
      <span v-if="pendingFriendCount" class="menu-badge">{{ pendingFriendCount }}</span>
    </button>

    <!-- 下拉菜单 -->
    <div v-if="open" class="user-menu">
      <button class="menu-item" @click="emit('add-friend')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M15 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-9 8c0-3 4-4.5 9-4.5.7 0 1.37.03 2 .09M18 14v6m3-3h-6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        添加好友
      </button>
      <button class="menu-item" @click="emit('new-friends')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M16 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 0a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-3 0-6 1.5-6 4.5V20h9m7-7c-1 0-1.9.2-2.7.5M18 14v6m3-3h-6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        新朋友
        <span v-if="pendingFriendCount" class="item-badge">{{ pendingFriendCount }}</span>
      </button>
      <button class="menu-item" @click="emit('group-chat')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M17 21v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10v-2a4 4 0 0 1 3-3.87M16 3.13a4 4 0 0 1 0 7.75M19 8v6m3-3h-6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        发起群聊
      </button>
      <button class="menu-item" @click="close">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm14 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        联系人
        <span v-if="pendingFriendCount" class="item-badge">{{ pendingFriendCount }}</span>
      </button>
      <button class="menu-item" @click="emit('wallet')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M3 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2m-16 0v10a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3m-4-4h5v4h-5a2 2 0 0 1 0-4Z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        钱包
      </button>
      <div class="menu-divider"></div>
      <button class="menu-item danger" @click="emit('logout')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M16 17v-2H9v-2h7V9l4 4-4 4ZM14 2a2 2 0 0 1 2 2v2h-2V4H5v16h9v-2h2v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9Z"
          />
        </svg>
        登出
      </button>
    </div>
  </div>
</template>
