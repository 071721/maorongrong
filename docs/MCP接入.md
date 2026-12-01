# 毛茸茸 MCP 接入（v0.5 第一版）

让任意支持 MCP 的客户端（Claude Desktop / Cursor / 其它）直接指挥桌面上的猫。
整包零依赖、不装库、不监听端口，只在 stdio 上收发 JSON-RPC；出网只打 `127.0.0.1`。

## 1. 先打开控制面（毛茸茸设置页）

设置页 →「窗口」分组 → **本地控制面**：

1. 打开开关；
2. 端口默认 `27422`（改了要同步到 MCP 配置）；
3. 复制那 8 位 hex **令牌**（每次重新打开开关会换新令牌）；
4. 用浏览器打开设置页里那行自检地址，看到 `ok:true` 就通了。

## 2. 把 MCP 服务接进客户端

服务入口是仓库里的 `tools/mr-mcp/server.js`，用系统 `node` 跑（Node 18+ / 建议 22）。

**Claude Desktop**（`%APPDATA%\Claude\claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "maorongrong": {
      "command": "node",
      "args": ["C:\\path\\to\\desktop-cat\\tools\\mr-mcp\\server.js"],
      "env": { "MR_URL": "http://127.0.0.1:27422", "MR_TOKEN": "你的8位令牌" }
    }
  }
}
```

**Cursor**（项目里 `.cursor/mcp.json`）结构相同，键名用 `mcpServers`。

不想把令牌写进客户端配置，可以放在 `tools/mr-mcp/config.json`：

```json
{ "url": "http://127.0.0.1:27422", "token": "xxxxxxxx" }
```

环境变量 `MR_URL` / `MR_TOKEN` 优先级高于该文件。

## 3. 七个工具

| 工具 | 做什么 | 参数 |
|---|---|---|
| `mr_actions` | 查当前宠物、可用动作、控制面是否连通 | — |
| `mr_pet` | 摸头：眯眼歪头蹭 | `ms` 300~30000，默认 2000 |
| `mr_typing` | 打字演示：前爪落键、键帽亮 | `ms` |
| `mr_sleep` | 去睡觉 | `ms` |
| `mr_wake` | 叫醒（带起床气） | `ms` |
| `mr_groom` | 舔毛 | `ms` |
| `mr_state` | 指定状态并保持：`typing` / `confirm` / `groom` / `purr` / `sleep` | `state`、`ttlMs` |

动作到期自动回落，不写设置文件；期间用户一旦真打字或摸它，演示立刻被打断——这是产品的既有行为，不是 MCP 层加的。

## 4. 边界

- 只连 `127.0.0.1`，不监听任何端口，不联网。
- 令牌不对 → 控制面返回 401；没开控制面 → MCP 工具返回「连不上」，不会崩。
- 请求体上限 1KB、每秒 20 次、单次最长 30 秒（都是控制面那一层拦的）。

## 5. 自检

```powershell
node tools\mr-mcp\selftest.js                    # 假控制面，9 项协议自检
node tools\mr-mcp\e2e.js                         # 真机：需先设 MR_URL / MR_TOKEN
```

`selftest.js` 不碰真实毛茸茸，可以随时跑；`e2e.js` 需要一个开着的控制面。
