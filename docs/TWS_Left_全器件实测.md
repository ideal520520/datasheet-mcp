# TWS_Left 全器件实测（41/41）

> 输入：C:\Users\26896\Desktop\TWS_Left.tel
> 日期：2026-12-06
> 环境：datasheet-mcp v0.3.4 / Node 24 / Python 3.9 + PyMuPDF 1.26

## 汇总

| 项 | 值 |
|---|---|
| 器件总数 | 41 |
| 取文成功 | 39 |
| 取文失败 | 2 |
| 有引脚表 | 2 |
| 有参数表 | 12 |
| 扫描件 | 5 |
| 命中缓存 | 34 |

## 全量明细

| # | 型号 | 封装 | 结果 | 引脚 | 参数行 | tier | 耗时 | 备注 |
|---|---|---|---|---|---|---|---|---|
| 1 | CGA0402X5R106M100GT | C0402 | OK | 0 | 0 | 1 | 3ms |  |
| 2 | CL05A105KO5NNNC | C0402 | OK | 0 | 0 | 1 | 3ms |  |
| 3 | CL05A105KA5NQNC | C0402 | OK | 0 | 0 | 1 | 3ms |  |
| 4 | FCC0402B104K160AT | C0402 | OK | 0 | 0 | 1 | 2ms | 型号未匹配(按来源采用) |
| 5 | CL05B103KB5NNNC | C0402 | OK | 0 | 0 | 1 | 2ms |  |
| 6 | CL05A105KP5NNNC | C0402 | OK | 0 | 0 | 1 | 4ms |  |
| 7 | GCM1555C1H120FA16D | C0402 | OK | 0 | 0 | 1 | 2ms |  |
| 8 | GCM1555C1H681JA16D | C0402 | OK | 0 | 0 | 1 | 2ms |  |
| 9 | GJM1555C1H2R7WB01D | C0402 | OK | 0 | 0 | 1 | 1ms |  |
| 10 | CGA0603X5R226M6R3JT | C0603 | OK | 0 | 0 | 1 | 1ms |  |
| 11 | HGC0603R5106M160NTHJ | C0603 | OK | 0 | 0 | 1 | 2ms |  |
| 12 | MX1.25mm-2P-LT | CONN-SMD_2P-P1_2 | OK | 0 | 0 | 1 | 2ms |  |
| 13 | LAIL-PZ2.54-4P-L | CONN-TH_LAIL-PZ2 | OK | 0 | 0 | 1 | 1ms |  |
| 14 | TXM24M0004322FBCDO00T | CRYSTAL-SMD_4P-L | OK | 0 | 20 | 1 | 1ms |  |
| 15 | 0603ESDA-05N | D0603-BI | OK | 0 | 31 | 1 | 2ms |  |
| 16 | BTR06D3-TP | D0603-BI | OK | 0 | 0 | 1 | 41ms | 型号未匹配(按来源采用) |
| 17 | RFANT5220110A0T | FILTER-SMD_L5_2- | OK | 0 | 0 | 1 | 39ms |  |
| 18 | LAIL-PZ2.54-2PX2-L | HDR-TH_LAIL-PZ2_ | OK | 0 | 0 | 1 | 1ms |  |
| 19 | GXNR4018S100MT | IND-SMD_L4_0-W4_ | OK | 0 | 11 | 1 | 2ms |  |
| 20 | BLM18EG221SN1D | L0603 | OK | 0 | 0 | 1 | 2ms |  |
| 21 | XL-3210SURUBC | LED-SMD_4P-L3_2- | OK | 0 | 0 | 1 | 1ms |  |
| 22 | MSM381A3729H9BPC | MIC-SMD_4P-L3_8- | FAIL | 0 | 0 | - | 2787ms | 未找到可下载的 datasheet：MSM381A3729H9BPC（详情页、立创手 |
| 23 | AC7006F8 | QFN-32_L4_0-W4_0 | OK | 0 | 50 | 4 | 1ms |  |
| 24 | 0402WGF0000TCE | R0402 | OK | 0 | 24 | 1 | 1ms | 型号未匹配(按来源采用) |
| 25 | 0402WGF1001TCE | R0402 | OK | 0 | 24 | 1 | 1ms | 型号未匹配(按来源采用) |
| 26 | 0402WGF1002TCE | R0402 | OK | 0 | 24 | 1 | 0ms | 型号未匹配(按来源采用) |
| 27 | 0402WGF1003TCE | R0402 | OK | 0 | 24 | 1 | 1ms | 型号未匹配(按来源采用) |
| 28 | 0402WGF3102TCE | R0402 | OK | 0 | 24 | 1 | 1ms | 型号未匹配(按来源采用) |
| 29 | FRC0402F1103TS | R0402 | OK | 0 | 0 | 1 | 1ms | 型号未匹配(按来源采用) |
| 30 | 0603WAF0000T5E | R0603 | OK | 0 | 0 | 1 | 1ms | 型号未匹配(按来源采用) |
| 31 | FRC0603F5101TS | R0603 | OK | 0 | 0 | 1 | 0ms | 型号未匹配(按来源采用) |
| 32 | SDCL1005C33NJTDF | L0402 | FAIL | 0 | 0 | - | 10314ms | 未找到可下载的 datasheet：SDCL1005C33NJTDF（详情页、立创手 |
| 33 | B5817W_C7420328 | SOD-123_L2_7-W1_ | OK | 0 | 16 | 1 | 9480ms |  |
| 34 | TPD1E0B04DPYR-TP | DFN1006-BI | OK | 0 | 0 | 1 | 15119ms |  |
| 35 | MK-12C02-G020 | SW-SMD_MK-12C02- | OK | 0 | 0 | 1 | 1ms | 型号未匹配(按来源采用) |
| 36 | Test-Point | Test-Point-0_5mm | OK | 0 | 0 | 1 | 1ms | 型号未匹配(按来源采用) |
| 37 | MAX98357AETE+T | TQFN-16_L3_0-W3_ | OK | 9 | 0 | 1 | 1ms |  |
| 38 | SI2301_C2891731 | SOT-23-3_L2_9-W1 | OK | 0 | 33 | 1 | 8200ms |  |
| 39 | TPS7A8001DRBR | VSON-8_L3_0-W3_0 | OK | 6 | 54 | 1 | 3ms |  |
| 40 | TS3425BA | SW-SMD_4P-L4_2-W | OK | 0 | 0 | 1 | 8724ms |  |
| 41 | TYPE-C 16PIN 2MD(073) | USB-C-SMD_TYPE-C | OK | 0 | 0 | 1 | 10421ms |  |

## 失败分析

- **MSM381A3729H9BPC**：未找到可下载的 datasheet：MSM381A3729H9BPC（详情页、立创手册页、网络搜索均失败）
- **SDCL1005C33NJTDF**：未找到可下载的 datasheet：SDCL1005C33NJTDF（详情页、立创手册页、网络搜索均失败）

MSM381A3729H9BPC：库里 3 个 C 编号，JLC 详情页 0 个 PDF、LCSC 商品页 0 个、Bing 0 结果 —— 公开渠道确实没有手册。
SDCL1005C33NJTDF：只有 OSS 签名链接（403）和 www.lcsc.com/datasheet（返回 HTML 反爬页）。

## 本轮为跑通 41 个器件修掉的问题

| # | 问题 | 现象 | 修复 |
|---|---|---|---|
| 1 | 坏 PDF 被当成有效 | MuPDF 报 xref 错误，3 个器件失败 | 下载后校验 %%EOF 且能被 probe 解析，否则换源 |
| 2 | 引擎输出混入告警 | engine bad JSON | 截取最外层 JSON 重试 |
| 3 | 网表型号带立创后缀 | B5817W_C7420328、SI2301_C2891731 搜不到 | 剥离 _C 数字后缀后再搜 |
| 4 | 国产器件无详情页手册 | AC7006F8 取不到 | Bing + 立创 datasheet 预览页兜底 |

## 结论

1. 41 个器件里 39 个能拿到手册，剩下 2 个是公开渠道确实没有。
2. 引脚表只对芯片类有效（U4 功放 9 脚、U5 LDO 6 脚）；阻容/连接器/开关的手册是规格书，本来没有引脚表。
3. 参数表对规格类手册有效（晶振 20 行、ESD 31 行、LDO 54 行、SoC 50 行）。
4. 阻容类 0 参数不是失败——参数在 BOM 的 describe 里，不需要手册。