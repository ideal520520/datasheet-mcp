# Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循语义化版本。

## [0.3.0] - 2026-12-06

### Added
- `ds_part_info`：从 EasyEDA 专业版库读取器件结构化信息（参数描述/厂商/封装/符号），失败时降级为 `available=false`
- `ds_section`：按章节 key 或标题片段读取任意章节全文
- 可选 OCR：检测系统 `tesseract`，扫描件章节文本自动走 OCR；未安装时降级为渲染图
- `ocr_available` 字段写入 `probe` 与 `ds_fetch` 结果
- 多封装引脚表按 `package` 选列，返回 `packages` / `package_used`
- 引脚/参数表跨页合并，行级页码
- `ACCEPTANCE.md` 验收表、`CONTRIBUTING.md`、GitHub Actions CI

### Changed
- 续表判断从"表头完全相同"改为"表头兼容（交集 >= 60%）"，容忍续页表头措辞变化
- 封装名匹配改为最长公共子串评分，支持 `LQFP-48(7x7)` ↔ `LQFP48/UFQFPN48`
- 所有工具异常统一返回 `isError`，不再穿透协议层
- `ds_keyparams` 品类关键词未命中时回退为表格前 20 行，避免返回空

### Fixed
- 负号 U+2212 / 全角负号导致数值合并单元格拆不开
- 同页多章节（TI 5.1/5.2/5.3）表格串章节
- 多封装表把 BGA 球号当成 LQFP 脚号
- 跨页合并后页边界重复行

## [0.2.0] - 2026-12-06

### Added
- 多源取文：厂商官网 > `datasheet.lcsc.com` > 立创 atta > JLCPCB OSS
- MPN 一致性校验：手册正文必须出现该型号，否则换源
- `ds_plan`：BOM 去重 + 通用阻容免查策略
- 中文手册支持（章节名/表头/参数名）

### Fixed
- Windows 控制台 GBK 导致 JSON 输出崩溃
- PyMuPDF `bbox` 为元组时纵坐标取不到，章节切分失效

## [0.1.0] - 2026-12-06

### Added
- 初始版本：`ds_search` / `ds_fetch` / `ds_outline` / `ds_pinout` / `ds_keyparams` / `ds_app` / `ds_quote`
- Python(PyMuPDF) 解析引擎 + Node(stdio) MCP 协议层
