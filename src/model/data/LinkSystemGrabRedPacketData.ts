import { LinkSystemData } from './LinkSystemData'
import { SystemActionKeys } from '@/enum/SystemActionKeys'

/**
 * 抢红包系统消息数据，对应后端 com.link.im.model.data.system.SystemGrabRedPacketData。
 *
 * action 恒为 GRAB_RED_PACKET。文案按「当前用户视角」由 sndId / claimantId 决定：
 * 我是发送者 →「{icon} {领取者}领取了我的红包」；
 * 我是领取者 →「{icon} 我领取了{发送者}的红包」；
 * 旁观者     →「{icon} {领取者}领取了{发送者}的红包」。
 */
export class LinkSystemGrabRedPacketData extends LinkSystemData {
  /** 红包发送者 id */
  sndId = ''
  /**
   * 被领取的那条**红包消息**的后端 id（AbstractMessage.id，即气泡的 backendId）。
   * 注意不是红包 id（RedPackData.id）——它是用来在本地定位红包气泡的键，
   * 收到本条系统消息后据此把 claimantId 并进那条消息的 claimantIds。
   */
  packetMessageId = ''
  /** 红包领取者 id */
  claimantId = ''
  /** 文案前缀图标（后端下发，默认 🧧） */
  icon = '🧧'

  constructor() {
    super()
    this.action = SystemActionKeys.GRAB_RED_PACKET
  }
}
