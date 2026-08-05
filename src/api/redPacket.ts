import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { LinkSendPacketDTO } from '@/model/dto/LinkSendPacketDTO'
import type { LinkGetRedPacketDTO } from '@/model/dto/LinkGetRedPacketDTO'
import type { LinkGrabPacketDTO } from '@/model/dto/LinkGrabPacketDTO'
import type { LinkRedPacketVO } from '@/model/entity/LinkRedPacketVO'

/**
 * 发红包。POST /api/red-pack/send-packet，请求体 LinkSendPacketDto。
 *
 * 扣款与红包落库都在后端完成，成功后由服务端推送红包消息给会话内成员，
 * 前端这里只负责提交，不自行插入气泡。
 *
 * bizDetailId 必须由调用方生成并在重试时保持不变——它是后端的幂等键。
 */
export function sendPacket(dto: LinkSendPacketDTO): Promise<AxiosResponse<R<unknown>>> {
  return request.post('/red-pack/send-packet', dto)
}

/**
 * 查红包详情。POST /api/red-pack/get-red-packet，请求体 LinkGetRedPacketDTO。
 *
 * 返回总金额 / 剩余金额 / 总份数 / 剩余份数 + 已领取记录，
 * 用于红包详情弹窗——点开自己发的红包、或点开已抢完 / 已过期的红包时调用。
 *
 * dto 里除 packetId 外还要带查看人 userId：详情含每个人抢到的金额，
 * 后端要校验查看人在该会话内，不能只凭 packetId 就查。
 */
export function getRedPacket(
  dto: LinkGetRedPacketDTO,
): Promise<AxiosResponse<R<LinkRedPacketVO>>> {
  return request.post('/red-pack/get-red-packet', dto)
}

/**
 * 抢红包。POST /api/red-pack/grab-pack，请求体 LinkGrabPacketDto。
 *
 * 能不能领、领多少全由后端裁定（抢完 / 过期 / 重复领都在这里返回失败），
 * 成功时 data 是抢到的金额（BigDecimal，可能序列化成 number 或字符串，用 toAmount 收）。
 */
export function grabPacket(
  dto: LinkGrabPacketDTO,
): Promise<AxiosResponse<R<number | string>>> {
  return request.post('/red-pack/grab-packet', dto)
}

