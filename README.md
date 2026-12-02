# Lotus-Yunzai 系统模块

这是 Lotus-Yunzai 的内置系统模块，由主仓通过 Git 子模块固定版本。

| 指令 | 用途 |
| --- | --- |
| `#状态` | 控制台返回文字；QQ 有可用状态素材时返回椰奶样式状态图，缺失时返回文字 |
| `#状态Pro` | 主人私聊或授权终端查看详细状态 |
| `#监控` | 查看 CPU、RAM、网络与磁盘趋势 |
| `#帮助` | 打开在线使用指南 |
| `#诊断` | 查看运行时、运行时间和进程内存 |

在 [Lotus-Yunzai](https://github.com/MOPELotus/Lotus-Yunzai) 根目录运行 `bun scripts/bootstrap.ts` 初始化，再运行 `bun app.ts`。可从终端或已接入的 OneBot 私聊、群聊发送指令。

在状态配置设置 `defaultState: true` 后，也可以直接发 `状态` 或 `状态Pro`。`noPro: true` 关闭全部详细状态入口。

监控默认每分钟采样一次，保留最近 60 个采样点。可在状态配置的 `monitor` 下调整 `open`、`getDataInterval`（毫秒）、`saveDataNumber` 和 `openRedisSaveData`。接入 Valkey 时默认保留监控历史 12 小时。配置和本地原主题由 `LOTUS_SYSTEM_STATUS_CONFIG`、`LOTUS_SYSTEM_STATUS_THEME_DIR` 指定。无主题时返回最近一次采样的文字摘要。

网络和磁盘显示 Linux 内核提供的底层网卡与整块磁盘聚合吞吐。界面和历史只记录速率。内核数据缺失、设备变更或计数回绕时，该时段留空。

已接入 Valkey 时，`#状态Pro` 显示最近一小时的连接数趋势。FastFetch 信息从本机读取，包括系统、硬件、包数量、登录 Shell 和已连接显示端的分辨率。

站点测试默认关闭。若要在 `#状态Pro` 中查看 HTTP 状态和延迟，请在 `config/system-status.yaml` 将 `networkProbesEnabled` 设为 `true`，并设置 `psTestSites.show: pro` 和 `psTestSites.list`。列表项沿用 `name`、`url` 和 `useProxy`，地址使用公网 HTTPS。代理站点使用显式配置的 `psTestSites.proxy`。

来源：Gitee yeyang52/yenai-plugin@9d99f62357dca212f6bc1b709095e689a2f392ed。同步范围：状态页网络探测增加15秒缓存（上限16组）、并发请求合并与后台刷新，保留既有SSRF校验、显式启用与探测超时，单次取消不影响其他等待者。
