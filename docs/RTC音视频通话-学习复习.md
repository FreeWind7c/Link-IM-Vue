# RTC 音视频通话 —— 学习 / 复习文档

> 目标：看完这份文档，你能独立讲清楚「我是如何用 WebRTC 实现一对一音视频通话的」，
> 包括 offer / answer / candidate 分别是什么、谁生成、什么时候处理、为什么这么设计。

---

## 0. 一句话概括

**两个浏览器之间直接传音视频（P2P），我的后端只做「信令中转」，不碰媒体流。**
WebRTC 建立连接需要双方交换三种东西：**offer / answer（媒体协商）** 和 **candidate（网络地址）**，
这些都靠我已有的 WebSocket（`RTC_CALL` 事件）转发。连接一旦建成，音视频直接点对点流动。

---

## 1. 最重要的心智模型：两条独立的链路

一定要把这两条链路分开理解，后面所有细节都挂在它们上面：

```
① 信令链路（Signaling）——走我的后端 WebSocket
   传的是「文本控制信息」：我要打电话、我接受、我的 offer、我的 candidate…
   经过：浏览器A → 后端(转发) → 浏览器B
   我的代码：LinkRTCCall 帧（action = RTC_CALL = 1019）

② 媒体链路（Media）——不走后端，浏览器之间直连
   传的是「音视频数据包」
   经过：浏览器A ⟷ 浏览器B（P2P）
   由浏览器的 RTCPeerConnection 内部处理，我的代码不接触音视频字节
```

> 后端永远只参与 ①。② 是 WebRTC 自己在两个 `RTCPeerConnection` 之间打通的。
> 信令的唯一作用，就是帮双方把「建立 ② 所需的信息」互相递过去。

---

## 2. 三个核心概念：offer / answer / candidate

### 2.1 offer 和 answer —— 「媒体协商」（SDP）

- **是什么**：一段叫 **SDP**（Session Description Protocol）的文本，描述「我这端支持什么」：
  有哪些媒体轨道（音频/视频）、用什么编解码器（Opus / VP8 / H264）、加密参数等。
- **为什么要**：双方硬件/浏览器能力不同，必须先「对暗号」协商出都支持的一套参数。
- **谁生成**：
  - **offer 由主叫方（发起协商的一方，我这里是 A）生成** —— `pc.createOffer()`
  - **answer 由被叫方（B）在收到 offer 后生成** —— `pc.createAnswer()`
- **一问一答**：offer 是「我想这么聊，你行吗？」，answer 是「行，那就这么聊」。

### 2.2 candidate —— 「网络地址」（ICE candidate）

- **是什么**：一个「对方也许能连上我的网络地址」= `IP + 端口 + 协议 + 类型`。
- **为什么要**：offer/answer 只解决「聊什么」，candidate 解决「数据包发到哪个 IP:端口」。
- **三种来源**：
  ```
  host   本机网卡地址(如 192.168.3.101)     —— 同一局域网直连用它
  srflx  STUN 探测出的公网映射地址          —— 跨公网 NAT 打洞用它
  relay  TURN 中继地址                      —— 直连不通时兜底(我还没配 TURN)
  ```
- **谁生成**：**双方都会生成**。它不是你手写的，是浏览器在你调用
  `setLocalDescription()` 之后**异步、一个一个**通过 `pc.onicecandidate` 事件吐出来的。
- **没有「初始值」**：candidate 完全取决于当前网络环境（连的什么网、配了哪些 STUN/TURN、NAT 类型），
  换个网络就完全不同。你唯一能配的是 `iceServers`（去哪问公网地址），那是 candidate 的**输入**，不是 candidate 本身。

### 2.3 三者的先后关系（高频考点）

- **概念上**：先有 offer/answer（地基），才有 candidate（candidate 是 `setLocalDescription` 之后才产生的）。
  → **不可能「先发 candidate 再发 offer」**，那时候还没有 candidate。
- **传输上**：offer/answer 和 candidate 是**并发异步**发送的，网络会让到达顺序错乱。
  → 所以接收端必须做「乱序兜底」（见第 6 节）。

---

## 3. 数据模型与事件类型

### 3.1 `LinkRTCCall`（信令帧的 body）
`src/model/entity/LinkRTCCall.ts` —— 前后端字段一一对应

```ts
interface LinkRTCCall {
  sndId: string      // 发送方用户 id
  rcvId: string      // 接收方用户 id（后端就靠它把帧转发给对应的人）
  chatId: string     // 会话 id（整通电话一致）
  messageId: string  // 通话消息 id（主叫生成，被叫回显，整通一致）
  eventType: number  // RTC 信令子类型（见下）
  mediaType: number  // 0=语音 1=视频
  data: string       // 负载：offer/answer 的 SDP、candidate 的 JSON（其余可空）
}
```

### 3.2 `RTCEventType`（内层信令子类型）
```
CALL     = 1   发起通话
ACCEPT   = 2   接受
CANCEL   = 3   接通前取消 / 拒绝
OFFER    = 4   WebRTC offer（SDP）
ANSWER   = 5   WebRTC answer（SDP）
CANDIDATE= 6   ICE candidate
HANG_UP  = 7   接通后挂断
```

> ⚠️ **两层 eventType 不要混淆**：
> - 外层 **PackData.action = `EventType.RTC_CALL = 1019`** —— 决定这帧路由到「RTC 处理器」。
> - 内层 **`LinkRTCCall.eventType` = `RTCEventType.x`** —— 决定这帧是通话流程里的哪一步。
> 所有 RTC 信令外层都是 1019，靠内层 eventType 区分。

---

## 4. 文件地图（每个文件干什么）

| 文件 | 职责 |
|------|------|
| `model/entity/LinkRTCCall.ts` | 数据模型 + `RTCEventType` / `RtcMediaType` 枚举 |
| `tcp/handler/LinkRtcEventHandler.ts` | **发送侧 API**：collectMedia、call、accept、reject、hangUp、sendSignal、onAccepted |
| `tcp/handler/LinkRtcCallEventHandler.ts` | **接收侧路由**：收到 RTC_CALL 帧 → 按内层 eventType 分派 |
| `tcp/rtc/rtcSession.ts` | **核心**：单例持有唯一 `RTCPeerConnection`，管 offer/answer/candidate 与本地/远端流 |
| `components/chat/CallModal.vue` | 通话弹窗：采集媒体、渲染本地/远端、挂断按钮 |
| `components/chat/IncomingCallModal.vue` | 来电弹窗：接受/拒绝 |
| `composables/useChatController.ts` | 来电/挂断状态（incomingCall、callEndTick）注入给 handler |
| `views/ChatView.vue` | 把上面这些粘起来：拨号、接受、挂断、监听结束 |
| 后端 `handler/call/*.java` | 六个纯转发 handler：`getChannel(rcvId)` → 转发 |

**关键设计：为什么要 `rtcSession` 单例？**
因为一个 `RTCPeerConnection` 必须**贯穿整通电话**——offer 时创建它，后面 answer / candidate 都要往同一个 pc 上加。
如果在每个函数里 `new RTCPeerConnection()`（局部变量），函数一返回就被回收，后续信令找不到它，连接必然失败。
（这正是我们踩过的一个 bug。）

---

## 5. 完整时序 —— 谁在什么时候处理什么 ⭐

设 **A = 主叫，B = 被叫**。从左到右是时间。

```
━━━━━━━━━━━━ 阶段一：拨号 ━━━━━━━━━━━━
A: 点视频/语音通话
   → CallModal 打开 → collectMedia() 采集本地流(摄像头/麦克风)
   → rtcSession.start(peerId=B, 本地流)   ← 建 pc、加本地轨道、挂 onicecandidate/ontrack
   → call() 生成 messageId → 发 CALL ──────────► 后端转发 ──► B
                                                              B: 收到 CALL
                                                                 → 弹「来电」框(接受/拒绝)
━━━━━━━━━━━━ 阶段二：接受 ━━━━━━━━━━━━
                                                              B: 点「接受」
                                              A ◄── 后端转发 ◄── 发 ACCEPT
                                                              B: CallModal 打开 → collectMedia()
                                                                 → rtcSession.start(peerId=A, 本地流)
A: 收到 ACCEPT
   → onAccepted() → rtcSession.handleAccepted()
   → pc.createOffer() → pc.setLocalDescription(offer)   ← ★此刻 A 开始产生 candidate
   → 发 OFFER(data=SDP) ──────────────────────► 后端 ──► B
━━━━━━━━━━━━ 阶段三：协商 (offer/answer) ━━━━━━━━━━━━
                                                              B: 收到 OFFER → handleOffer()
                                                                 → pc.setRemoteDescription(offer)
                                                                 → pc.createAnswer()
                                                                 → pc.setLocalDescription(answer) ← ★B 开始产生 candidate
                                              A ◄── 后端 ◄────── 发 ANSWER(data=SDP)
A: 收到 ANSWER → handleAnswer()
   → pc.setRemoteDescription(answer)   ← 协商完成，SDP 双向就位
━━━━━━━━━━━━ 阶段四：ICE (candidate 交换，和阶段三并发) ━━━━━━━━━━━━
A: pc.onicecandidate 每触发一次 → 发 CANDIDATE ──► B → pc.addIceCandidate()
B: pc.onicecandidate 每触发一次 → 发 CANDIDATE ──► A → pc.addIceCandidate()
   (双方穷举 candidate 配对做连通性测试，选出能通的一对)
━━━━━━━━━━━━ 阶段五：接通 ━━━━━━━━━━━━
   ICE 连通 → pc.ontrack 触发(拿到对端音视频轨道)
   → CallModal 把远端流挂到 <video>(视频) 或 <audio>(语音)
   → 界面从「接通中」变「通话中」，音视频通了
━━━━━━━━━━━━ 阶段六：挂断 ━━━━━━━━━━━━
任一方点挂断 → hangUp() 发 HANG_UP ──► 对端
双方(本端 + 收到 HANG_UP 的对端)：
   rtcSession.close()(关 pc) + 停本地轨道(关摄像头/麦克风) + 关弹窗
```

### 「什么时候处理什么」速查表

| 事件 | 谁收到 | 处理（调用） | 做什么 |
|------|--------|--------------|--------|
| CALL | B | `ctx.onIncomingCall` | 弹来电框 |
| ACCEPT | A | `onAccepted → handleAccepted` | **createOffer → 发 OFFER** |
| OFFER | B | `handleOffer` | setRemoteDescription → **createAnswer → 发 ANSWER** |
| ANSWER | A | `handleAnswer` | setRemoteDescription（协商完成） |
| CANDIDATE | 双方 | `handleCandidate` | addIceCandidate |
| CANCEL/HANG_UP | 双方 | `close + onCallEnded` | 关流 + 关弹窗 |

---

## 6. 健壮性设计（面试/复习重点，也是踩过的坑）

真实网络下信令会**乱序、早到**，不做兜底就会「偶发连不通 / 一直接通中」。

### 6.1 candidate 早于 remoteDescription 到达 → 暂存重放
`addIceCandidate()` 要求**必须先 `setRemoteDescription()`**，否则报错。
但 candidate 可能比 offer/answer 先到。做法：
```
handleCandidate: 若 pc.remoteDescription 还没设 → push 进 pendingCandidates 暂存
setRemoteDescription 之后 → drainCandidates() 把暂存的逐个 addIceCandidate
```

### 6.2 OFFER 早于被叫 start() 到达 → 暂存重放
A 收到 ACCEPT 后很快发 OFFER，而 B 还在 `await collectMedia()`（pc 还没建）。做法：
```
handleOffer: 若 this.pc 还没建 → 存 pendingOffer
start(): pc 建好后 → 若有 pendingOffer → applyOffer 重放
```

### 6.3 已修复的两个真实 bug（务必记住）
1. **局部 pc bug**：早期在函数里 `new RTCPeerConnection()`（局部变量），返回即被回收，
   后续 offer/answer/candidate 找不到 pc → 连不通。**修复：抽成 `rtcSession` 单例持有唯一 pc。**
2. **start() 清空 pendingOffer bug**：`start()` 第一行 `this.close()` 会把刚暂存的 `pendingOffer` 清掉，
   导致 B 永远不 createAnswer → 一直「接通中」。**修复：`start()` 里在 `close()` 之前先把
   `pendingOffer` 取到局部变量 `earlyOffer`，close 之后再重放。**

---

## 7. ICE / STUN / TURN 与网络环境

### 7.1 我现在的模式
**P2P 直连 + STUN 辅助，没有 TURN。**
```ts
const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
```
- 只支持「直连」（host 直连 或 STUN 打洞直连），**没有中继兜底**，直连不通就失败。

### 7.2 不同网络能不能通
| 场景 | 走什么 | 结果 |
|------|--------|------|
| 同一个 WiFi / 局域网 | host candidate 直连（STUN 都用不上） | ✅ 几乎必通 |
| 不同 WiFi（都家庭宽带） | STUN 打洞 | ✅ 大概率通 |
| 有一方对称型 NAT / 手机流量 | 需要中继 | ❌ 必须上 TURN |

- **内网测试**：现在的代码原样就行，靠的是 host 直连，STUN 不参与。
  内网连不通几乎都是**路由器客户端隔离 / 防火墙挡 UDP**，不是 STUN 的锅。
- **公网部署**：信令 OK，但媒体要稳必须**自建 TURN（coturn）**，否则手机流量/对称 NAT 打不通。

### 7.3 两个环境「坑」（今天真实遇到）
1. **摄像头独占**：同一台电脑两个浏览器，谁先 `getUserMedia` 谁独占摄像头，另一个采集失败（`NotReadableError`）。
   真机对测要用两台设备（如电脑 + 手机）。麦克风一般可共享。
2. **getUserMedia 需要安全上下文**：
   - `https://` 或 `http://localhost` ✅
   - `http://192.168.x.x:port` ❌（手机经局域网 IP 访问采集不到）
   解决：dev server 开 HTTPS（已装 `@vitejs/plugin-basic-ssl`），手机访问 `https://IP:5173` 放行自签证书。
   页面变 HTTPS 后 WS 会自动用 `wss://`（前端 `location.protocol` 判断，已处理）。

---

## 8. 后端要点

- 外层 `LinkRtcEventHandler`（Java）收到 `RTC_CALL` 帧 → `RTCEventType.fromAction(eventType)` 反查
  → `RTCEventHandlerFactory.getEventHandler()` → 对应子 handler。
- 六个子 handler（CALL/ACCEPT/CANCEL/OFFER/ANSWER/CANDIDATE）逻辑**完全一样**：
  `getChannel(rcvId)` 拿到对端连接 → 原样转发。后端**不解析 SDP/candidate**，只当字符串搬运。
- **待补**：`RTCEventType` 加 `HANG_UP((short)7)` + 一个 `LinkRtcHangUpEventHandler`（同样转发），
  否则前端发的 HANG_UP 在后端 `fromAction(7)` 找不到 handler。

---

## 9. 自测题（能答上来就算掌握了）

1. 信令链路和媒体链路分别走哪、传什么？后端参与哪条？
2. offer 和 answer 各由谁生成？分别在什么时机（哪个事件触发）？
3. candidate 是谁生成的？它在什么 API 调用之后才开始产生？有没有初始值？
4. 为什么说「不可能先发 candidate 再发 offer」，但接收端却可能「先收到 candidate」？
5. `addIceCandidate` 之前必须先做什么？如果 candidate 早到怎么办？
6. 被叫 B 的 OFFER 早于它 `start()` 到达，怎么处理？
7. 为什么必须用 `rtcSession` 单例？在函数里 new 一个 pc 会怎样？
8. 外层 `RTC_CALL(1019)` 和内层 `RTCEventType` 各自的作用？
9. 同一 WiFi、不同 WiFi、手机流量三种情况，STUN 够不够用？
10. 挂断时双方各做哪三件事来释放资源？

---

## 10. 一张图记住整体

```
        ┌─────────────── 信令(走后端 WS, action=RTC_CALL) ───────────────┐
        │  CALL → ACCEPT → OFFER → ANSWER → CANDIDATE(双向) → HANG_UP      │
   浏览器A ─────────────► 后端(按 rcvId 纯转发) ─────────────► 浏览器B
   (rtcSession                                              (rtcSession
    持有 pc)                                                 持有 pc)
        └──────────── 媒体(P2P 直连, 不走后端) 音视频流 ◄──────────────────┘
                     (ICE 用 host/srflx/relay candidate 打通)
```

**核心口诀**：
**采集媒体 → 建 pc 加轨道 → A 发 offer、B 回 answer（协商聊什么）→
双方交换 candidate（协商发哪去）→ ontrack 拿到远端流 → 接通 → 挂断关流。**
