import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { LinkPullChatDTO } from '@/model/dto/LinkPullChatDTO'
import type { LinkCreateChatDTO } from '@/model/dto/LinkCreateChatDTO'
import type { LinkReportSessionDTO } from '@/model/dto/LinkReportSessionDTO'
import type { LinkQueryChatDTO } from '@/model/dto/LinkQueryChatDTO'
import type { LinkChatInfoVO } from '@/model/entity/LinkChatInfoVO'

/**
 * 拉取会话列表。POST /api/chat/pull-chat，请求体 LinkPullChatDTO。
 * 返回 data 为 LinkChatInfoVO[]，按置顶优先、其次 lastMsgTime 倒序渲染会话栏。
 */
export function pullChat(dto: LinkPullChatDTO): Promise<AxiosResponse<R<LinkChatInfoVO[]>>> {
  return request.post('/chat/pull-chat', dto)
}

/**
 * 创建会话。POST /api/chat/create-chat，请求体 LinkCreateChatDTO。
 * 在 userId 与 targetId 之间建立一条会话，创建后通常再调 pullChat 刷新列表。
 */
export function createChat(dto: LinkCreateChatDTO): Promise<AxiosResponse<R>> {
  return request.post('/chat/create-chat', dto)
}

/**
 * 上报会话已读位点。POST /api/chat/report-session，请求体 LinkReportSessionDTO。
 * 离开会话时调用，把本地已读到的 lastReadSeq 同步给服务端（清未读、做已读回执）。
 */
export function reportSession(dto: LinkReportSessionDTO): Promise<AxiosResponse<R>> {
  return request.post('/chat/report-session', dto)
}

/**
 * 查询单个会话。POST /api/chat/get-chat，请求体 LinkQueryChatDTO。
 * 根据 chatId 查询会话详情，返回 LinkChatInfoVO（与 pull-chat 返回格式一致）。
 */
export function getChat(dto: LinkQueryChatDTO): Promise<AxiosResponse<R<LinkChatInfoVO>>> {
  return request.post('/chat/get-chat', dto)
}
