# 来源与许可索引

本文件用于记录 `system` 子仓的外部参考来源、固定采用点与素材归属。历史采用点仅代表对应范围的基线，不代表已同步上游全部后续提交。

## 主要参考来源

- **网络探测与状态逻辑**：参考 [yeyang52/yenai-plugin](https://gitee.com/yeyang52/yenai-plugin)（固定采用点 `9d99f623`），采用范围为状态页网络探测的 15 秒缓存、并发请求合并与后台刷新，保留 SSRF 校验与超时控制。
- **状态卡片模板**：参考[旧模板基线 `fe42a6f`](https://github.com/MOPELotus/yenai-plugin/tree/fe42a6fabcf13fe610f6d6d15e9e087940d15d27)。
- **内置素材**：状态页相关原图与哈希清单由主仓统一维护，见 [主仓内置资源清单](https://github.com/MOPELotus/Lotus-Yunzai/tree/main/resources/builtin)。

## 许可说明

本子仓当前未单独存放独立 LICENSE 文件；各引用片段与素材按原来源各自许可及署名要求保留，详见 [README.md](README.md)。
