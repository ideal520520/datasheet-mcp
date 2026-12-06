# 验收表（Acceptance）

评审/使用者可按此表逐条复现。命令均在项目根目录执行。

## A. 环境自检

| # | 检查项 | 命令 | 通过标准 |
|---|---|---|---|
| A1 | Node 可用 | `node -v` | >= 18 |
| A2 | Python + PyMuPDF | `python -c "import fitz;print(fitz.__doc__)"` | 有版本输出 |
| A3 | 依赖安装 | `npm install` | 无报错 |
| A4 | MCP 握手 | `node test/mcp-smoke.mjs` | 打印 9 个工具名 |

## B. 功能验收

| # | 功能 | 命令 | 通过标准 | 实测 |
|---|---|---|---|---|
| B1 | 型号检索 | `node test/smoke.mjs TPS5430` | 返回 C 编号/封装/库存/单价 | 17 条命中 |
| B2 | 取文与校验 | 同上 | 下载 PDF、记录 SHA256 与来源、校验 MPN | 40 页，来源 ti.com |
| B3 | 引脚表 | 同上 | 引脚号/名称/类型/描述齐全 | 8 脚 + DAP |
| B4 | 参数表 | 同上 | 含 min/typ/max/单位/条件/页码 | 27 行 |
| B5 | 典型应用 | 同上 | 返回章节文本 + 渲染图 | p11-13，3 图 |
| B6 | 引文反查 | 同上 | found=true 且给出页码与上下文 | p2 命中 |
| B7 | BOM 计划 | 同上 | 同型号去重、通用阻容免查 | 1 fetch / 2 skip |

## C. 边界场景（重点）

| # | 场景 | 命令 | 通过标准 | 实测 |
|---|---|---|---|---|
| C1 | 跨页表格合并 | `node -e "import('./src/core.mjs').then(async m=>{const{meta}=await m.ensurePdf('STM32F103C8T6');console.log(meta.pages)})"` 后跑 `ds_pinout` | 116 页手册中 3 块表各跨 2 页，合并后 48 脚连续 | 48 脚，pages [28,29][30,31][32,33] |
| C2 | 多封装列选择 | `ds_pinout(ident='STM32F103C8T6', package='LQFP48')` | 只返回 LQFP48 的 48 脚，不含其他封装球号 | 1~48 连续 |
| C3 | 无目录小手册 | `ds_pinout('AO3400')` | 无引脚章节时返回渲染图 + 文本 | fallback 生效 |
| C4 | 中文手册 | `ds_keyparams('TPS5430')` | 中文表头可识别，参数名中文 | 17 条中文参数 |
| C5 | 手册错配防护 | `ds_fetch('TLV70233')` | 命中正确 MPN 的手册；不匹配则换源 | 命中 C26833 |
| C6 | 扫描件 OCR | `ds_ocr(ident, page=1)` | `source=ocr` 且中文可读 | 796 字符 / 1.6s |
| C7 | BOM 自动补全 | `ds_plan([{mpn:'STM32F103C8T6'}])` | 未传 describe 也能识别品类 | category=ic_mcu |
| C8 | 扫描件伪目录 | `ds_outline(扫描版 PDF)` | 无内置目录时按页首行推断出章节 | source=text_scan |
| C9 | OCR 近似表格 | `ds_ocr(ident, page=1, table=true)` | 返回按行列聚类的二维表 | 25~28 行 |

## D. 数据一致性

| # | 检查项 | 通过标准 |
|---|---|---|
| D1 | 缓存去重 | 同型号第二次调用 `reused=true`，不重复下载 |
| D2 | 页码可追溯 | 每条参数/引脚都带 page 字段 |
| D3 | 来源可审计 | meta 含 source_url、sha256、fetched_at |
