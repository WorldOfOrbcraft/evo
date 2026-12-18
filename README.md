# Evo Atlas — 古地图与生命树

[打开应用](https://evo-lovat.vercel.app/evo/) · [当前定位与上传范围](docs/project-scope.md) · [目录说明](docs/repository-structure.md)

Evo Atlas 是双语深时探索应用。以全屏古地图和物种树为入口，切换地质年代、浏览来源分类、打开 Wikipedia 原文链接，并查看与所选类群可靠关联的化石证据。模型重建、采样记录、来源分类和系统发育假说保留各自的含义与局限。

## 当前交付

- **Vercel** 提供正式交互应用，路径为 `/evo/`。发布方式与现行归档以[部署说明](docs/vercel-deployment.md)为准。
- **GitHub Pages** 的项目介绍保留为历史页面，发布工作流已移除。
- **Wikipedia** 只交付条目链接与匹配依据，不抓取或转载摘要。候选匹配、未确认与可靠映射分别显示，见[链接数据说明](docs/wikipedia-col.md)。
- **节点地图** 按类群选择加载有来源、可靠分类绑定和兼容重建坐标的化石记录。无映射保持未知；记录数不代表真实多样性，见[查询契约](docs/node-map-query.md)。
- **本地创作** 通过受控 Turso 接口保存。旧正文、专题和导读已暂停公开交付；保存草稿不代表发布。原生工程保留，移动版本须单独验证。

## 开发与验证

使用 Node.js 22（见 `.nvmrc`）。锁文件冻结安装：

~~~powershell
rtk bun install --frozen-lockfile
rtk bun run dev
rtk bun run check
~~~

`bun run check` 一次跑完全部检查：严格类型检查、部署脚本语法、内容包校验、托管构建和性能预算。单项可用 `bun scripts/check.mjs --skip build,perf` 跳过。同一提交在同一操作系统上重复构建得到逐字节相同的 `site/evo`（构建时间取提交时间，或 `SOURCE_DATE_EPOCH` / `BUILD_TIMESTAMP`）。内容包与快照跨平台一致；Windows 与 Linux（Vercel）上虚拟模块的分块文件名不同，内容哈希相同。

| 前缀 | 用途 | 例子 |
| --- | --- | --- |
| `check`、`typecheck` | 仓库检查 | `check`、`check:scripts` |
| `build:*` | 构建网站 | `build:app`（托管应用，输出 `site/evo`）、`build:data` |
| `perf:*` | 性能测量与预算，见[性能说明](docs/performance.md) | `perf:check`、`perf:bundle`、`perf:pages`、`perf:data`、`perf:serve` |
| `data:*` | 数据构建、校验与快照核对（多数需要本地 `data/`） | `data:content-packs:validate`、`data:snapshot:verify` |
| `mobile:*` | 原生工程 | `mobile:build`、`mobile:sync` |

应用完整构建使用 `rtk bun run build`；它仍依赖当前冻结科学输入，不等于发布本地 Turso 草稿。修改应用、来源导入或原生工程时，按[贡献说明](CONTRIBUTING.md)运行对应检查。灭绝结算与地球系统事件的内容、审核流程和缺口见[灭绝结算说明](docs/extinction-ledger.md)。

## 维护入口

- [当前产品、目录与上传范围](docs/project-scope.md)、[前端架构](docs/frontend-architecture.md)、[发布检查](docs/release-checklist.md)。
- [节点内容标准](docs/node-presentation-standard.md)、[创作模板](docs/templates/node-presentation.md)、[本地 Turso 创作](docs/local-turso-authoring.md)。
- [数据方法](docs/data-methods.md)、[来源与许可证](DATA_LICENSES.md)、[第三方声明](THIRD_PARTY_NOTICES.md)、[隐私说明](PRIVACY.md)。
- [历史归档](archive/README.md)保留旧设计、迁移与审计。它们不代表当前在线功能；归档目录禁止进入网站产物。

软件采用 [MIT](LICENSE)；原创内容与第三方资料按 [内容许可](CONTENT_LICENSE.md) 和各自来源条款使用。引用见 [CITATION.cff](CITATION.cff)。

## English

Evo Atlas explores reconstructed paleogeography, source classification and fossil evidence. The application lives on [Vercel](https://evo-lovat.vercel.app/evo/); GitHub Pages is an introduction and entry point only. Wikipedia delivery contains original-article links, not summaries. Earlier node accounts and topic readers are retired from public delivery. Local Turso drafts, scientific source history and native projects are retained with their own validation and publication boundaries.
