import type { Pager } from '@/model/common/Pager'
import type { WalletFlow } from './WalletFlow'

/**
 * 我的钱包信息，对应后端 LinkMyselfWalletInfoVo。
 * balance 是 BigDecimal，序列化后可能是数字或字符串。
 */
export interface LinkMyselfWalletInfoVO {
  /**
   * 钱包是否已初始化。
   * false 时后端只返回这一个字段（balance / pager 均为空），
   * 前端要先引导用户设置支付密码调 init-wallet，再重新拉钱包数据。
   */
  created: boolean
  balance?: number | string
  pager?: Pager<WalletFlow>
}
