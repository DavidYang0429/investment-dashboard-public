# 投资一览表

一个面向个人用户的开源投资组合与现金流看板，在同一页面追踪投资、稳健理财、存款和消费支出，并通过 Supabase 在不同设备之间同步数据。

> 本项目用于个人资产记录与可视化，不构成投资建议。行情数据可能延迟或暂时不可用，请勿将其作为交易下单依据。

## 主要功能

- **总览**：总资产、资产分布、综合收益、年度与月度收益摘要。
- **投资**：统一管理美股和加密货币，记录买卖、手续费、股息、持仓和收益走势。
- **股票风险与披露**：按当前正股市值权重计算相对 SPY 的两年周频 Beta，并按持仓查询 SEC 的 8-K、10-Q、10-K、6-K、20-F 等官方披露；选中文件后按需读取正文与重要附件，生成带原文链接的内容摘要。
- **稳健理财**：支持有交易代码的国债 ETF 等产品，也支持无公开代码的基金与银行理财；包含购买、赎回、资金来源和交易记录。
- **存款**：按国家或地区切换，再按银行分组展示活期、定期等账户，并计算利息。
- **消费支出**：记录消费时选择付款账户，保存后自动扣减对应银行账户余额。
- **行情与图表**：展示实时报价、资产配置、收益走势和 K 线图。
- **云端同步**：使用 Supabase Auth 登录；支持自动上传、跨设备拉取、实时更新、轮询兜底、失败重试和基于云端版本的原子冲突保护。
- **数据备份**：支持 JSON 导入、导出以及本地备份提醒。
- **中英文界面与响应式布局**：适配桌面浏览器和移动设备。

## 技术架构

```mermaid
flowchart LR
    Browser["浏览器 SPA<br/>index.html"] --> Local["LocalStorage<br/>本地数据"]
    Browser <--> Supabase["Supabase<br/>登录与云同步"]
    Browser --> API["Vercel Functions<br/>/api/*"]
    API --> Yahoo["Yahoo Finance<br/>行情与历史数据"]
    API --> SEC["SEC EDGAR<br/>公司披露"]
    API -.可选压缩.-> AI["Vercel AI Gateway<br/>结构化摘要"]
```

前端采用原生 HTML、CSS 和 JavaScript，不需要打包构建。图表及云服务 SDK 通过 CDN 加载：

- [Chart.js](https://www.chartjs.org/)
- [Lightweight Charts](https://tradingview.github.io/lightweight-charts/)
- [Supabase JavaScript](https://supabase.com/docs/reference/javascript/introduction)
- [html2canvas](https://html2canvas.hertzen.com/)
- [Vercel Functions](https://vercel.com/docs/functions)

## 目录结构

```text
.
├── index.html          # 单页应用、样式和核心业务逻辑
├── assets/
│   └── accessibility.js # 对话框、焦点和键盘交互
├── api/
│   ├── _market.js      # 行情接口共享校验、超时、并发与解析
│   ├── quote.js        # 最新报价
│   ├── history.js      # 历史收盘价与复权收盘价
│   ├── ohlc.js         # K 线数据
│   ├── sector.js       # 股票板块信息
│   ├── disclosures.js  # SEC 官方披露元数据
│   └── disclosure-summary.js # SEC 正文、附件与摘要
├── .claude/
│   └── server.js       # 本地静态服务器与 API 代理
├── docs/               # 设计与实施记录
└── vercel.json         # Vercel 构建和路由配置
```

## 本地运行

要求：Node.js 18 或更高版本。

```bash
git clone https://github.com/DavidYang0429/investment-dashboard-public.git
cd investment-dashboard-public
SEC_USER_AGENT="investment-dashboard admin@example.com" node .claude/server.js
```

请将示例邮箱替换为有效联系邮箱，然后打开 [http://localhost:8080](http://localhost:8080)。项目没有 npm 依赖，因此不需要执行 `npm install`。不要直接双击 `index.html` 进行完整功能测试，因为本地文件模式无法提供 `/api/*` 行情与披露接口。

### 提交前隐私检查

首次克隆后启用仓库内的提交钩子：

```bash
git config core.hooksPath .githooks
```

钩子会对暂存文件做脱敏检查，并阻止常见令牌、私钥、个人绝对路径、非 GitHub noreply 邮箱及本地配置文件进入提交。也可以随时执行 `node scripts/check-secrets.js --tracked` 检查当前 tracked 文件。

## 云端同步配置

当前应用连接 Supabase，未登录时数据只保存在浏览器 `localStorage`；登录后才会上传至云端。

云端需要一张启用 Row Level Security 的 `user_data` 表：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` | `uuid` | 主键，并关联 `auth.users.id` |
| `data` | `jsonb` | 用户的完整投资数据 |
| `updated_at` | `timestamptz` | 云端版本标识 |

RLS 策略必须限制为 `auth.uid() = user_id`，确保每个账号只能读取和修改自己的数据。Supabase Realtime 可选；未启用时，应用会在页面重新聚焦、网络恢复以及每隔 15 秒检查更新。

自动同步使用 `updated_at` 做条件更新：只有云端仍是本设备最后读取的版本时才会写入；如果其他设备已先更新，界面会要求用户明确选择保留本机或云端版本。导出数据包含 `schemaVersion`，旧版无版本数据会在加载时做兼容迁移。

如需连接自己的 Supabase 项目，请替换 `index.html` 中的 `SUPABASE_URL` 和 publishable key。Publishable key 可以出现在前端代码中，但不能使用 service role key，数据隔离必须依赖正确的 RLS 策略。

## 部署

项目已针对 Vercel 配置：

1. 将仓库导入 Vercel。
2. Framework Preset 选择 `Other`，无需 Build Command。
3. 保留仓库根目录作为项目目录。
4. 在 Vercel 环境变量中设置 `SEC_USER_AGENT`，格式为“应用名称 + 有效联系邮箱”，例如 `investment-dashboard admin@example.com`；SEC 会用它识别请求方，未配置时披露接口可能被拒绝。
5. 摘要接口默认使用中文规则提取，不产生模型费用；如需启用 AI 压缩，设置 `DISCLOSURE_AI_ENABLED=true`，接口会优先使用 Vercel 自动提供的 `VERCEL_OIDC_TOKEN` 调用 AI Gateway，默认模型为低成本的 `openai/gpt-5-nano`，也可用 `DISCLOSURE_AI_MODEL` 更换。Vercel 可能要求团队先完成付款方式验证才能解锁 Gateway 免费额度；未配置、未验证或调用失败时，页面会自动回退到 SEC 原文提取结果，不会留空。摘要接口默认按来源地址限制为每分钟 30 次请求，可通过 `DISCLOSURE_RATE_LIMIT_PER_MINUTE` 调整；该限制用于单个运行实例内的基础保护。
6. `vercel.json` 会部署 `index.html` 和六个 `/api/*` Serverless Functions，并将其他路径回退到单页应用。

## 数据与隐私

- 未登录时，投资数据只存储在当前浏览器。
- 登录后，完整数据会写入对应 Supabase 账号的 `user_data` 记录。
- 股票、基金和加密货币代码会发送到行情代理接口以获取市场数据。
- 当前正股持仓代码会按需发送到本项目的披露代理接口，再用于查询 SEC EDGAR；阅读状态仅保存在当前浏览器。
- 只有用户选中的公开 SEC 文件摘录会按需发送到 AI Gateway 做压缩摘要；持仓数量、成本、权重、Beta 和个人账户数据不会发送给模型，权重与 Beta 仍由浏览器本地拼接展示。
- 建议定期导出 JSON 备份；跨设备同步不能替代独立备份。
- 仓库以 MIT License 开源；公开代码不包含个人投资记录，使用者需自行配置并保护 Supabase、Vercel 等服务凭据。

## 行情说明

行情接口通过服务端代理访问 Yahoo Finance。该数据源可能受到市场休市、网络、频率限制或上游接口变更的影响。接口异常时，应用会保留最近一次成功获取的数据。

## 开源许可

本项目采用 [MIT License](LICENSE)。
