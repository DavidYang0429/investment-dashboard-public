# UI 视觉升级实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将界面升级为"午夜宝石"配色 + 磨砂玻璃质感，消除廉价感

**Architecture:** 全部改动集中在 `index.html` 单文件内——先替换 `:root` CSS 变量（整站生效），再精修 Header / 汇总卡片 / 持仓表格三个核心组件，最后更新 `renderHoldings()` 中总盈亏列的样式类。无需新建文件。

**Tech Stack:** 原生 HTML/CSS/JS，无构建工具。用浏览器直接打开 `index.html` 验证（或访问 Vercel 预览）。

---

## Task 1: 替换 CSS 变量 + 新增 --gold

**Files:**
- Modify: `index.html:16-32`

- [ ] **Step 1: 替换 `:root` 块**

将 `index.html` 第 16–32 行的 `:root` 块整体替换：

```css
:root {
    --bg:       #060b18;
    --bg2:      #0d1526;
    --bg3:      rgba(255,255,255,0.04);
    --bg4:      rgba(255,255,255,0.06);
    --border:   rgba(255,255,255,0.07);
    --border2:  rgba(255,255,255,0.11);
    --text:     #f0f4ff;
    --text2:    #6b7280;
    --text3:    #3a5270;
    --green:    #10b981;
    --green-bg: rgba(16,185,129,0.09);
    --red:      #ef4444;
    --red-bg:   rgba(239,68,68,0.09);
    --blue:     #60a5fa;
    --blue-bg:  rgba(96,165,250,0.09);
    --gold:     #f59e0b;
    --gold-bg:  rgba(245,158,11,0.10);
}
```

- [ ] **Step 2: 更新 body 背景为渐变**

将 `index.html` 第 36 行：
```css
background: var(--bg);
```
改为：
```css
background: linear-gradient(160deg, #0d1526 0%, #080e1c 100%);
background-attachment: fixed;
```

- [ ] **Step 3: 在浏览器打开 index.html，验证背景已变深蓝渐变，全站边框由硬色变为半透明**

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "style: update CSS variables to midnight gem theme + add --gold"
```

---

## Task 2: Header 样式

**Files:**
- Modify: `index.html:43-56` (`.header`, `.header h1`)
- Modify: `index.html:103-104` (`.btn-blue`)

- [ ] **Step 1: 更新 `.header` 样式**

将第 44–46 行：
```css
background: rgba(7,12,20,0.85);
backdrop-filter: blur(12px);
border-bottom: 1px solid var(--border);
```
改为：
```css
background: rgba(6,11,24,0.90);
backdrop-filter: blur(16px);
border-bottom: 1px solid rgba(255,255,255,0.07);
```

- [ ] **Step 2: 更新 `.header h1` 字重**

将第 56 行：
```css
.header h1 { font-size: 19px; font-weight: 800; letter-spacing: -0.5px; white-space: nowrap; }
```
改为：
```css
.header h1 { font-size: 18px; font-weight: 900; letter-spacing: -0.8px; white-space: nowrap; }
```

- [ ] **Step 3: 将主按钮 `.btn-blue` 改为琥珀金**

将第 103–104 行：
```css
.btn-blue { background: var(--blue); color: #05101e; font-weight: 700; box-shadow: 0 0 0 0 rgba(96,165,250,0); }
.btn-blue:hover { opacity: 1; box-shadow: 0 0 20px rgba(96,165,250,0.3); }
```
改为：
```css
.btn-blue { background: var(--gold); color: #0a0500; font-weight: 800; box-shadow: 0 0 0 0 rgba(245,158,11,0); }
.btn-blue:hover { opacity: 1; box-shadow: 0 0 20px rgba(245,158,11,0.35); }
```

- [ ] **Step 4: 验证**

浏览器刷新，检查：
- Header 毛玻璃感更强
- 标题字重更粗
- "+ 记录交易" / "+ 添加账户" 等主按钮变为琥珀金色

- [ ] **Step 5: Commit**

```bash
git add index.html
git commit -m "style: header blur + font weight + gold primary button"
```

---

## Task 3: 汇总卡片组件

**Files:**
- Modify: `index.html:119-130` (`.card`, `.card-label`, `.card-value`, `.card-sub`)

- [ ] **Step 1: 更新 `.card` 样式为磨砂玻璃**

将第 119–130 行替换：
```css
.card {
    background: rgba(255,255,255,0.04);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 14px;
    padding: 18px 20px;
    box-shadow: 0 2px 16px rgba(0,0,0,0.4);
    transition: all 0.2s;
    position: relative;
    overflow: hidden;
}
.card::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 2px;
    background: linear-gradient(90deg, rgba(245,158,11,0.5), transparent);
}
.card:hover { border-color: rgba(255,255,255,0.13); box-shadow: 0 4px 24px rgba(0,0,0,0.5); }
.card-label { font-size: 9px; color: var(--text2); margin-bottom: 10px; text-transform: uppercase; letter-spacing: 1.2px; font-weight: 700; }
.card-value { font-size: 26px; font-weight: 800; line-height: 1; letter-spacing: -1px; font-variant-numeric: tabular-nums; }
.card-sub { font-size: 11px; margin-top: 8px; color: var(--text2); font-weight: 500; }
```

- [ ] **Step 2: 验证**

浏览器刷新，检查汇总卡片：
- 卡片有半透明磨砂背景
- 顶部有金色细线
- 数字更大更粗，间距收紧

- [ ] **Step 3: Commit**

```bash
git add index.html
git commit -m "style: summary cards glassmorphism + gold top line + heavier font"
```

---

## Task 4: 持仓表格样式

**Files:**
- Modify: `index.html:274-295` (`table`, `th`, `td`, `.sym`, `.sym-name`, `.sub`)

- [ ] **Step 1: 更新表格样式**

将第 274–295 行替换：
```css
/* ── Table ── */
table { width: 100%; border-collapse: collapse; }
th {
    padding: 10px 16px;
    text-align: right;
    font-size: 10px;
    font-weight: 700;
    color: var(--text3);
    text-transform: uppercase;
    letter-spacing: 1px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
    white-space: nowrap;
    background: rgba(0,0,0,0.15);
}
th:first-child { text-align: left; }
td { padding: 14px 16px; text-align: right; font-size: 13px; border-bottom: 1px solid rgba(255,255,255,0.04); vertical-align: middle; font-variant-numeric: tabular-nums; }
td:first-child { text-align: left; }
tr:last-child td { border-bottom: none; }
tr:hover td { background: rgba(255,255,255,0.025); }
.sym { font-weight: 800; font-size: 14px; color: var(--text); letter-spacing: -0.3px; }
.sym-name { font-size: 11px; color: var(--text3); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 120px; }
.sub { font-size: 11px; color: var(--text2); margin-top: 2px; }
```

- [ ] **Step 2: 验证**

浏览器刷新并查看持仓表格，检查：
- 表头边框变为半透明细线
- 表格行间隔线更轻
- Ticker 符号（AAPL / NVDA 等）字重 800，字间距收紧

- [ ] **Step 3: Commit**

```bash
git add index.html
git commit -m "style: table th/td borders to semi-transparent, sym font-weight 800"
```

---

## Task 5: 总盈亏列改用琥珀金

**Files:**
- Modify: `index.html` — 添加 `.pnl-pos` CSS 类（在 `.pos` 定义附近）
- Modify: `index.html:2570-2574` — `renderHoldings()` 总盈亏列

- [ ] **Step 1: 在 CSS 区域添加 `.pnl-pos` 类**

在第 298–300 行（`.pos` / `.neg` / `.neu` 定义处）后添加：
```css
.pnl-pos { color: var(--gold); font-weight: 700; }
```

- [ ] **Step 2: 更新 renderHoldings() 的总盈亏列**

将第 2570–2574 行：
```js
<td>
    ${totalPnl != null
        ? `<div class="${cc(totalPnl)}">${fmt$(totalPnl)}</div>`
        : `<div class="${cc(pos.realizedGain)}">${fmt$(pos.realizedGain)} <span style="color:var(--text3);font-size:11px">${t('stk_realized')}</span></div>`}
</td>
```
改为：
```js
<td>
    ${totalPnl != null
        ? `<div class="${totalPnl > 0 ? 'pnl-pos' : 'neg'}">${fmt$(totalPnl)}</div>`
        : `<div class="${pos.realizedGain > 0 ? 'pnl-pos' : cc(pos.realizedGain)}">${fmt$(pos.realizedGain)} <span style="color:var(--text3);font-size:11px">${t('stk_realized')}</span></div>`}
</td>
```

- [ ] **Step 3: 验证**

浏览器刷新并查看持仓表格，检查：
- 总盈亏列正值显示为琥珀金色（而非绿色）
- 负值仍为红色

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "style: total P&L column uses gold for positive values"
```

---

## 完成后整体验收

- [ ] 打开浏览器检查所有 Tab（总览 / 美股 / 加密 / 存款 / 工具）
- [ ] 确认移动端视图（DevTools 模拟 375px）没有布局错位
- [ ] 确认绿色（涨）/ 红色（跌）的行情数字仍然正常显示
- [ ] 确认金额隐藏按钮（👁）仍然生效
