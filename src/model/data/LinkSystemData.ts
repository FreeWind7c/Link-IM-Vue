import { LinkData } from './LinkData'

/**
 * 系统消息数据基类，对应后端 com.link.im.model.data.LinkSystemData。
 *
 * MessageType.SYSTEM_MESSAGE(1000) 的 data 体。后端由它派生出 N 个子类，
 * 每个子类在构造时把自己的 action 写死（见 SystemActionKeys），
 * 前端按 action 分派到对应渲染器，在聊天框中间居中展示一行灰色提示。
 */
export class LinkSystemData extends LinkData {
  /** 系统消息动作（SystemActionKeys，int），决定 data 体的具体子类结构 */
  action = 0
}
