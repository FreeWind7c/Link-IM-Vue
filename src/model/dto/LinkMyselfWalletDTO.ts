/**
 * 查询我的钱包（余额 + 流水）请求参数，对应后端 LinkMyselfWalletDto。
 */
export interface LinkMyselfWalletDTO {
  userId: string
  /**
   * 游标：上一页最后一条流水的 id（ObjectId 十六进制串）。
   * 首页不传；之后每次把上一次返回的 nextCursor 原样带回来。
   */
  cursor?: string
  /** 每页条数，不传按 20，最大 100 */
  limit?: number
}
