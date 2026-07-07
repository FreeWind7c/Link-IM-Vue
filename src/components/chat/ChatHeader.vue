<script setup lang="ts">
import type { Conversation } from '@/entity'
import type { SocketStatus } from '@/tcp/client'
import ConvAvatar from './ConvAvatar.vue'

/**
 * 聊天区头部：对端信息 + 连接状态 + 「三个点」菜单。
 * 三个点点击后展开菜单：群聊显示「群信息」，单聊显示「个人信息」。
 */
defineProps<{
  conversation: Conversation
  connStatus: SocketStatus
  connText: string
  /** 头部菜单（三个点）是否展开 */
  showMenu: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle-menu'): void
  (e: 'group-info'): void
  (e: 'profile-info'): void
}>()
</script>

<template>
  <header class="chat-header">
    <div class="header-peer">
      <ConvAvatar
        :name="conversation.name"
        :avatar="conversation.avatar"
        :color="conversation.color"
        small
      />
      <div>
        <div class="peer-name">{{ conversation.name || '请选择会话' }}</div>
        <div class="peer-status">
          <span class="conn-indicator" :class="connStatus">
            <i class="conn-dot"></i>{{ connText }}
          </span>
        </div>
      </div>
    </div>

    <div class="header-actions">
      <button class="icon-btn" title="更多" @click="emit('toggle-menu')">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"
          />
        </svg>
      </button>

      <!-- 三个点下拉菜单 -->
      <div v-if="showMenu" class="header-menu">
        <button
          v-if="conversation.isGroup"
          class="menu-item"
          @click="emit('group-info')"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M17 21v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10v-2a4 4 0 0 1 3-3.87M16 3.13a4 4 0 0 1 0 7.75"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          群信息
        </button>
        <button v-else class="menu-item" @click="emit('profile-info')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-1a7 7 0 0 1 14 0v1"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          个人信息
        </button>
      </div>
    </div>
  </header>
</template>
