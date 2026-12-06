# 贡献指南

## 环境

| 依赖 | 版本 | 说明 |
|---|---|---|
| Node.js | >= 18 | MCP 协议层（stdio） |
| Python | >= 3.9 | PDF 解析（PyMuPDF） |
| PyMuPDF | >= 1.23 | `pip install pymupdf`；`find_tables` 依赖新版 |
| EasyEDA 专业版 | 可选 | `ds_part_info` 需要 daemon 在运行 |

```bash
npm install
python -c "import fitz; print(fitz.__doc__)"
```

## 目录职责

| 文件 | 职责 | 改这里意味着 |
|---|---|---|
| `src/server.mjs` | 工具定义、入参 schema、错误包装 | 新增/修改对外能力 |
| `src/core.mjs` | 取文流程、缓存、重点参数筛选 | 改主流程 |
| `src/sources.mjs` | 检索与下载、多源回退 | 新增数据源 |
| `src/policy.mjs` | 查不查的判定、BOM 覆盖计划 | 改规则 |
| `src/pdf/py/pdf_engine.py` | 章节定位、表格抽取、跨页合并 | 改解析算法 |

原则：**解析放在 Python，编排放在 Node**。不要在 Node 里做 PDF 处理，也不要在 Python 里发网络请求。

## 测试

```bash
node test/mcp-smoke.mjs   # 协议层，不需要网络
node test/smoke.mjs TPS5430
node test/cases.mjs       # 4 个案例，需要网络
```

新增解析能力时，至少验证：

1. 有目录的大手册（如 TPS5430）
2. 无目录的小手册（如 AO3400）
3. 跨页表 / 多封装表（如 STM32F103C8T6）
4. 中文手册

## 新增数据源

1. 在 `sources.mjs` 写取文函数，返回 `[{url, tier}]`，`tier` 越小优先级越高
2. 在 `core.mjs` 的 `ensurePdf` 里合并进 `links` 并排序
3. 确保失败可降级（返回空数组，不抛异常）
4. 在 README 的"架构"里补一行

## 提交规范

```
<type>: <subject>

type: feat | fix | docs | test | refactor | chore
```

示例：`feat: 支持多封装引脚表按 package 选列`

## 注意

- 不要把下载的厂商 PDF 提交进仓库（`cache/` 已在 .gitignore）
- 工具返回的 JSON 必须可序列化，不要塞 Buffer / 类实例
- 日志一律走 `console.error`，stdout 只留给 MCP 协议
