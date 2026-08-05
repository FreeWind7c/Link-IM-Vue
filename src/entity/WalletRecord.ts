/**
 * 钱包流水列表项（UI 层视图模型）。
 * 由后端 WalletFlow 经 utils/wallet.ts 的 flowToRecord 映射而来。
 */
export interface WalletRecord {
  /** 流水 id（ObjectId 十六进制串），也是游标分页的锚点 */
  id: string
  /** 标题，由 bizType 映射而来，如「红包」「提现」 */
  title: string
  /** 收入 / 支出，由 inOut 映射而来 */
  type: 'income' | 'expense'
  /** 金额（正数，方向由 type 决定） */
  amount: number
  /** 展示用时间文案（YYYY-MM-DD HH:mm） */
  time: string
  /** 备注（后端 remark，可能为空） */
  remark?: string
}
