<script setup lang="ts">
import { Drawer } from 'ant-design-vue'
import { avatarChar, colorOf } from '@/utils/chat'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'
import { GroupMemberRole } from '@/model/entity/LinkGroupMemberVO'

/**
 * 群信息抽屉：从右侧滑出，以网格展示群成员（类似微信，默认 4×4），
 * 末尾预留「+」（邀请成员进群）与「-」（移除群成员，仅群主/管理员可见）两个操作格。
 *
 * 显隐用 v-model:open；成员列表与是否可管理（canManage）由父级传入。
 * 邀请/移除目前仅向父级 emit 事件（具体接口后续接入）。
 */
defineProps<{
  open: boolean
  members: LinkGroupMemberVO[]
  loading: boolean
  /** 当前用户是否为群主/管理员（决定「-」移除是否可见） */
  canManage: boolean
  /** 当前用户是否为群主（决定「设为管理员」是否可见） */
  isCreator: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'close'): void
  (e: 'invite'): void
  (e: 'remove'): void
  (e: 'set-admin'): void
}>()
</script>

<template>
  <Drawer
    :open="open"
    title="群信息"
    placement="right"
    :width="360"
    @update:open="emit('update:open', $event)"
    @close="emit('close')"
  >
    <div class="group-info">
      <div v-if="loading && !members.length" class="group-info-loading">加载中…</div>

      <div v-else class="member-grid">
        <!-- 成员 -->
        <div v-for="m in members" :key="m.userId" class="member-cell">
          <div class="member-avatar" :style="{ background: colorOf(m.userId) }">
            {{ avatarChar(m.nickname) }}
          </div>
          <div class="member-name">{{ m.nickname || m.userId }}</div>
          <span
            v-if="m.role === GroupMemberRole.CREATOR"
            class="member-role creator"
          >群主</span>
          <span
            v-else-if="m.role === GroupMemberRole.ADMINISTRATOR"
            class="member-role admin"
          >管理员</span>
        </div>

        <!-- 邀请成员进群 -->
        <div class="member-cell">
          <button class="member-op add" title="邀请成员" @click="emit('invite')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 5v14M5 12h14"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
          </button>
          <div class="member-name muted">邀请</div>
        </div>

        <!-- 移除群成员（仅群主/管理员可见） -->
        <div v-if="canManage" class="member-cell">
          <button class="member-op remove" title="移除成员" @click="emit('remove')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </button>
          <div class="member-name muted">移除</div>
        </div>

        <!-- 设为管理员（仅群主可见） -->
        <div v-if="isCreator" class="member-cell">
          <button class="member-op admin-op" title="设为管理员" @click="emit('set-admin')">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M3 7l4 4 5-6 5 6 4-4v10H3V7Z"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
              />
            </svg>
          </button>
          <div class="member-name muted">管理员</div>
        </div>
      </div>
    </div>
  </Drawer>
</template>
