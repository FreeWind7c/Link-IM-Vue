/**
 * 聊天相关纯函数统一出口。
 */
export { colorOf, avatarChar } from './avatar'
export { nowTime, formatTime } from './time'
export {
  genMessageId,
  nextMsgId,
  sortMessagesBySeq,
  summaryOf,
  kindOfType,
  normalizeData,
  extractText,
  extractImage,
  extractVideo,
  extractNotice,
  extractQuote,
  isQuotableType,
  noticeLinesOf,
  noticeSummaryOf,
  readImageSize,
} from './message'
export { unreadOf, toUiMessage, voToStored, voToSession, mergeServerSession, mergeAtList } from './mapper'
export {
  MENTION_ALL_NAME,
  parseMentionContent,
  renderMentionText,
  extractMentions,
  serializeEditor,
} from './mention'
export type { MentionSegment, MentionResolveOpts, EditorPayload } from './mention'
