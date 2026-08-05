/**
 * 发红包请求参数，对应后端 LinkSendPacketDto。
 * password 传 MD5 后的十六进制串，与开通钱包时一致，不传明文。
 */
export interface LinkSendPacketDTO {
  /** 发送者 userId */
  sndId: string
  /**
   * 接收方 id：单聊为对方 userId（Conversation.id），群聊为该群会话的 chatId。
   * 注意群聊时它与下面的 chatId 同值——这是后端约定，不是笔误。
   */
  rcvId: string
  /** 会话记录 id（Conversation.chatId） */
  chatId: string
  /**
   * 业务唯一流水号，前端生成。
   * 后端据此幂等去重：网络重试/重复点击带同一个号只会真正扣一次款。
   */
  bizDetailId: string
  /** 红包总金额（元） */
  amount: number
  /** 红包类型，取值见 PacketType */
  type: number
  /** 红包个数：单聊固定 1，群聊拼手气为用户填写值 */
  count: number
  /** 支付密码的 MD5 */
  password: string
  /** 祝福语 */
  blessing: string
}

/** 红包类型 */
export const PacketType = {
  /** 单聊红包 */
  SINGLE: 1,
  /** 拼手气红包（群聊） */
  LUCKY: 2,
} as const
