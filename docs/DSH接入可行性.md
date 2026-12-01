# c · 毛茸茸接 DeepSeek Harness：可行性结论

**结论：可行，而且是"零耦合"级别的可行——不用改 DSH、不用改毛茸茸，三条现成通道都在。**

DSH（DeepSeek Harness）是 MIT 开源的 Cordis「一切皆插件」架构 Agent 宿主。它在三个位置给了外部程序入口，毛茸茸 v0.5 的控制面（`127.0.0.1:27422`）正好能接在每一个上。

## 一、本机实证（不是纸面推断）

| 事实 | 证据 |
|---|---|
| DSH 已装并常驻 | `C:\Users\apple\AppData\Local\Programs\DeepSeek Harness\`，9 个进程在跑 |
| DSH_HOME | `C:\Users\apple\.dsh`（`profiles/desktop` 为当前 profile） |
| 装了多少插件 | `profiles/desktop/package.json` 列 24 个插件，含 `dsh-pet@0.4.9`、`memory-eternal@0.49.11` |
| MCP 通道已通 | `~/.dsh/mcp-servers.json` 已挂 `memory-eternal`（stdio 方式） |
| 会话事件确实在广播 | `node_modules/dsh-pet/src/host/plugin/session-watch.ts:155` → `ctx.on('session/event', …)` |
| 事件词汇表（源码注释原文） | `turn/start`、`user/message`、`tool/call`、`tool/result`、`approval/asked`、`turn/end`、`todo/write` |
| 官方 hook 接缝 | `tools/pre-execute` / `tools/execute` / `tools/post-execute` / `tools/result`（社区 `dsh-plugin-hooks` 已按此实现） |

最有用的一条：`dsh-pet` 用 `session/event` 做了"工作状态 + 完成通知"，它判定回合结束的方式（`isCompletionTurnEnd`）证明 **`turn/end` 带 `completed`**——也就是说"Agent 干完一轮"这件事是可订阅的，不需要靠计时器猜。

## 二、三条通道，按落地成本排

### 通道 A：挂 MCP（0 行代码，10 分钟）

DSH 自带 MCP 客户端（`@deepseek-ai/dsh-mcp-client`）。把本轮刚做完的毛茸茸 MCP 包挂进去：

```json
// ~/.dsh/mcp-servers.json 里追加
"maorongrong": {
  "command": "C:\\Users\\apple\\bin\\node.exe",
  "args": ["C:\\Users\\apple\\WorkBuddy\\2026-11-22-14-32-13\\desktop-cat\\tools\\mr-mcp\\server.js"],
  "env": { "MR_URL": "http://127.0.0.1:27422", "MR_TOKEN": "<设置页那 8 位>" }
}
```

效果：DSH 的 Agent 多了 7 个 `mr_*` 工具，**模型可以主动**命令猫（说完一句话让猫打字、任务收尾时摸一下头）。
局限：主导权在模型手里，它不一定每次都调；不调就没有反应。

### 通道 B：DSH 插件订阅会话事件（推荐，约 150 行）

自带一个 `mr-dsh` 插件，`ctx.on('session/event')` 读事件 → `fetch` 打 27422。这条是**被动、确定、每次都会发生**的，风格上最接近"桌宠陪着你干活"：

| DSH 事件 | 毛茸茸动作 |
|---|---|
| `turn/start` | `confirm` 抬头（"我盯着呢"）/ 或 `typing` |
| `tool/call` | `typing`（前爪落键），按工具名挑：改文件 → `groom`，跑命令 → `typing` |
| `tool/result` 出错 | `mood('grumpy')` 起床气 |
| `approval/asked` | `confirm` 长保持 + `purr`（提醒你来点确认） |
| `turn/end` completed | `pet` / `happy` 庆祝 3 秒 |
| `turn/end` 非 completed | `doze` 打盹 |
| 会话空闲 >5 分钟 | `sleep` |

`approval/asked` 这一条值得单独说：DSH 提权审批是要人点一下的，让猫抬头盯着屏幕，比弹系统通知更不容易漏。

### 通道 C：只配 hooks.json（不写插件，1 个 shell 命令）

装社区插件 `dsh-plugin-hooks`，写 `$DSH_HOME/hooks.json`：

```json
{ "hooks": [ { "id": "cat-on-tool", "event": "post-tool",
  "command": "node C:/Users/apple/WorkBuddy/.../tools/mr-mcp/hook.js" } ] }
```

`hook.js` 从 stdin 读 JSON（`event` / `toolName` / `result.isError` / `sessionId`），转成一次 `POST /v1/cmd`。
优点：不动 profile 依赖；缺点：只有工具级粒度，拿不到 `turn/end`，也拿不到 `approval/asked`。

## 三、判定与限制

- **没有缺口**：之前担心的"没有 Stop/SessionEnd 类 hook"在 DSH 侧不存在——`session/event` 的 `turn/end` 就是官方事件，`dsh-plugin-hooks` 文档说"官方尚未暴露 Stop/SessionEnd"指的是**它自己那套 Claude Code 风格 hook**的词汇表，不是 DSH 没有回合事件。
- **通道 B 是插件不是 hook**：要改 `~/.dsh/profiles/desktop/`（`dsh plugin --profile desktop add …`），profile 的 `patchReload: "live"` 意味着改完可以热重载。改用户 DSH 配置属于动别人的东西，要先征得同意。
- 事件名与 payload 结构随 DSH 版本变（rc 阶段），插件里对 `event.type` 做容错读取，别硬崩。
- 毛茸茸侧不需要任何改动：控制面已经够用；`confirm` 姿态是 v0.5 刚加的，正好对 `turn/start` 与 `approval/asked`。

## 四、建议顺序

1. 先用通道 A 十分钟验证一遍（只改 `mcp-servers.json` 一个文件，随时删掉回滚）；
2. 觉得有意思再上通道 B，做成独立 npm 包 `mr-dsh`，别塞进 DSH 官方仓库。**已落地（2026-12-01）**：源码在独立仓库 `C:\Users\apple\dsh-plugins\mr-dsh`，本仓不再保留副本；
3. 通道 C 只在不想装插件时当备选。

参考：[DSH 官网](https://www.deepseek.com/harness/)、[dsh-plugin-hooks](https://www.npmjs.com/package/dsh-plugin-hooks)、[dsh-mcp-servers](https://www.npmjs.com/package/dsh-mcp-servers)、[DSH MCP 接入说明](https://composio.dev/content/how-to-connect-mcp-servers-to-deepseek-harness)
