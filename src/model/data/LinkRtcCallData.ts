import { LinkData } from './LinkData'

/**
 * 通话记录消息数据，对应 MessageType.RTC_CALL_MESSAGE（1007）的 data 体。
 *
 * 一通电话结束后后端落一条通话记录消息，前端按 mediaType 区分语音/视频，
 * 按 status 渲染文案（未接通/已拒绝/已取消/未接听/通话时长），挂断（status=2）时
 * 用 endTime - startTime 计算通话时长。
 */
export class LinkRtcCallData extends LinkData {
  /** 媒体类型：0=语音通话 1=视频通话，见 RtcMediaType */
  mediaType = 0

  /** 通话状态：0=未接通 1=已接通 2=挂断 3=拒绝 4=已取消 5=未接听，见 RtcCallStatus */
  status = 0

  /** 接通时间（毫秒时间戳），未接通时可能为 0/空 */
  startTime = 0

  /** 结束时间（毫秒时间戳），未结束时可能为 0/空 */
  endTime = 0
}
