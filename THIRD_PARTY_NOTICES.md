# 第三方组件与许可证

本仓库自身代码采用 **GPL-3.0**（见 LICENSE）。它依赖的组件许可证不同，**商用前必须看这一页**。

> GPL-3.0 与 AGPL-3.0 是兼容的（FSF 认可）。但 AGPL 更严格，两者组合后整体应按 AGPL-3.0 分发——也就是说，只要还在用 PyMuPDF，**最终对外分发或提供在线服务的整体许可证就是 AGPL-3.0**。

## 依赖清单

| 组件 | 版本 | 许可证 | 是否允许商用 | 说明 |
|---|---|---|---|---|
| PyMuPDF（fitz） | 1.26.x | **AGPL-3.0 或 Artifex 商业许可**（双许可） | ⚠️ 有条件 | 见下节 |
| @modelcontextprotocol/sdk | 1.32.x | MIT | ✅ | |
| zod | 3.25.x | MIT | ✅ | |
| tesseract（可选，OCR） | 5.x | Apache-2.0 | ✅ | 外部程序，非代码依赖 |

## PyMuPDF 的 AGPL-3.0 意味着什么

PyMuPDF 由 Artifex 提供双许可：

1. **AGPL-3.0**：免费使用，但有两个硬约束
   - 分发本软件时，必须一并提供完整源码，并以 AGPL 授权
   - **通过网络提供服务（SaaS / 在线 API）时，也必须向使用者提供完整源码**
2. **Artifex 商业许可**：付费，可闭源商用

### 对本项目的实际影响

| 使用场景 | 是否可以按 AGPL 用 | 建议 |
|---|---|---|
| 个人学习、内部工具 | ✅ | 无需处理 |
| 开源项目（AGPL 兼容） | ✅ | 保留本声明、公开源码 |
| 卖硬件、卖技能服务（不卖软件） | ⚠️ 视分发方式 | 只要不分发二进制、不提供在线服务，通常不触发 |
| 打包成商业软件分发 | ❌ 除非开源整个软件 | 购买 Artifex 商业许可 |
| 做成在线 API / SaaS | ❌ 必须开源服务端 | 购买商业许可或替换解析引擎 |

> 以上是工程视角的整理，不是法律意见。商用前请让法务确认，或直接联系 Artifex 询价。

## 如果要彻底避开 AGPL

把 PDF 解析从 PyMuPDF 换成 MIT/BSD 许可的库，代价是能力下降：

| 替代 | 许可证 | 能力损失 |
|---|---|---|
| pdfplumber + pdfminer.six | MIT | 无 `find_tables()`，表格需自己按坐标聚类；速度慢 3~10 倍 |
| pypdf | BSD-3 | 只能取文本，无表格、无渲染 |
| pdfium（pypdfium2） | Apache-2.0/BSD | 可渲染，但无表格抽取，需自己实现 |

本项目选择 PyMuPDF 是因为 `find_tables()` + 页面渲染是多源手册解析的核心能力。替换成上面任一方案，引脚表和参数表的抽取质量都会明显下降。

## 引用

- PyMuPDF 许可说明：https://pymupdf.readthedocs.io/en/latest/about.html#license
- Artifex 商业许可：https://artifex.com/licensing/
