# OpenFlow for Obsidian

本地优先的知识工作系统插件。基于公开资料独立实现，不是原版 FLO.W Core，不包含账号、授权、在线更新或任何联网服务。

## 它是什么

用一套受限的对象模型管理整库：

- 五种对象：笔记 `Note` / 任务 `Task` / 项目 `Project` / 领域 `Area` / 信息 `Info`，靠笔记属性 `FLO.W` 标记；
- 自动路由：改 `FLO.W`、`Status`、`笔记类型` 自动移动到对应目录；把文件拖进已登记目录自动补属性；
- 六页签面板（动作 / 速记 / 收藏 / 创作 / 专注 / 打卡），报表与行动是两个独立标签页；
- 全部数据落在本地 Markdown 的 frontmatter 与正文里，可被任何工具读取。

## 安装

**手动安装（拿到 zip 就用这个）**

1. 解压 `openflow-0.1.0.zip`，把里面的 `main.js`、`manifest.json`、`styles.css` 放到
   `<vault>/.obsidian/plugins/openflow/`；
2. 在 `<vault>/.obsidian/community-plugins.json` 里加入 `"openflow"`（文件不存在就新建：
   `["openflow"]`）；
3. 重启 Obsidian，在 `设置 → 第三方插件` 确认 OpenFlow 已启用；手机端从底部工具栏的
   ☰ 菜单里点「OpenFlow 面板」即可打开。

**从源码部署（开发者）**

```bash
npm install
scripts/deploy.sh                  # 默认装到 /sdcard/Documents/测试版
scripts/deploy.sh "/path/to/vault"  # 或指定库
```

## 功能

| 模块 | 内容 |
| --- | --- |
| 动作面板 | 常用 / 新建 / 当前页 / 通用四组按钮，右键加入常用、拖拽排序 |
| 速记 | 回车即存，写入当天日笔记「快速捕捉」；时间线 + 月历回看；转为任务/笔记；独立小窗 |
| 专注 | 圆环番茄计时，暂停/终止/取消，绑定当前文档，小窗，按文档统计 |
| 打卡 | 清单 / 周格视图，可补打近 7 天，连续天数，写入日笔记「今日打卡」 |
| 创作 | 草稿暂存、按文档的写作目标、限时写作冲刺 |
| 收藏 | 分组收藏 + 最近打开 |
| 报表 | 总览 / 任务 / 项目 / 笔记 / 剪藏 / 领域 / 时间（打卡、番茄、倒数、人生余额/曲线、字数、活跃时段） |
| 行动 | 今日 / 未来 / 剪藏 / Markdown checkbox，直接完成、排期、改状态 |
| 设置 | 默认设置、自动路由规则、侧边组件、报表、模板、提醒、倒数纪念、人生配置、诊断 |

## 数据模型（简版）

```yaml
---
FLO.W: [Task]
Status: Doing
计划开始: 2026-12-11T09:00
关联领域: ["[[领域/学习]]"]
---
```

目录约定：`主页/`、`笔记/{Log,Ask,Exp,How,Idea,Ref}/`、`任务/{待处理,已完成}/`、
`项目/{待处理,已完成}/`、`领域/`、`信息/{待处理,已完成}/`、`工具/`、`Inbox/`。

## 开发

```bash
npm install
npm run build        # esbuild → main.js
npm test             # mock Obsidian + jsdom 测试
```

- `src/model.js` 纯函数（日期、路由、字数、连续天数）
- `src/core.js` 库操作（索引、路由、对象创建、速记、打卡、专注、模板、诊断）
- `src/main.js` 插件生命周期、命令、事件
- `src/panel.js` 六页签面板
- `src/reports.js` 报表与行动页
- `src/settings.js` 设置中心

## 已知取舍

- 不实现原版的付费激活、在线更新、云同步、多设备记录合并；数据只在本库。
- 不使用硬链接写入保护（改用 Obsidian Vault API 的串行写入 + 同名检测）。
- 移动端不提供跨应用悬浮小窗，用应用内弹窗代替。

## 验证状态（2026-12-11，Android 真机）

- Obsidian 加载插件正常；报表总览 / 时间页 / 人生余额、行动页、设置中心、六页签面板均在手机上打开并出真实数据。
- 行动页「完成」：文件移动到 `任务/已完成`、`Status: Done`、写入完成时间。
- 速记经 `obsidian://openflow?text=…` 协议端到端写入当日日笔记。
- 手机冷启动时若报表显示 0 个对象，点「刷新索引」；已加自动重建重试，重启一次 Obsidian 生效。
- 冷启动后六页签面板作为主标签页打开；速记写入、关联字段、「完成」归位均在真机验证。
- 测试：`node --test tests/*.test.js` → 69 用例，58 pass / 0 fail / 11 todo（todo 为已修复并转绿的回归用例）。
