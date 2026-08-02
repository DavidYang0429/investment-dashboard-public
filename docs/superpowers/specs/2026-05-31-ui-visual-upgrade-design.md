# UI 视觉升级设计文档

**日期：** 2026-05-31
**目标：** 消除界面廉价感，升级为"午夜宝石"配色 + 磨砂玻璃质感风格

---

## 设计方向

**视觉风格：** 磨砂玻璃（Apple/Linear 风）——深色渐变背景、半透明毛玻璃卡片、更大圆角、柔和边框
**配色主题：** 午夜宝石——深蓝黑底色 + 琥珀金高亮关键数字，Inter 超粗字重

---

## 第一阶段：全局 CSS 变量

替换 `:root` 里的变量，整站统一生效。

| 变量 | 改前 | 改后 |
|------|------|------|
| `--bg` | `#070c14` | `#060b18` |
| `--bg2` | `#0c1520` | `#0d1526` |
| `--bg3` | `#111d2b` | `rgba(255,255,255,0.04)`（玻璃卡片背景） |
| `--bg4` | `#192636` | `rgba(255,255,255,0.06)` |
| `--border` | `#1c2d3f` | `rgba(255,255,255,0.07)` |
| `--border2` | `#26394f` | `rgba(255,255,255,0.11)` |
| `--text` | `#dce8f5` | `#f0f4ff` |
| `--text2` | `#6b8aaa` | `#6b7280` |
| `--text3` | `#354e66` | `#3a5270` |
| `--green` | `#34d399` | `#10b981` |
| `--red` | `#f87171` | `#ef4444` |
| `--blue` | `#60a5fa` | `#60a5fa`（保留，降为辅助色） |
| `--gold`（新增） | — | `#f59e0b` |
| `--gold-bg`（新增） | — | `rgba(245,158,11,0.1)` |

**字重：** `card-value` 和大数字从 `font-weight: 700` 升为 `800`，`letter-spacing` 从 `-0.5px` 收紧至 `-1px`

**背景：** `body` 背景改为渐变：`linear-gradient(160deg, #0d1526 0%, #080e1c 100%)`

---

## 第二阶段：组件精修

### 1. 汇总卡片（`.card`）

- 背景改为 `rgba(255,255,255,0.04)` + `backdrop-filter: blur(10px)`
- 边框改为 `rgba(255,255,255,0.08)`，圆角从 `12px` 升至 `14px`
- 顶部加 `2px` 彩色细线（正收益卡片绿线，今日涨跌卡片金线，中性卡片白线渐变）
  - 实现：`position: absolute; top: 0; height: 2px; background: linear-gradient(90deg, <color>, transparent)`
- `.card-label`：字号从 `11px` 降至 `9px`，`letter-spacing` 加大至 `1.2px`
- `.card-value`：`font-weight: 800`，`letter-spacing: -1px`
- `.card-sub`：今日涨跌改用 `--gold` 颜色

### 2. 持仓表格（`table`）

- `th`：`letter-spacing` 加大至 `1px`，字号 `10px`，`border-bottom` 改为 `rgba(255,255,255,0.06)`
- `td`：`border-bottom` 改为 `rgba(255,255,255,0.04)`
- `.sym`：`font-weight: 800`，`letter-spacing: -0.3px`
- 盈亏金额列（P&L）改用 `--gold` 颜色（正收益时），字重 `700`
- 涨跌百分比（`changePct`）移到现价下方作为第二行，字号 `11px`（需修改 `renderHoldings()` 中现价列的 HTML 结构，将 price 和 changePct 合并到同一个 `<td>` 内分两行显示）

### 3. 顶部 Header

- `background` 改为 `rgba(6,11,24,0.90)`
- `backdrop-filter: blur(16px)`（从 `12px` 升至 `16px`）
- `border-bottom` 改为 `rgba(255,255,255,0.07)`
- 主按钮（`+ 添加交易`）背景色从 `--blue` 改为 `--gold`，文字色 `#0a0500`，字重 `800`
- 次要按钮（`刷新行情`）边框改为 `rgba(255,255,255,0.08)`

---

## 实施顺序

1. 修改 `:root` CSS 变量（含新增 `--gold`、`--gold-bg`）
2. 更新 `body` 背景渐变
3. 更新 `.card` 样式（含顶部彩色线逻辑）
4. 更新 `table / th / td / .sym` 样式
5. 更新 `.header` 和主按钮样式
6. 全局检查：确认绿/红配色在行情数据中显示正常

---

## 不在本次范围内

- 图表配色（Chart.js / lightweight-charts 主题）
- 模态框内部布局
- 移动端适配调整
- 加密货币 / 存款 / 工具页的组件
