# OpenFlow · 任务系统 2.0 版

构建日期：2026-12-12。沿用插件 ID `openflow`、版本 `1.1.6`；这是本库自用构建，不是官方 Release。

## 安装

1. 先在测试库试用；本次未安装到正式知识库。
2. 已有 OpenFlow 时，先备份 `.obsidian/plugins/openflow/`（尤其 `data.json`），再禁用插件。
3. 把压缩包内 `openflow/` 的 `main.js`、`manifest.json`、`styles.css` 放进库的 `.obsidian/plugins/openflow/`，保留原 `data.json`，重新启用。
4. 新装或没有 `vaultMode` 的旧装默认进入安全适配模式；旧配置显式写了 `vaultMode: full` 时，在设置「任务系统 2.0」里点「启用安全适配模式」。

## 五步开始用

1. 设置 → 任务系统 2.0 → **建立任务仪表盘与模板**。生成两个模板和三个 Base；这是显式动作，启动时不会自动创建。
2. 命令面板搜「快速新建任务」，只填标题；任务默认 Inbox。需要时选项目或优先级。
3. 打开 `仪表盘/任务总览.base` 处理：今日任务、近期任务、逾期任务、收集箱、进行中、已推迟、已完成、已放弃。
4. 项目页 `## 3. 项目任务` 内嵌 Base，自动列出 `project` 指向它的任务；不需要再往项目里抄任务清单。
5. 番茄用河流面板（侧栏 Time River / 命令「番茄钟」）；河流继续记录实际时间，可选关联任务。

## 数据模型

任务 frontmatter：`type: task`、`status`（inbox/todo/doing/done/abandon）、`created`、`start_date`、`due_date`、`completed_date`、`priority`（Urgent/High/Normal/Low）、`project`、`area`。
项目 frontmatter：`type: project`、`status`（todo/doing/done/abandon）、`created`、`start_date`、`target_date`、`completed_date`、`priority`、`area`、`related_projects`。旧写法（Inbox、Doing、Waiting、Cancel、Active、Completed 等）读入时统一收口，迁移命令会写成新值。
日记 frontmatter：`FLO.W: [Note]`、`笔记类型: Diary`、`日记: true`、`创建时间`；文件在 `日记/年/月/YYYY-MM-DD.md`，标题＝周+农历+节气，正文 `📖 日记 / ✅ 待办 / 🌊 河流`。速记直接追加到 `📖 日记`；不再生成 FLOW 的日笔记（快速捕捉 / 今日打卡），打卡在适配模式只存插件数据。

规则：`Task.project` 只能放一个内链；项目聚合靠查询；完成任务写 `completed_date`，改回未完成会清空；文件名即标题。

## 边界与取舍

- 启动、保存设置与体检不创建系统目录、Base、AI 规则或领域页，不搬旧文件、不补旧属性、不迁移日记待办；旧迁移命令在适配模式隐藏。
- 领域不启用；自动路由不启用；项目完成不级联完成任务；无删除按钮；无级联删除。
- 原来的独立「专注」页签与专注小窗已移除，番茄由河流接管；历史 `focusSessions` 数据未删除，报表时间页仍可查看旧记录。
- 速记写进当天日记的 `📖 日记`；河流写 `🌊 河流`；打卡不再写文件（数据在 data.json）。
- 「迁移旧日笔记到日记」会把 `旧日笔记文件夹`（默认 笔记/Log）里的 FLOW 日笔记快速捕捉搬进对应日记，原文件移到 `工具/归档/旧日笔记/`；「只给旧日记补 日记: true」只动 frontmatter，不改正文。
- Base 中的日期过滤按生成当天写入具体日期（`date("YYYY-MM-DD")`），日期函数语法需在你的 Obsidian/Bases 版本上实际核对；重开仪表盘会按当天刷新。
- 尚未做 Android 真机视觉与手感验收，未部署正式库，未提交或推送 GitHub。

## 验证

`npm test`：145 项全部通过（原功能回归、2.0 属性与状态、模板与 Base 生成、快速创建、项目单一关联、异步校验、河流接管番茄、旧专注页签移除、速记日历一致性）。`git diff --check` 通过。

## 回滚

禁用插件，恢复备份的插件三件套与 `data.json`。已创建的任务/项目仍是普通 Markdown，可继续阅读；回滚不会删除它们。生成的 `仪表盘/` 与 `模板/` 也可手动保留或移走。
