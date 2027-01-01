'use strict';
// Generated Bases dashboards and object templates for Task Management 2.0.
const M = require('./model');

function day(offset = 0) {
  const d = new Date(M.dayKey() + 'T12:00:00');
  d.setDate(d.getDate() + offset);
  return M.dayKey(d);
}
const notClosed = ["'note.status != \"done\"'", "'note.status != \"abandon\"'"];

function view(name, filters, order, extra = {}) {
  const lines = [`  - type: ${extra.type || 'table'}`, `    name: ${name}`];
  if (filters && filters.length) {
    lines.push('    filters:', '      and:');
    for (const f of filters) lines.push(`        - ${f}`);
  }
  if (order) {
    lines.push('    order:');
    for (const key of order) lines.push(`      - ${key}`);
  }
  if (extra.groupBy) lines.push(`    groupBy:\n      property: ${extra.groupBy}\n      direction: ASC`);
  return lines.join('\n');
}

const TASK_ORDER = ['file.name', 'note.status', 'note.priority', 'note.project', 'note.start_date', 'note.due_date'];

function taskDashboard(today = M.dayKey()) {
  const t = `date("${today}")`, week = `date("${day(7)}")`;
  return [
    'filters:',
    '  and:',
    "    - 'note.type == \"task\"'",
    'views:',
    view('今日任务', [...notClosed, `'note.start_date.date() <= ${t}'`, `'note.due_date.date() >= ${t}'`], TASK_ORDER),
    view('近期任务', [...notClosed, `'note.start_date.date() > ${t}'`, `'note.start_date.date() <= ${week}'`], ['file.name', 'note.status', 'note.priority', 'note.start_date', 'note.due_date']),
    view('逾期任务', [...notClosed, `'note.due_date.date() < ${t}'`], ['file.name', 'note.status', 'note.due_date', 'note.project']),
    view('待办', ["'note.status == \"todo\"'"], TASK_ORDER),
    view('进行中', ["'note.status == \"doing\"'"], TASK_ORDER, { groupBy: 'note.project' }),
    view('收集箱', ["'note.status == \"inbox\"'"], ['file.name', 'note.priority', 'note.created']),
    view('已完成', ["'note.status == \"done\"'"], ['file.name', 'note.completed_date', 'note.project']),
    view('已放弃', ["'note.status == \"abandon\"'"], ['file.name', 'note.due_date']),
  ].join('\n') + '\n';
}

function projectDashboard() {
  const order = ['file.name', 'note.status', 'note.priority', 'note.start_date', 'note.target_date'];
  return [
    'filters:',
    '  and:',
    "    - 'note.type == \"project\"'",
    'views:',
    view('全部项目', null, order),
    view('正在推进', ["'note.status == \"doing\"'"], order),
    view('待开始', ["'note.status == \"todo\"'"], order),
    view('已完成', ["'note.status == \"done\"'"], ['file.name', 'note.completed_date']),
    view('已放弃', ["'note.status == \"abandon\"'"], ['file.name', 'note.completed_date']),
  ].join('\n') + '\n';
}

function projectCalendar() {
  const order = ['file.name', 'note.status', 'note.start_date', 'note.due_date', 'note.target_date', 'note.project'];
  const horizon = `date("${day(60)}")`, t = `date("${day(0)}")`;
  return [
    'filters:',
    '  or:',
    "    - 'note.type == \"task\"'",
    "    - 'note.type == \"project\"'",
    'views:',
    view('未来排期', [...notClosed, `'note.start_date.date() >= ${t}'`, `'note.start_date.date() <= ${horizon}'`], order),
    view('未来截止', [...notClosed, `'note.due_date.date() >= ${t}'`, `'note.due_date.date() <= ${horizon}'`], order),
    view('全部排期', null, order),
  ].join('\n') + '\n';
}

const TASK_TEMPLATE = `---
type: task
status: inbox
created: "{{date}}"
start_date:
due_date:
completed_date:
priority: Normal
project:
area:
---

# {{title}}

#### 完成标准

#### 执行记录
`;

const PROJECT_TEMPLATE = `---
type: project
status: todo
created: "{{date}}"
start_date:
target_date:
completed_date:
priority: Normal
area:
related_projects: []
---

# {{title}}

## 1. 目标

## 2. 预期成果

- [ ] 

## 3. 项目任务

\`\`\`base
filters:
  and:
    - 'note.type == "task"'
    - 'note.project == this.file.asLink()'
views:
  - type: table
    name: 关联任务
    order:
      - file.name
      - note.status
      - note.priority
      - note.start_date
      - note.due_date
\`\`\`

## 4. 下一步行动

## 5. 项目资料

## 6. 项目复盘

### 成果

### 问题

### 经验
`;

function escape(value) {
  const s = String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
  return `"${s}"`;
}

/** Inline project query embedded in a project page (page-as-container). */
function projectQuery(path) {
  const link = String(path || '').replace(/\.md$/, '');
  return [
    '```base',
    'filters:',
    '  and:',
    "    - 'note.type == \"task\"'",
    `    - 'note.project == [[${link}]]'`,
    'views:',
    '  - type: table',
    '    name: 关联任务',
    '    order:',
    '      - file.name',
    '      - note.status',
    '      - note.priority',
    '      - note.start_date',
    '      - note.due_date',
    '```',
  ].join('\n') + '\n';
}

module.exports = { taskDashboard, projectDashboard, projectCalendar, TASK_TEMPLATE, PROJECT_TEMPLATE, projectQuery, escape };
