# datasheet-mcp

给 AI 用的**器件手册检索与取证** MCP 服务。解决一个具体问题：AI 画原理图时"看起来读过手册"，其实参数是编的。

本服务把"读手册"变成可验证的动作——每个参数都能回到 **哪份 PDF、第几页、原文哪一句**。

---

## 1. 它做什么

| 能力 | 说明 |
|---|---|
| 找料 | 按型号/关键词查元件库，拿立创 C 编号、封装、库存、单价 |
| 取文 | 自动下载 datasheet，优先厂商官网原链，其次 LCSC 托管，最后立创 atta |
| 验型 | **来源优先**：器件页面挂的手册直接采用（多型号共用一份手册很常见）；型号匹配只作提示，不否决来源 |
| 读引脚 | 抽取引脚表（脚号/名称/类型/描述/页码）；**跨页表自动合并**；多封装器件可指定 package；无表格的手册退化为渲染图 |
| 读参数 | 按品类抽重点参数（Vin/Vout/压差/耐压/Rds(on)/结电容/热阻等），带 min/typ/max、条件与**行级页码**；跨页表自动合并 |
| 读章节 | `ds_section` 按 key 或标题片段取任意章节全文（Layout / Package / Detailed Description 等） |
| 读应用 | 取 Typical Application 章节文本 + 页面渲染图，供多模态复核 |
| 反查 | `ds_quote` 校验某段原文是否真在指定页，用于证明"没有编" |
| 免查规划 | 同型号多颗只查一次；通用阻容感默认不查，除非要求 ESR/漏电流等 |
| 库信息 | `ds_part_info` 从 EasyEDA 专业版库读取结构化参数描述（如"输出电流:300mA;PSRR:68dB@1kHz"） |
| 扫描件 | `ds_ocr` 做 OCR（tesseract + 中文包），实测 1.6s / 796 字符；`table=true` 按词坐标近似重建表格 |
| 无目录 PDF | 无内置目录时按页首行推断章节（扫描件会先 OCR），`ds_outline` / `ds_section` 仍可用 |

---

## 2. 实测性能（本机，2026-12）

| 环节 | 耗时 |
|---|---|
| 元件库检索（17 条结果） | 0.6 s |
| 下载 TI 官网 PDF（2.2 MB） | 0.4 s |
| 下载 LCSC 托管 PDF（1.2 MB） | 3.5 s |
| 解析 40 页 + 抽引脚/参数表 | 2.6 s |
| **单器件端到端（首次）** | **约 5~8 s** |
| **单器件端到端（缓存命中）** | **约 1~3 s** |

三个案例全部跑通：TPS5430（40 页中文手册，8 引脚全对）、TLV70233（SOT-23-5，5 引脚）、AO3400（6 页国产手册，无 TOC，走渲染兜底）。

---

## 2.5 取文优先级（实测）

```
1. JLCPCB partdetail 页里的厂商官网直链      （tier 0，最快最可信）
2. LCSC 商品页的 datasheet.lcsc.com 托管 PDF （tier 1）
3. 立创 atta 托管 PDF                        （tier 2）
4. JLCPCB OSS                                （tier 3）
5. Bing 搜到的厂商 PDF 直链                   （tier 5，兜底）
6. Bing 搜到的立创 /datasheet/ 页里的 atta PDF （tier 5，兜底）
```

国产芯片（如杰理 AC7006F8）立创详情页常不挂手册，但商城的 `item.szlcsc.com/datasheet/<MPN>/<id>.html` 页会挂，搜索引擎能把这一层翻出来。

## 3. 架构

```
MCP 工具层 (server.mjs)
   ├─ ds_search / ds_plan          选型与覆盖规划
   ├─ ds_fetch / ds_outline        取文与目录
   ├─ ds_pinout / ds_keyparams     引脚与参数
   ├─ ds_app                       典型应用
   └─ ds_quote                     引文反查

业务层 (core.mjs)
   ├─ 定位 C 编号 → 多源取 PDF → 型号一致性校验 → 缓存(+SHA256)

取文层 (sources.mjs)
   ├─ JLCPCB 元件库 API            型号/库存/价格
   ├─ JLCPCB partdetail 页         厂商官网直链
   ├─ LCSC product-detail 页        datasheet.lcsc.com 托管 PDF
   └─ 立创 atta                    兜底

解析层 (pdf_engine.py, PyMuPDF)
   ├─ PDF 内置目录 → 章节页码 + 标题纵坐标
   ├─ 按纵坐标切分同页多章节（TI 把 5.1/5.2/5.3 放同一页）
   ├─ find_tables 抽表 + 表头两行合并 + MIN/TYP/MAX 合并单元格拆分
   ├─ 跨页续表合并（表头指纹 + 列数校验 + 行级页码）
   ├─ 多封装引脚表按 package 选列（LQFP48 / LQFP64 / BGA…）
   └─ 中英文表头/标题双支持
```

---

## 4. 安装

```bash
npm install
python -c "import fitz; print(fitz.__doc__)"   # 需要 PyMuPDF
```

环境变量：

| 变量 | 默认 | 说明 |
|---|---|---|
| `DS_PYTHON` | `python` | Python 解释器路径 |
| `TESSDATA_PREFIX` | 自动探测 | OCR 语言包目录（必须是纯英文路径） |
| `EDA_CLI` | `easyeda` | EasyEDA CLI 可执行文件 |

### 可选：OCR（扫描件）

```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup-ocr.ps1
```

脚本会装 tesseract（winget）并把 `eng/osd/chi_sim` 放到 `%LOCALAPPDATA%\datasheet-mcp\tessdata`。
**注意**：tesseract 在 Windows 上打不开非 ASCII 路径，语言包必须放在英文目录。

---

## 5. 接入 MCP 客户端

复制 `mcp.json.example`，把 `args` 改成你机器上的绝对路径：

```json
{
  "mcpServers": {
    "datasheet-mcp": {
      "command": "node",
      "args": ["C:/path/to/datasheet-mcp/src/server.mjs"],
      "env": { "DS_PYTHON": "python" }
    }
  }
}
```

---

## 6. 工具返回示例

`ds_pinout`（TPS5430，中文手册第 3 页）：

```json
{
  "lcsc": "C9864",
  "pins": [
    {"pin": "1", "name": "BOOT", "type": "O", "desc": "高侧 FET 栅极驱动器的升压电容器…", "page": 3},
    {"pin": "2,3", "name": "NC", "type": "—", "desc": "内部未连接。", "page": 3},
    {"pin": "4", "name": "VSENSE", "type": "I", "desc": "反馈电压…", "page": 3},
    {"pin": "8", "name": "PH", "type": "I", "desc": "高侧功率 MOSFET 源极…", "page": 3},
    {"pin": "", "name": "DAP", "type": "—", "desc": "GND 脚必须连到外露焊盘…", "page": 3}
  ]
}
```

`ds_keyparams`（AO3400）：

| 参数 | min | typ | max | 单位 | 条件 | 页 |
|---|---|---|---|---|---|---|
| RDS(ON) | 18 | | 28 | mohm | VGS=10V, ID=5.8A | 1 |
| VGS(th) | 0.65 | 1.05 | 1.45 | V | VDS=VGS, ID=250uA | 1 |
| Qg | | 6 | 7 | nC | VDS=15V, VGS=4.5V | 1 |

---

## 7. 关键设计决策

**Q：为什么不整本 PDF 喂给模型？**
40 页约 3 万 token，且表格错位后模型更容易读错。先给目录，再只取 1~3 页关键表，速度差 10 倍，准确率更高。

**Q：怎么证明"真的读过"？**
不能证明模型读过，只能证明**引用的原文确实存在于该 PDF 该页**。`ds_quote` 做的就是这件事：命中＝有出处，未命中＝不许写。这是可被第三方复现的。

**Q：怎么判断一份手册是不是这个器件的？**
以**来源**为准，不以标题为准：

- 来自器件自己的页面（JLC 详情页、LCSC 商品页、立创 `/datasheet/` 预览页）→ 直接采用，因为厂商/立创把这份 PDF 挂在这个器件下。
- 来自搜索引擎 → 需要正文里能找到型号（支持系列手册的前缀匹配）。
- `mpn_match` 字段只是提示：多封装、多型号器件常共用一份手册（如 AC7006F 手册覆盖 AC7006F8），正文里没有完整型号不代表手册不是它的。

**Q：为什么保留多源回退？**
厂商站不稳定——实测 ST 超时、Microchip/Nexperia 直接 403。只依赖官网会大面积失败。

---

## 8. 引脚与表格识别注意事项（重要）

这一节是实际用 TWS 网表跑出来的经验，直接影响"原理图会不会画错"。

1. **引脚优先看渲染图**：`ds_pinout` 同时返回解析表格和 `rendered` 图。表格解析失败或字段可疑时，**以图为准**；不要让 AI 只凭表格连线。
2. **扫描件的 OCR 表格不作数**：`ds_ocr(table=true)` 是坐标聚类结果，图文混排页会错列，只能快速浏览结构。
3. **多封装器件必须传 `package`**：不传时默认取第一列，可能拿到别的封装（如 LQFP48 器件拿到 BGA 球号）。返回里的 `package_used` 可用于核对。
4. **表头不一定在第一行**：国产规格书常把表头放在第 2~3 行，工具在前 4 行内查找；仍失败时看渲染图。
5. **同页多个表不合并**：绝对最大值 / ESD / 推荐工作条件常挤在同一页，工具不会把它们混成一张表；只有**跨页续表**才合并。
6. **章节识别有三级回退**：PDF 内置目录 → 点线目录（Maxim/ADI/国产老式手册）→ 页首行推断。返回的 `source` 字段会标明用的哪一级，可信度依次下降。
7. **立创没挂手册时**：`ds_fetch(ident, url="厂商 PDF 直链")` 可绕过检索直接入库（国产芯片常见）。
8. **NC 脚与散热焊盘以图为准**：NC、(DAP)、(pad)、多脚合并（`4,pad`）在不同手册写法不同，必须对照 package outline。

## 8.5 失败必须上报（给使用本服务的 AI 的硬性要求）

工具返回"失败"或"降级"时，**必须原样告诉用户**，不得静默跳过、不得用记忆补参数。

| 情况 | 必须怎么说 | 不得怎么做 |
|---|---|---|
| 手册完全没找到 | "**XX 型号未找到 datasheet**"，附 C 编号、已尝试的来源（详情页/立创手册页/搜索）、建议动作（找原厂/手动给链接） | 跳过不提、假装读过 |
| 手册找到但引脚表解析失败 | "引脚表**解析失败**，已渲染第 N 页图，请核对图片" | 只给部分引脚却不说明缺失 |
| 手册找到但参数表为空 | "参数表未抽取到，手册可能是规格书或扫描件" | 用"典型值"或经验值填空 |
| 型号匹配为 false | "手册正文未出现该型号（可能是系列手册），已按来源采用，请确认适用性" | 当作完全匹配 |
| OCR 结果被使用 | 标注"OCR 识别，可能有误" | 把 OCR 表格当准确数据 |
| 器件被判"免查" | 说明依据（阻容基础参数来自 BOM） | 把免查当成"已知全部参数" |

统一措辞模板：

```
未获取：<型号>（<C编号>）
已尝试：JLC 详情页 / LCSC 商品页 / 立创 datasheet 页 / Bing
建议：请提供原厂 PDF 链接，或执行 ds_fetch(ident="<型号>", url="<PDF直链>")
影响：<该器件哪些参数/引脚无法确认>
```

详见 `SKILL` 侧的使用约定：**宁可报缺，不许编造**。

## 9. 已知局限

1. **扫描件**：无文字层时 `is_scanned=true`。装了 `tesseract` 可用 `ds_ocr` 取文字与近似表格；**图文混排页的表格重建质量一般**（列会错位），引脚/参数仍建议以渲染图为准。
2. **表格合并的边界**：靠"表头指纹兼容 + 列数 + 页邻接"判断续表，若续页表头大面积改词（交集 < 60%），会退回为两张表。
3. **同名多后缀**：按 MPN 精确缓存，但手册可能只覆盖系列（如 TPS5430/TPS5431 共用一份），参数需按型号行取。
4. **多封装表**：默认取第一列，需显式传 `package`；封装名拼写差异靠模糊匹配，极端情况会选错列（返回 `package_used` 可核对）。
5. **免查判定是启发式**：品类识别依赖 `describe` 字段；BOM 不带品类时会保守地判定为"需要查"。
6. **LCSC 反爬**：页面结构变动会导致取文失败，需按 `sources.mjs` 的 tier 顺序补源。

---

## 9.5 许可证与商用（重要）

本仓库代码是 **MIT**，但依赖里有一个关键例外：

| 组件 | 许可证 | 商用 |
|---|---|---|
| 本仓库代码 | **GPL-3.0** | ✅（需开源） |
| **PyMuPDF** | **AGPL-3.0 或 Artifex 商业许可** | ⚠️ 有条件 |
| @modelcontextprotocol/sdk / zod | MIT | ✅ |
| tesseract（可选） | Apache-2.0 | ✅ |

PyMuPDF 的 AGPL 意味着：

- **分发软件**时必须公开完整源码并以 AGPL 授权；
- **做成在线服务（SaaS）**时，也要向使用者提供完整源码；
- 想闭源商用，需要向 Artifex 购买商业许可。

本项目的 `find_tables()` 和页面渲染都依赖 PyMuPDF，换成 pdfplumber 等 MIT 库会明显损失表格抽取质量。

详细对照（含各使用场景判断与替代方案）见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。这是工程整理，不是法律意见，商用前请让法务确认。

## 10. 验收

逐条可复现的检查表见 [ACCEPTANCE.md](ACCEPTANCE.md)，含环境自检、功能验收、边界场景（跨页表、多封装、无目录小手册、中文手册、手册错配）与数据一致性。

版本变更见 [CHANGELOG.md](CHANGELOG.md)，开发与贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 11. 目录

```
datasheet-mcp/
├── src/
│   ├── server.mjs        MCP 工具定义
│   ├── core.mjs          取文主流程 + 重点参数筛选
│   ├── sources.mjs       检索/下载/多源回退
│   ├── policy.mjs        查不查的判定 + BOM 覆盖计划
│   ├── cache.mjs         缓存/哈希/路径
│   ├── bridge.mjs        调用 Python 引擎
│   └── pdf/py/pdf_engine.py  PDF 解析引擎
├── test/
│   ├── smoke.mjs         单器件全链路冒烟
│   ├── cases.mjs         三个器件案例 + BOM 计划
│   └── mcp-smoke.mjs     MCP 协议握手测试
└── cache/                运行时生成（PDF/元数据/渲染图/报告）
```
