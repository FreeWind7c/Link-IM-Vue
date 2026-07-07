<script setup lang="ts">
/**
 * 聊天页。
 *
 * 业务逻辑全部下沉到 useChatController（响应式状态 + 收发/会话/好友/连接处理 +
 * WebSocket 事件处理器接入）；本组件只负责把控制器返回的状态/方法绑定到各展示组件，
 * 自身不含业务逻辑。样式统一引入 @/assets/chat.css（拆分子组件后 scoped 失效，故全局化）。
 */
import { useChatController } from '@/composables/useChatController'
import ChatSidebar from '@/components/chat/ChatSidebar.vue'
import ChatHeader from '@/components/chat/ChatHeader.vue'
import ChatEmpty from '@/components/chat/ChatEmpty.vue'
import MessageList from '@/components/chat/MessageList.vue'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import AddFriendModal from '@/components/chat/AddFriendModal.vue'
import NewFriendsModal from '@/components/chat/NewFriendsModal.vue'
import GroupChatModal from '@/components/chat/GroupChatModal.vue'
import GroupInfoDrawer from '@/components/chat/GroupInfoDrawer.vue'
import InviteMemberModal from '@/components/chat/InviteMemberModal.vue'
import MemberPickModal from '@/components/chat/MemberPickModal.vue'
import MyProfileModal from '@/components/chat/MyProfileModal.vue'
import '@/assets/chat.css'

const c = useChatController()

// MessageList 把它的滚动容器根元素回传，交给控制器的 messageListRef（用于滚动到底）
function onSetListEl(el: HTMLElement | null) {
  c.messageListRef.value = el
}
</script>

<template>
  <div class="chat-layout">
    <!-- 左侧栏 -->
    <ChatSidebar
      :current-user="c.currentUser"
      :show-user-menu="c.showUserMenu.value"
      :pending-friend-count="c.pendingFriendCount.value"
      :search="c.search.value"
      :conversations="c.filteredConversations.value"
      :active-id="c.activeId.value"
      :loading-chats="c.loadingChats.value"
      @update:show-user-menu="c.showUserMenu.value = $event"
      @update:search="c.search.value = $event"
      @add-friend="c.onAddFriend"
      @new-friends="c.openNewFriends"
      @group-chat="c.openGroupChat"
      @logout="c.onLogout"
      @select="c.selectConversation"
      @avatar-click="c.openMyProfile"
    />

    <!-- 主聊天区 -->
    <section class="main">
      <!-- 未选中会话：空状态占位 -->
      <ChatEmpty v-if="!c.hasActiveConversation.value" />

      <!-- 已选中会话：正常聊天界面 -->
      <template v-else>
        <ChatHeader
          :conversation="c.activeConversation.value"
          :conn-status="c.connStatus.value"
          :conn-text="c.connText.value"
          :show-menu="c.showHeaderMenu.value"
          @toggle-menu="c.toggleHeaderMenu"
          @group-info="c.openGroupInfo"
          @profile-info="c.openProfileInfo"
        />

        <MessageList
          :conversation="c.activeConversation.value"
          :me-avatar="c.currentUser.avatar"
          :typing="!!c.typingMap[c.activeConversation.value.id]"
          :resolve-name="(uid) => c.memberNameOf(c.activeConversation.value.id, uid)"
          :highlight-msg-id="c.highlightMsgId.value"
          @set-list-el="onSetListEl"
          @mention-click="c.onMentionClick"
          @reply="c.startReply"
          @quote-click="(msg) => msg.quote && c.jumpToQuote(msg.quote)"
        />

        <!-- @我 浮动跳转按钮：有未读 @我 时出现，点击依次跳转，点完自动消失 -->
        <Transition name="at-jump">
          <button v-if="c.showAtJump.value" class="at-jump-btn" @click="c.jumpNextAt">
            <span class="at-jump-icon">@</span>
            <span>有人@我</span>
          </button>
        </Transition>


        <ChatComposer
          :ref="(el) => (c.composerRef.value = el as any)"
          :show-emoji="c.showEmoji.value"
          :emojis="c.emojis"
          :pending-images="c.pendingImages.value"
          :send-disabled="c.sendDisabled.value"
          :members="c.mentionMembers.value"
          :can-mention-all="c.canMentionAll.value"
          :disabled="c.composerDisabled.value"
          :reply-target="c.replyTarget.value"
          @update:show-emoji="c.showEmoji.value = $event"
          @update:empty="c.composerEmpty.value = $event"
          @trigger-image="c.triggerImage"
          @trigger-video="c.triggerVideo"
          @trigger-file="c.triggerFile"
          @remove-pending="c.removePendingImage"
          @cancel-reply="c.cancelReply"
          @send="c.sendMessage"
        >
          <template #file-inputs>
            <input :ref="(el) => (c.imageInputRef.value = el as HTMLInputElement | null)" type="file" accept="image/*" hidden @change="c.onImagePicked" />
            <input :ref="(el) => (c.videoInputRef.value = el as HTMLInputElement | null)" type="file" accept="video/*" hidden @change="c.onVideoPicked" />
            <input :ref="(el) => (c.fileInputRef.value = el as HTMLInputElement | null)" type="file" hidden @change="c.onFilePicked" />
          </template>
        </ChatComposer>
      </template>
    </section>

    <!-- 添加好友弹窗 -->
    <AddFriendModal
      :open="c.showAddFriend.value"
      :keyword="c.searchKeyword.value"
      :searching="c.searching.value"
      :searched="c.searched.value"
      :result="c.searchResult.value"
      @update:open="c.showAddFriend.value = $event"
      @update:keyword="c.searchKeyword.value = $event"
      @search="c.doSearchUser"
      @add="c.addFriend"
      @close="c.closeAddFriend"
    />

    <!-- 新朋友弹窗 -->
    <NewFriendsModal
      :open="c.showNewFriends.value"
      :requests="c.friendRequests"
      @update:open="c.showNewFriends.value = $event"
      @accept="c.acceptFriend"
      @reject="c.rejectFriend"
      @close="c.closeNewFriends"
    />

    <!-- 发起群聊弹窗 -->
    <GroupChatModal
      :open="c.showGroupChat.value"
      :friends="c.groupCandidates.value"
      :selected-indexes="c.groupSelectedIndexes.value"
      :creating="c.creatingGroup.value"
      @update:open="c.showGroupChat.value = $event"
      @toggle="c.toggleGroupMember"
      @create="c.createGroupChat"
      @close="c.closeGroupChat"
    />

    <!-- 群信息抽屉（群成员展示，从右侧滑出） -->
    <GroupInfoDrawer
      :open="c.showGroupInfo.value"
      :members="c.groupMembers.value"
      :loading="c.loadingMembers.value"
      :can-manage="c.canManageMembers.value"
      :is-creator="c.isCreator.value"
      @update:open="c.showGroupInfo.value = $event"
      @close="c.closeGroupInfo"
      @invite="c.inviteGroupMember"
      @remove="c.removeGroupMember"
      @set-admin="c.setGroupAdmin"
    />

    <!-- 邀请成员进群弹窗 -->
    <InviteMemberModal
      :open="c.showInviteMember.value"
      :friends="c.inviteCandidates.value"
      :selected-indexes="c.inviteSelectedIndexes.value"
      :inviting="c.inviting.value"
      @update:open="c.showInviteMember.value = $event"
      @toggle="c.toggleInviteMember"
      @confirm="c.confirmInviteMembers"
      @close="c.closeInviteMember"
    />

    <!-- 移除群成员弹窗 -->
    <MemberPickModal
      :open="c.showRemoveMember.value"
      title="移除成员"
      confirm-text="确认移除"
      empty-text="没有可移除的成员"
      :members="c.removableMembers.value"
      :selected-ids="c.removeSelectedIds.value"
      :busy="c.removing.value"
      @update:open="c.showRemoveMember.value = $event"
      @toggle="c.toggleRemoveMember"
      @confirm="c.confirmRemoveMembers"
      @close="c.closeRemoveMember"
    />

    <!-- 设为管理员弹窗 -->
    <MemberPickModal
      :open="c.showSetAdmin.value"
      title="设为管理员"
      confirm-text="确认设置"
      empty-text="没有可设为管理员的成员"
      :members="c.adminCandidates.value"
      :selected-ids="c.adminSelectedIds.value"
      :busy="c.settingAdmin.value"
      @update:open="c.showSetAdmin.value = $event"
      @toggle="c.toggleSetAdmin"
      @confirm="c.confirmSetAdmins"
      @close="c.closeSetAdmin"
    />

    <!-- 我的个人信息弹窗（点击侧栏头像） -->
    <MyProfileModal
      :open="c.showMyProfile.value"
      :name="c.currentUser.name"
      :avatar-url="c.currentUser.avatarUrl"
      :user-no="c.currentUser.userNo"
      @update:open="c.showMyProfile.value = $event"
      @close="c.closeMyProfile"
      @copy="c.copyUserNo"
    />
  </div>
</template>
