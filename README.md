# Lotus-Yunzai 系统模块

这是 Lotus-Yunzai 的内置系统模块，由主仓通过 Git 子模块固定版本。

| 指令 | 用途 |
| --- | --- |
| `#状态` | 获取当前系统的完整运行状态图（包含系统摘要、资源占用、磁盘与网络IO、Valkey概况及进程摘要等）。支持在私聊、群聊和终端中使用。 |
| `#状态Pro` | 与“#状态”功能完全一致，保留作为兼容别名。默认输出相同的完整诊断图。 |
| `#监控` | 查看 CPU、RAM、网络与磁盘趋势 |
| `#帮助` | 打开在线使用指南 |
| `#诊断` | 查看运行时、运行时间和进程内存 |

在 [Lotus-Yunzai](https://github.com/MOPELotus/Lotus-Yunzai) 根目录运行 `bun scripts/bootstrap.ts` 初始化，再运行 `bun app.ts`。可从终端或已接入的 OneBot 私聊、群聊发送指令。

旧版配置中的 noPro 参数已被弃用，不再影响 Pro 别名或图表完整度。在状态配置中设置 defaultState: true 仅用于控制是否响应无前缀的“状态”、“状态Pro”等自然语言触发指令。

监控默认每分钟采样一次，保留最近 60 个采样点。可在状态配置的 `monitor` 下调整 `open`、`getDataInterval`（毫秒）、`saveDataNumber` 和 `openRedisSaveData`。接入 Valkey 时默认保留监控历史 12 小时。配置和本地原主题由 `LOTUS_SYSTEM_STATUS_CONFIG`、`LOTUS_SYSTEM_STATUS_THEME_DIR` 指定。无主题时返回最近一次采样的文字摘要。

系统状态图现已支持根据内容高度自动按每 4000 逻辑像素拆分为多列（最多四列），并将正文与详情标签字重调整为 400。针对 Linux 环境，状态图可逐个展示整盘设备的 IO 动态。系统默认开启空闲单盘隐藏功能（`config/system-status.yaml` 中的 `hideIdleDiskIo` 默认值为 `true`，亦可在面板中动态切换），仅自动隐藏已确认读写速率均为 0 的设备；对于数据缺失、计数回退或设备增删等未知状态将予以保留显示。关闭该设置即可恢复显示所有空闲磁盘。磁盘容量保持不变，历史监控图表仍按整盘聚合存储速率进行统计。

当已接入 Valkey/Redis、启用 Redis 信息（`showRedisInfo` 不为 `false`，可显式配置 `showRedisInfo: true`）且未关闭图表（`closedChart` 不为 `true`，可显式配置 `closedChart: false`），并在一小时内存在历史采样时，将显示最近一小时连接数曲线。FastFetch 摘要另由 `showFastFetch` 控制。

站点延迟测试默认关闭。如需开启，需在 config/system-status.yaml 中设置 networkProbesEnabled: true，同时配置 psTestSites.show: true 及对应的 psTestSites.list 列表；若需代理可显式配置 psTestSites.proxy。

来源：Gitee yeyang52/yenai-plugin@9d99f62357dca212f6bc1b709095e689a2f392ed。同步范围：状态页网络探测增加15秒缓存（上限16组）、并发请求合并与后台刷新，保留既有SSRF校验、显式启用与探测超时，单次取消不影响其他等待者。

可通过配置项 monitor.networkInterface（字符串）指定需要单独统计的网络接口名称（允许虚拟网卡）；留空时沿用现有物理网卡流量汇总，当指定的网卡不存在时自动回退为物理网卡汇总。修改该配置后需重启监控方可生效，生效后状态卡网络区域将通过“监控网卡”行展示当前实际统计的网卡名（指定生效时显示该网卡名，未指定或失踪回退时显示实际参与汇总的物理网卡名）。
