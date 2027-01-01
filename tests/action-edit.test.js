'use strict';
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const env = require('./register');
const Plugin = require('../main');

let plugin;
afterEach(() => { plugin?.onunload(); env.reset(); });

async function setup() {
  env.reset();
  const app = env.createApp();
  app.__pluginData = {
    settings: { vaultMode: 'adapted', autoRoute: false, startupPanel: false, remindersEnabled: false },
    data: {},
  };
  plugin = new Plugin(app);
  await plugin.onload();
  await app.workspace._triggerLayoutReady();
  await env.flush();
  return { app, p: plugin };
}

test('今日行动：任务行的小编辑按钮打开编辑任务弹窗，保存后写回任务', async () => {
  const { app, p } = await setup();
  const file = await p.core.createObject('Task', '待编辑任务', { status: 'todo', priority: 'Normal', due_date: '2027-01-10' });
  const leaf = await p.openAction();
  await env.flush();
  const editBtn = leaf.view.contentEl.querySelector('button[aria-label^="编辑任务"]');
  assert.ok(editBtn, '今日行动任务行应出现编辑任务的小按钮');
  assert.equal(editBtn.title, '编辑任务');
  assert.ok(!editBtn.textContent.trim(), '小按钮只显示图标');

  editBtn.click();
  await env.flush();
  const root = env.document.querySelector('.flow-management-editor');
  assert.ok(root, '点击编辑按钮应打开任务编辑弹窗');
  assert.equal(root.querySelector('.flow-form-title').textContent, '编辑任务');
  const title = root.querySelector('[aria-label="标题"]');
  assert.equal(title.value, file.basename);
  assert.equal(title.disabled, true);

  const status = root.querySelector('[aria-label="状态"]');
  assert.equal(status.value, 'todo');
  status.value = 'doing';
  const priority = root.querySelector('[aria-label="优先级"]');
  priority.value = 'High';
  const due = root.querySelector('[aria-label="截止日期"]');
  due.value = '2027-01-20';
  const save = [...root.querySelectorAll('button')].find(b => b.textContent === '保存');
  assert.ok(save, '编辑弹窗应有保存按钮');
  await save.onclick();
  await env.flush();

  const rec = p.core.index.get(file.path);
  assert.equal(rec.rawFm.status, 'doing');
  assert.equal(rec.rawFm.priority, 'High');
  assert.equal(rec.rawFm.due_date, '2027-01-20');
  const text = await app.vault.read(file);
  assert.match(text, /status: doing/);
  assert.match(text, /priority: High/);
  assert.match(text, /due_date: 2027-01-20/);
});

test('今日行动：项目行的小编辑按钮也能打开编辑项目弹窗', async () => {
  const { p } = await setup();
  const project = await p.core.createObject('Project', '待编辑项目', { status: 'doing' });
  const leaf = await p.openAction();
  await env.flush();
  const tab = [...leaf.view.contentEl.querySelectorAll('.flow-action-seg-button')].find(b => b.textContent === '项目清单');
  assert.ok(tab, '应有项目清单入口');
  tab.click();
  await env.flush();
  const editBtn = leaf.view.contentEl.querySelector('button[aria-label^="编辑项目"]');
  assert.ok(editBtn, '项目清单行应出现编辑项目的小按钮');
  editBtn.click();
  await env.flush();
  const root = env.document.querySelector('.flow-management-editor');
  assert.ok(root, '点击编辑按钮应打开项目编辑弹窗');
  assert.equal(root.querySelector('.flow-form-title').textContent, '编辑项目');
  assert.equal(root.querySelector('[aria-label="标题"]').value, project.basename);
});
