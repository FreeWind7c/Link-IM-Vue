<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { avatarChar, colorOf, serializeEditor, MENTION_ALL_NAME } from '@/utils/chat'
import type { EditorPayload } from '@/utils/chat'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'

/**
 * 富文本输入框（contenteditable）：承载普通文字与 @ 原子块混排。
 *
 * - 打 @ 弹群成员浮层，按昵称子串过滤；选中插入不可分割原子节点
 *   <span contenteditable="false" data-uid="1001" data-name="张三">@张三</span>；
 * - @全体是特殊原子节点 data-uid="all"，仅 canMentionAll（群主/管理员）时候选可见；
 * - 原子块 contenteditable=false，光标不入内部，退格整块删除；
 * - 自身不持有业务文本状态：提交时由父级调 serialize() 把 DOM 转成发送契约。
 *
 * 事件：update:empty（空↔非空，驱动发送禁用）、send（Enter，浮层开时 Enter 选中而非发送）。
 * 暴露：serialize / clear / focus / insertText（表情插入到光标处）。
 */
const props = defineProps<{
  /** 群成员（@ 浮层候选）；单聊传空数组即不弹浮层 */
  members: LinkGroupMemberVO[]
  /** 是否可 @全体（群主/管理员）：false 时浮层不出「所有人」 */
  canMentionAll: boolean
  /** 会话不可聊天时禁用 */
  disabled?: boolean
  placeholder?: string
}>()

const emit = defineEmits<{
  (e: 'update:empty', empty: boolean): void
  (e: 'send'): void
}>()

const editorRef = ref<HTMLDivElement | null>(null)

// ---------- 浮层状态 ----------
const showPopover = ref(false)
const query = ref('') // @ 后已输入的查询串（不含 @）
const activeIndex = ref(0) // 键盘高亮项
// 记录触发浮层的 @ 在文本节点中的位置，供选中后精确删除 @ 及查询串
let triggerRange: { node: Text; atOffset: number } | null = null

/** @全体候选项（仅 canMentionAll 时出现在列表顶部） */
const allOption = { userId: 'all', nickname: MENTION_ALL_NAME }

/** 按昵称子串（不区分大小写）过滤后的候选列表；@全体固定置顶（若可见且匹配） */
const filtered = computed(() => {
  const kw = query.value.trim().toLowerCase()
  const list = props.members.filter(
    (m) => !kw || (m.nickname || m.userId).toLowerCase().includes(kw),
  )
  const withAll: Array<{ userId: string; nickname: string }> = []
  if (props.canMentionAll && (!kw || MENTION_ALL_NAME.includes(kw) || '所有人全体'.includes(kw))) {
    withAll.push(allOption)
  }
  return [...withAll, ...list]
})

// ---------- 空状态上报 ----------
function reportEmpty() {
  const el = editorRef.value
  const empty = !el || ((el.textContent ?? '').trim() === '' && !el.querySelector('[data-uid]'))
  emit('update:empty', !!empty)
}

// ---------- 光标 / 选区工具 ----------
function currentRange(): Range | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const r = sel.getRangeAt(0)
  // 仅接受落在编辑器内的选区
  if (editorRef.value && editorRef.value.contains(r.startContainer)) return r
  return null
}

/** 把光标移动到某节点之后 */
function placeCaretAfter(node: Node) {
  const sel = window.getSelection()
  if (!sel) return
  const r = document.createRange()
  r.setStartAfter(node)
  r.collapse(true)
  sel.removeAllRanges()
  sel.addRange(r)
}

// ---------- @ 触发检测 ----------
// 输入后检查光标左侧是否形成「@查询串」：@ 紧跟在行首/空白后，且 @ 到光标之间无空白。
function detectMention() {
  const r = currentRange()
  if (!r || r.startContainer.nodeType !== Node.TEXT_NODE) {
    closePopover()
    return
  }
  const textNode = r.startContainer as Text
  const offset = r.startOffset
  const before = (textNode.textContent ?? '').slice(0, offset)
  // 找最后一个 @
  const atIdx = before.lastIndexOf('@')
  if (atIdx === -1) {
    closePopover()
    return
  }
  // @ 前必须是行首或空白（避免邮箱等误触发）
  const prevChar = atIdx > 0 ? before[atIdx - 1] : ''
  if (prevChar && !/\s/.test(prevChar)) {
    closePopover()
    return
  }
  const q = before.slice(atIdx + 1)
  // 查询串中出现空白 → 视为已结束，关闭
  if (/\s/.test(q)) {
    closePopover()
    return
  }
  triggerRange = { node: textNode, atOffset: atIdx }
  query.value = q
  activeIndex.value = 0
  showPopover.value = true
}

function closePopover() {
  showPopover.value = false
  query.value = ''
  triggerRange = null
}

// ---------- 插入原子块 ----------
function selectMember(item: { userId: string; nickname: string }) {
  const el = editorRef.value
  if (!el || !triggerRange) {
    closePopover()
    return
  }
  const { node, atOffset } = triggerRange
  // 删除 @ 及其后的查询串（从 @ 到当前光标）
  const r = currentRange()
  const endOffset = r && r.startContainer === node ? r.startOffset : atOffset + 1 + query.value.length
  const range = document.createRange()
  range.setStart(node, atOffset)
  range.setEnd(node, Math.min(endOffset, (node.textContent ?? '').length))
  range.deleteContents()

  // 构建不可分割原子块
  const chip = document.createElement('span')
  chip.setAttribute('contenteditable', 'false')
  chip.setAttribute('data-uid', item.userId)
  chip.setAttribute('data-name', item.nickname)
  chip.className = 'mention-chip'
  chip.textContent = `@${item.nickname}`

  // 原子块后补一个空格文本，避免光标粘连、便于继续输入
  const space = document.createTextNode(' ')
  range.insertNode(space)
  range.insertNode(chip)
  placeCaretAfter(space)

  closePopover()
  reportEmpty()
}

// ---------- 键盘 ----------
function onKeydown(e: KeyboardEvent) {
  if (showPopover.value && filtered.value.length) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      activeIndex.value = (activeIndex.value + 1) % filtered.value.length
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      activeIndex.value = (activeIndex.value - 1 + filtered.value.length) % filtered.value.length
      return
    }
    if (e.key === 'Enter') {
      // 浮层开着：Enter 选中当前项，而非发送
      e.preventDefault()
      const item = filtered.value[activeIndex.value]
      if (item) selectMember(item)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      closePopover()
      return
    }
  }

  // 退格：光标紧邻原子块时整块删除（原子块本身 contenteditable=false，但要防止残留）
  if (e.key === 'Backspace') {
    const r = currentRange()
    if (r && r.collapsed) {
      const prev = nodeBeforeCaret(r)
      if (prev && prev.nodeType === Node.ELEMENT_NODE && (prev as HTMLElement).hasAttribute('data-uid')) {
        e.preventDefault()
        prev.parentNode?.removeChild(prev)
        reportEmpty()
        return
      }
    }
  }

  // Enter 发送，Shift+Enter 换行
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    emit('send')
  }
}

/** 取光标正前方的节点（用于退格判断是否紧邻原子块） */
function nodeBeforeCaret(r: Range): Node | null {
  const { startContainer, startOffset } = r
  if (startContainer.nodeType === Node.TEXT_NODE) {
    // 文本节点内且不在最前 → 前面是文本字符，不是原子块
    if (startOffset > 0) return null
    return startContainer.previousSibling
  }
  // 元素容器：取第 startOffset-1 个子节点
  if (startOffset > 0) return startContainer.childNodes[startOffset - 1] ?? null
  return null
}

function onInput() {
  detectMention()
  reportEmpty()
}

// 粘贴统一转纯文本，避免带入外部富文本 / 破坏原子块结构
function onPaste(e: ClipboardEvent) {
  e.preventDefault()
  const text = e.clipboardData?.getData('text/plain') ?? ''
  if (!text) return
  const r = currentRange()
  if (!r) return
  r.deleteContents()
  const node = document.createTextNode(text)
  r.insertNode(node)
  placeCaretAfter(node)
  detectMention()
  reportEmpty()
}

// ---------- 对外暴露 ----------
function serialize(): EditorPayload {
  const el = editorRef.value
  if (!el) return { content: '', mentions: [], mentionAll: false }
  return serializeEditor(el)
}

function clear() {
  if (editorRef.value) editorRef.value.innerHTML = ''
  closePopover()
  reportEmpty()
}

function focus() {
  editorRef.value?.focus()
}

/** 在光标处插入纯文本（表情面板用）；无有效光标时追加到末尾 */
function insertText(str: string) {
  const el = editorRef.value
  if (!el) return
  el.focus()
  let r = currentRange()
  if (!r) {
    // 光标不在编辑器内：把光标放到末尾
    r = document.createRange()
    r.selectNodeContents(el)
    r.collapse(false)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(r)
  }
  r.deleteContents()
  const node = document.createTextNode(str)
  r.insertNode(node)
  placeCaretAfter(node)
  reportEmpty()
}

defineExpose({ serialize, clear, focus, insertText })

// 点击浮层外关闭
function onDocClick(e: MouseEvent) {
  const el = editorRef.value
  if (!el) return
  const target = e.target as Node
  if (!el.parentElement?.contains(target)) closePopover()
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  reportEmpty()
})
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))
</script>

<template>
  <div class="mention-input-wrap">
    <!-- @ 成员浮层 -->
    <div v-if="showPopover && filtered.length" class="mention-popover">
      <ul class="mention-popover-list">
        <li
          v-for="(item, i) in filtered"
          :key="item.userId"
          class="mention-popover-item"
          :class="{ active: i === activeIndex, all: item.userId === 'all' }"
          @mousedown.prevent="selectMember(item)"
          @mouseenter="activeIndex = i"
        >
          <span
            v-if="item.userId === 'all'"
            class="mention-popover-avatar all"
          >@</span>
          <span
            v-else
            class="mention-popover-avatar"
            :style="{ background: colorOf(item.userId) }"
          >{{ avatarChar(item.nickname) }}</span>
          <span class="mention-popover-name">{{ item.nickname || item.userId }}</span>
        </li>
      </ul>
    </div>

    <div
      ref="editorRef"
      class="mention-input"
      :class="{ disabled }"
      :contenteditable="!disabled"
      role="textbox"
      :data-placeholder="placeholder || '输入消息，Enter 发送，Shift+Enter 换行'"
      @input="onInput"
      @keydown="onKeydown"
      @paste="onPaste"
    ></div>
  </div>
</template>
