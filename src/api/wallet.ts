import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { LinkMyselfWalletDTO } from '@/model/dto/LinkMyselfWalletDTO'
import type { LinkInitWalletDTO } from '@/model/dto/LinkInitWalletDTO'
import type { LinkWalletTopUpDTO } from '@/model/dto/LinkWalletTopUpDTO'
import type { LinkMyselfWalletInfoVO } from '@/model/entity/LinkMyselfWalletInfoVO'

/**
 * 查询我的钱包：余额 + 流水（游标分页）。
 * POST /api/wallet/myself-wallet，请求体 LinkMyselfWalletDto。
 *
 * 首页不传 cursor；翻页把上一次返回的 pager.nextCursor 原样带回来。
 * 返回 data.created=false 表示钱包还没初始化，此时 balance / pager 为空。
 */
export function getMyselfWallet(
  dto: LinkMyselfWalletDTO,
): Promise<AxiosResponse<R<LinkMyselfWalletInfoVO>>> {
  return request.post('/wallet/myself-wallet', dto)
}

/**
 * 初始化钱包（设置支付密码）。POST /api/wallet/init-wallet，请求体 LinkInitWalletDTO。
 * password 需前端先做 MD5。
 * code=200 表示初始化成功，且 data 直接返回初始化后的钱包信息，
 * 前端拿它渲染即可，不必再调一次 myself-wallet。
 */
export function initWallet(
  dto: LinkInitWalletDTO,
): Promise<AxiosResponse<R<LinkMyselfWalletInfoVO>>> {
  return request.post('/wallet/init-wallet', dto)
}

/**
 * 充值：用密钥兑换余额。POST /api/wallet/top-up，请求体 LinkWalletTopUpDto。
 *
 * 返回体只用来判断成败（code=200），到账后的余额与流水由调用方重新拉一次
 * myself-wallet 首页取得——兑换接口不保证回带完整的流水分页。
 */
export function topUpWallet(dto: LinkWalletTopUpDTO): Promise<AxiosResponse<R<unknown>>> {
  return request.post('/wallet/top-up', dto)
}
