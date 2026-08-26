<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { message } from 'ant-design-vue'
import { getFriendRequests, approveFriend, rejectFriend, getMyFriends, type LinkFriendRequestVO, type LinkFriendInfoVO } from '@/api/friend'
import { userStore } from '@/store/user'

/**
 * 通讯录视图：新的朋友折叠项 + 我的好友折叠项
 */
defineProps<{
  pendingFriendCount: number
}>()

const emit = defineEmits<{
  (e: 'new-friends'): void
  (e: 'mark-processed', friendId: string, status: 'accepted' | 'rejected'): void
  (e: 'select-request', request: LinkFriendRequestVO): void
  (e: 'select-friend', friend: LinkFriendInfoVO): void
}>()

const store = userStore()

// 搜索
const search = ref('')

// 折叠状态：默认都收起
const newFriendsExpanded = ref(false)
const myFriendsExpanded = ref(false)

// 新朋友列表数据
const newFriendsList = ref<LinkFriendRequestVO[]>([])
const loadingNewFriends = ref(false)
const newFriendsHasMore = ref(false)
const newFriendsNextCursor = ref<string>()
const newFriendsLoaded = ref(false) // 是否已加载过

// 我的好友列表数据
const myFriendsList = ref<LinkFriendInfoVO[]>([])
const loadingMyFriends = ref(false)
const myFriendsHasMore = ref(false)
const myFriendsNextCursor = ref<string>()
const myFriendsLoaded = ref(false) // 是否已加载过

// 选中状态
const selectedRequestId = ref<string>()
const selectedFriendId = ref<string>()

// 处理中的请求ID（防止重复点击）
const processingIds = ref<Set<string>>(new Set())

// 获取好友请求列表
async function loadFriendRequests() {
  if (loadingNewFriends.value) return

  loadingNewFriends.value = true
  try {
    const res = await getFriendRequests({
      userId: store.userId,
      page: {
        cursor: newFriendsNextCursor.value,
        limit: 20
      }
    })

    if (res.data.code === 200 && res.data.data) {
      // friendNo 是账号编号，后端可能缺字段，统一归一化成字符串再存，避免模板里出现 undefined
      newFriendsList.value = res.data.data.list.map((item) => ({
        ...item,
        friendNo: item.friendNo ?? ''
      }))
      newFriendsHasMore.value = res.data.data.hasMore
      newFriendsNextCursor.value = res.data.data.nextCursor
      newFriendsLoaded.value = true
    }
  } catch (error) {
    console.error('获取好友请求失败:', error)
  } finally {
    loadingNewFriends.value = false
  }
}

// 获取我的好友列表
async function loadMyFriends() {
  if (loadingMyFriends.value) return

  loadingMyFriends.value = true
  try {
    const res = await getMyFriends({
      userId: store.userId,
      page: {
        cursor: myFriendsNextCursor.value,
        limit: 20
      }
    })

    if (res.data.code === 200 && res.data.data) {
      // userNo 是账号编号，后端可能缺字段，统一归一化成字符串再存，避免模板里出现 undefined
      myFriendsList.value = res.data.data.list.map((item) => ({
        ...item,
        userNo: item.userNo ?? ''
      }))
      myFriendsHasMore.value = res.data.data.hasMore
      myFriendsNextCursor.value = res.data.data.nextCursor
      myFriendsLoaded.value = true
    }
  } catch (error) {
    console.error('获取好友列表失败:', error)
  } finally {
    loadingMyFriends.value = false
  }
}

// 切换新朋友展开状态
function toggleNewFriends() {
  newFriendsExpanded.value = !newFriendsExpanded.value
  // 首次展开时加载数据
  if (newFriendsExpanded.value && !newFriendsLoaded.value) {
    loadFriendRequests()
  }
}

// 切换我的好友展开状态
function toggleMyFriends() {
  myFriendsExpanded.value = !myFriendsExpanded.value
  // 首次展开时加载数据
  if (myFriendsExpanded.value && !myFriendsLoaded.value) {
    loadMyFriends()
  }
}

// 同意好友申请
async function handleApprove(friend: LinkFriendRequestVO) {
  if (processingIds.value.has(friend.id)) return

  processingIds.value.add(friend.id)
  try {
    const res = await approveFriend({
      id: friend.id,
      userId: store.userId,
      friendId: friend.friendId
    })

    if (res.data.code === 200) {
      // 更新本地状态
      friend.status = 1
      message.success('已同意好友申请')
      // 通知父组件更新 friendRequests 数组
      emit('mark-processed', friend.friendId, 'accepted')
      // 刷新我的好友列表（如果已加载）
      if (myFriendsLoaded.value) {
        myFriendsNextCursor.value = undefined
        loadMyFriends()
      }
    } else {
      message.error(res.data.msg || '同意失败')
    }
  } catch (error) {
    console.error('同意好友失败:', error)
    message.error('操作失败，请重试')
  } finally {
    processingIds.value.delete(friend.id)
  }
}

// 拒绝好友申请
async function handleReject(friend: LinkFriendRequestVO) {
  if (processingIds.value.has(friend.id)) return

  processingIds.value.add(friend.id)
  try {
    const res = await rejectFriend({
      id: friend.id,
      userId: store.userId,
      friendId: friend.friendId
    })

    if (res.data.code === 200) {
      // 更新本地状态
      friend.status = 2
      message.success('已拒绝好友申请')
      // 通知父组件更新 friendRequests 数组
      emit('mark-processed', friend.friendId, 'rejected')
    } else {
      message.error(res.data.msg || '拒绝失败')
    }
  } catch (error) {
    console.error('拒绝好友失败:', error)
    message.error('操作失败，请重试')
  } finally {
    processingIds.value.delete(friend.id)
  }
}

// 状态文本映射
function getStatusText(status: number): string {
  switch (status) {
    case 0: return '待处理'
    case 1: return '已添加'
    case 2: return '已拒绝'
    default: return ''
  }
}

// 来源文本映射
function getSourceText(source: number): string {
  switch (source) {
    case 1: return 'ID添加'
    case 2: return '账号名添加'
    case 3: return '二维码添加'
    case 4: return '二维码添加'
    case 5: return '群聊添加'
    default: return '其他来源'
  }
}

// 获取显示名称（优先显示备注）
function getDisplayName(friend: LinkFriendInfoVO): string {
  return friend.remark || friend.nickname
}

// 选中好友申请
function selectRequest(request: LinkFriendRequestVO) {
  selectedRequestId.value = request.friendId
  selectedFriendId.value = undefined
  emit('select-request', request)
}

// 选中好友
function selectFriend(friend: LinkFriendInfoVO) {
  selectedFriendId.value = friend.userId
  selectedRequestId.value = undefined
  emit('select-friend', friend)
}
</script>

<template>
  <div class="contacts-view">
    <!-- 顶部搜索框 - 与会话栏搜索框一致 -->
    <div class="search">
      <svg viewBox="0 0 24 24" class="search-icon" aria-hidden="true">
        <path
          d="M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 5 1.5-1.5-5-5Zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14Z"
        />
      </svg>
      <input
        :value="search"
        type="text"
        placeholder="搜索"
        @input="search = ($event.target as HTMLInputElement).value"
      />
    </div>

    <!-- 可滚动区：搜索框固定在上方，两个折叠项在这里滚动 -->
    <div class="contacts-scroll">
    <!-- 新的朋友折叠项 -->
    <div class="contacts-section">
      <div class="section-header" @click="toggleNewFriends">
        <svg class="expand-icon" :class="{ expanded: newFriendsExpanded }" viewBox="0 0 24 24" fill="currentColor">
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span class="section-title">新朋友</span>
        <span v-if="pendingFriendCount > 0" class="section-badge">{{ pendingFriendCount }}</span>
      </div>

      <!-- 新朋友列表 -->
      <div v-if="newFriendsExpanded" class="section-content-wrapper">
        <div class="section-content">
          <div v-if="loadingNewFriends && newFriendsList.length === 0" class="loading-placeholder">
            加载中...
          </div>
          <div v-else-if="newFriendsList.length === 0" class="empty-placeholder">
            暂无新朋友
          </div>
          <div v-else>
            <div
              v-for="friend in newFriendsList"
              :key="friend.friendId"
              class="friend-item"
              :class="{ active: selectedRequestId === friend.friendId }"
              @click="selectRequest(friend)"
            >
              <div class="friend-avatar" :style="{backgroundColor: friend.friendAvatar ? '' : '#5584fb'}">
                <img v-if="friend.friendAvatar" :src="friend.friendAvatar" :alt="friend.friendName" />
                <span v-else>{{ friend.friendName.charAt(0) }}</span>
              </div>
              <div class="friend-info">
                <div class="friend-name">{{ friend.friendName }}</div>
                <div class="friend-message">{{ getSourceText(friend.source) }}</div>
              </div>
              <!-- 待处理：显示同意/拒绝按钮 -->
              <div v-if="friend.status === 0" class="friend-actions" @click.stop>
                <button
                  class="btn-approve"
                  :disabled="processingIds.has(friend.id)"
                  @click="handleApprove(friend)"
                >
                  同意
                </button>
                <button
                  class="btn-reject"
                  :disabled="processingIds.has(friend.id)"
                  @click="handleReject(friend)"
                >
                  拒绝
                </button>
              </div>
              <!-- 已处理：显示状态文本 -->
              <div v-else class="friend-status">{{ getStatusText(friend.status) }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 我的好友折叠项 -->
    <div class="contacts-section contacts-section-last">
      <div class="section-header" @click="toggleMyFriends">
        <svg class="expand-icon" :class="{ expanded: myFriendsExpanded }" viewBox="0 0 24 24" fill="currentColor">
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span class="section-title">我的好友</span>
        <span v-if="myFriendsList.length > 0" class="section-count">{{ myFriendsList.length }}</span>
      </div>

      <!-- 好友列表 -->
      <div v-if="myFriendsExpanded" class="section-content-wrapper">
        <div class="section-content">
          <div v-if="loadingMyFriends && myFriendsList.length === 0" class="loading-placeholder">
            加载中...
          </div>
          <div v-else-if="myFriendsList.length === 0" class="empty-placeholder">
            暂无好友
          </div>
          <div v-else>
            <div
              v-for="friend in myFriendsList"
              :key="friend.userId"
              class="friend-item"
              :class="{ active: selectedFriendId === friend.userId }"
              @click="selectFriend(friend)"
            >
              <div class="friend-avatar" :style="{backgroundColor: friend.avatar ? '' : '#5584fb'}">
                <img v-if="friend.avatar" :src="friend.avatar" :alt="getDisplayName(friend)" />
                <span v-else>{{ getDisplayName(friend).charAt(0) }}</span>
              </div>
              <div class="friend-info">
                <div class="friend-name">{{ getDisplayName(friend) }}</div>
                <div v-if="friend.remark && friend.nickname !== friend.remark" class="friend-message">
                  昵称：{{ friend.nickname }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </div>
  </div>
</template>

<style scoped>
.contacts-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg-primary);
  border-right: 1px solid rgba(0, 0, 0, 0.06);
  /* 自身不滚动，滚动交给 .contacts-scroll，搜索框才能固定在顶部 */
  overflow: hidden;
}

/* 搜索框固定：不参与滚动、不被压缩 */
.contacts-view > .search {
  flex-shrink: 0;
}

/* 折叠项滚动区：占满剩余高度，内容超出时只有这里滚动 */
.contacts-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  /* Firefox */
  scrollbar-width: thin;
  scrollbar-color: rgba(0, 0, 0, 0.18) transparent;
}

/* 细滚动条：默认淡，hover 到列表时加深，拖动时最深 */
.contacts-scroll::-webkit-scrollbar {
  width: 6px;
}

.contacts-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.contacts-scroll::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.12);
  border-radius: 3px;
  transition: background 0.2s;
}

.contacts-scroll:hover::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.22);
}

.contacts-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(0, 0, 0, 0.35);
}

/* 深色主题下反过来用白色，否则黑色滑块在深底上看不见 */
[data-theme='dark'] .contacts-scroll {
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}

[data-theme='dark'] .contacts-scroll::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.14);
}

[data-theme='dark'] .contacts-scroll:hover::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.24);
}

[data-theme='dark'] .contacts-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.38);
}

.contacts-section {
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  flex-shrink: 0;
}

.contacts-section-last {
  border-bottom: none;
}

.section-header {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  cursor: pointer;
  transition: background 0.2s;
  gap: 8px;
}

.section-header:hover {
  background: var(--bg-hover);
}

.expand-icon {
  width: 16px;
  height: 16px;
  color: var(--text-tertiary);
  transition: transform 0.2s;
}

.expand-icon.expanded {
  transform: rotate(90deg);
}

.section-title {
  font-size: 14px;
  color: var(--text-primary);

}

.section-badge {
  margin-left: 8px;
  min-width: 18px;
  height: 18px;
  padding: 0 6px;
  background: #ff4d4f;
  color: #fff;
  font-size: 12px;
  border-radius: 9px;

  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.section-count {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-tertiary);
  font-weight: normal;
}

.section-content-wrapper {
  overflow: visible;
}

.section-content {
  padding: 0;
}

.friend-item {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  cursor: pointer;
  transition: background 0.2s;
  gap: 12px;
  box-sizing: border-box;
}

.friend-item:last-child {
  border-bottom: none;
}

.friend-item:hover {
  background: var(--bg-hover);
}

.friend-item.active {
  background: var(--bg-active);
}

.friend-avatar {
  width: 40px;
  height: 40px;
  border-radius: 15%;

  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;

  font-size: 16px;
  flex-shrink: 0;
  overflow: hidden;
}

.friend-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.friend-info {
  flex: 1;
  min-width: 0;
}

.friend-name {
  font-size: 14px;
  color: var(--text-primary);

  margin-bottom: 4px;

}

.friend-message {
  font-size: 12px;
  color: var(--text-tertiary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.friend-status {
  font-size: 12px;
  color: var(--text-tertiary);
  flex-shrink: 0;
}

.friend-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.btn-approve,
.btn-reject {
  padding: 1px 10px;
  border: none;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-approve {
  background: #3e70ef;
  color: #fff;
}

.btn-approve:hover:not(:disabled) {
  background: #2e5fd9;
}

.btn-reject {
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid rgba(0, 0, 0, 0.1);
}

.btn-reject:hover:not(:disabled) {
  background: rgba(0, 0, 0, 0.04);
}

.btn-approve:disabled,
.btn-reject:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.empty-placeholder {
  padding: 40px 20px;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 14px;
}

.loading-placeholder {
  padding: 40px 20px;
  text-align: center;
  color: var(--text-tertiary);
  font-size: 14px;
}
</style>
