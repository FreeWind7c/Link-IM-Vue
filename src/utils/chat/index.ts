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
  extractRtcCall,
  extractRedPack,
  redPackStatusText,
  redPackSummaryOf,
  redPackSummaryOfRaw,
  isRedPackOngoing,
  isRedPackGrabbedBy,
  canGrabRedPack,
  formatCallDuration,
  rtcMediaLabel,
  rtcTextOf,
  rtcSummaryOf,
  rtcSummaryOfRaw,
  isQuotableType,
  noticeLinesOf,
  noticeSummaryOf,
  readImageSize,
  NOTICE_DEFAULT,
  NOTICE_JOIN,
  NOTICE_REMOVE,
  NOTICE_CREATE_GROUP,
} from './message'
export { extractSystem, extractGrabRedPacket, systemTextOf, systemSummaryOfRaw } from './system'
export type { SystemRenderOpts, GrabRedPacketRef } from './system'
export { unreadOf, toUiMessage, voToStored, voToSession, mergeServerSession, mergeAtList } from './mapper'
export {
  MENTION_ALL_NAME,
  parseMentionContent,
  renderMentionText,
  extractMentions,
  serializeEditor,
} from './mention'
export type { MentionSegment, MentionResolveOpts, EditorPayload } from './mention'
