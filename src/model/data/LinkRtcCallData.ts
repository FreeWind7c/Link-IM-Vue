import { LinkData } from './LinkData'

/**
 * 通话记录消息数据，对应 MessageType.RTC_CALL_MESSAGE（1007）的 data 体。
 *
 * 一通电话结束后后端落一条通话记录消息，前端按 mediaType 区分语音/视频，
 * 按 status 渲染文案（未接通/已拒绝/已取消/通话时长）。
 *
 * 后端使用 TrtcCallStatusCode：
 *  0 = NO_ANSWER (未接通)
 *  1 = CANCEL (主动取消)
 *  2 = REJECT (被动拒绝)
 *  3 = CALL_ENDED (挂断，通话结束)
 */
export class LinkRtcCallData extends LinkData {
  /** 消息 ID */
  messageId = ''

  /** 会话 ID */
  chatId = ''

  /** 房间 ID */
  roomId = ''

  /**
   * 通话状态：
   * 0=未接通, 1=主动取消, 2=被动拒绝, 3=挂断通话结束
   */
  status = 0

  /** 媒体类型：1=语音通话 2=视频通话 */
  mediaType = 1

  /** 开始时间（毫秒时间戳） */
  startTime = 0

  /** 结束时间（毫秒时间戳） */
  endTime = 0
}
