import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { LinkPullMessageDTO } from '@/model/dto/LinkPullMessageDTO'
import type { LinkCompleteMessageDTO } from '@/model/dto/LinkCompleteMessageDTO'
import type { LinkDefaultMessageVO } from '@/model/entity/LinkDefaultMessageVO'

/**
 * 拉取聊天记录。POST /api/message/pull-message，请求体 LinkPullMessageDTO。
 * 返回 data 为 LinkDefaultMessageVO[]，按会话（chatId）分页拉取历史消息，
 * 点击会话时调用，拉到的消息写入本地消息队列（IndexedDB）后渲染聊天框。
 */
export function pullMessage(
  dto: LinkPullMessageDTO,
): Promise<AxiosResponse<R<LinkDefaultMessageVO[]>>> {
  return request.post('/message/pull-message', dto)
}

/**
 * 补洞（seq 补齐）。POST /api/message/complete-message，请求体 LinkCompleteMessageDTO。
 * 收到消息的 seq 与本地会话最新 seq 之间出现空洞（缺失中间消息）时调用：以本地最新 seq
 * 为 offset，返回所有 seq 大于 offset 的消息（LinkDefaultMessageVO[]），追加补齐后更新本地 seq。
 */
export function completeMessage(
  dto: LinkCompleteMessageDTO,
): Promise<AxiosResponse<R<LinkDefaultMessageVO[]>>> {
  return request.post('/message/complete-message', dto)
}
