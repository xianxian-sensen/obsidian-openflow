'use strict';
/*
 * Seed a demo vault for OpenFlow. Writes plain Markdown objects + plugin data.json.
 * Usage: node scripts/seed-demo.js [vault-path] [--clean]
 * Refuses to write if the vault already has Markdown outside the demo dirs unless --clean.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const VAULT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '/sdcard/Documents/测试版';
const CLEAN = process.argv.includes('--clean');

// deterministic RNG
let seed = 20261211;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const pad = (n) => String(n).padStart(2, '0');
const day = (offset) => {
  const d = new Date(2026, 11, 11);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const compact = (iso) => iso.replace(/-/g, '');
const stamp = (iso, h = 9, m = 0) => `${iso}T${pad(h)}:${pad(m)}`;
const yamlStr = (s) => JSON.stringify(String(s));

function write(rel, content) {
  const file = path.join(VAULT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
function fm(obj) {
  const lines = ['---'];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) lines.push(`${k}: [${v.map((x) => yamlStr(x)).join(', ')}]`);
    else if (typeof v === 'number' || typeof v === 'boolean') lines.push(`${k}: ${v}`);
    else lines.push(`${k}: ${yamlStr(v)}`);
  }
  lines.push('---', '');
  return lines.join('\n');
}
const PARA = [
  '把这一周的材料按主题重新排了一遍，发现真正需要动手的只有三件事，其余都是可以晚一点再看的资料。',
  '今天在图书馆坐到闭馆，效率一般，但把最难的那一节先啃下来了，剩下的就没那么吓人。',
  '记录一下今天的判断：先做能交付的东西，再回头补细节，顺序反了会一直卡在原地。',
  '晚上复盘的时候想明白一件事，方法本身不稀缺，稀缺的是连续两周以上按同一种方法做事。',
  '整理时删掉了一半的收藏，留下来的都是会真的再打开一次的；收藏夹不是仓库，是待办队列。',
  '把之前记的零散想法合并成一篇，写的过程中才发现有两处在互相矛盾，早合并早发现。',
  '出门走了四十分钟，回来之后思路顺很多；有些卡住不是能力问题，是坐太久了。',
  '今天状态不好，没硬撑，只做了最低限度的事；能持续比某一天做得多更重要。',
];
const body = (n) => Array.from({ length: n }, () => pick(PARA)).join('\n\n') + '\n';

const AREAS = ['学习', '家与家庭', '健康', '创作', '摄影', '吉他练习'];
const PROJECTS = [
  ['把高二上学期的错题整理成册', 'Doing', -40, 20, '学习'],
  ['给家里做一份年度相册', 'Doing', -20, 25, '家与家庭'],
  ['练完三首完整的指弹曲', 'Todo', 3, 60, '吉他练习'],
  ['整理摄影作品集第一版', 'Done', -80, -10, '摄影'],
  ['写一篇关于时间管理的长文', 'Done', -60, -30, '创作'],
  ['准备期末前的复习计划', 'Todo', 5, 40, '学习'],
];
const TASKS = [
  ['核对月考成绩单并归档', 'Done'], ['把数学错题按章节分类', 'Doing'], ['背完必修三的古诗文', 'Todo'],
  ['整理英语作文模板', 'Doing'], ['给相机换一块电池', 'Done'], ['导出上周拍的照片', 'Todo'],
  ['把书桌右侧的抽屉清空', 'Done'], ['给土豆买磨牙棒', 'Todo'], ['打一次羽毛球', 'Done'],
  ['整理地理笔记的时区部分', 'Doing'], ['写周记', 'Done'], ['把吉他换弦', 'Todo'],
  ['备份手机相册到硬盘', 'Doing'], ['给家里的绿植浇水', 'Done'], ['复习政治必修四第三单元', 'Todo'],
  ['整理一份错题标签', 'Done'], ['修好台灯的接触不良', 'Todo'], ['剪一条三分钟的视频', 'Doing'],
  ['把旧书整理出来送人', 'Todo'], ['练琴三十分钟', 'Done'], ['写一份月度支出记录', 'Doing'],
  ['整理手机里的截图', 'Todo'], ['给外婆打电话', 'Done'], ['预习下周的语文课文', 'Todo'],
];
const NOTES = [
  ['Log', '今天的三个判断'], ['Exp', '为什么计划总是排得太满'], ['Ask', '怎样才算真的读懂一本书'],
  ['How', '把笔记变成可执行的清单'], ['Idea', '用时间盒管理复习'], ['Ref', '关于刻意练习的笔记'],
  ['Log', '十一月最后一天'], ['Exp', '连续记录两周之后'], ['How', '三步整理一次相册'],
  ['Idea', '给错题做一个索引页'], ['Ref', '摄影构图的几个基本型'], ['Ask', '要不要把兴趣变成专业'],
  ['Log', '周末在家的一天'], ['How', '用固定的锚点开始一天'], ['Exp', '把目标写小的好处'],
  ['Idea', '把视频素材按拍摄日期命名'], ['Ref', '几本值得重读的书'], ['Log', '降温了'],
  ['Exp', '为什么复盘要写具体动作'], ['How', '整理收藏夹的方法'], ['Idea', '给每个项目一个下一步'],
  ['Ask', '怎样判断一件事值不值得做'], ['Ref', '关于睡眠的几条结论'], ['Log', '早上跑了八公里'],
  ['Exp', '专注时长和产出不成正比'], ['How', '用两个清单管住一天'], ['Idea', '给日笔记加一个回顾区'],
  ['Ref', '指弹入门练习顺序'], ['Log', '下午在江边'], ['Exp', '把大任务拆到二十分钟'],
];
const INFOS = [
  ['文章', '如何建立一个不会崩溃的笔记系统'], ['视频', '半小时看完摄影基础'], ['书', '《卡片笔记写作法》'],
  ['帖子', '关于时间管理的十条经验'], ['播客', '聊聊长期主义'], ['文章', '为什么大多数计划会失败'],
  ['视频', '指弹入门第一课'], ['书', '《深度工作》'], ['帖子', '错题本的三种用法'],
  ['文章', '睡眠与记忆的关系'], ['播客', '关于写作的日常'], ['视频', '一个下午整理完书房'],
  ['书', '《被讨厌的勇气》'], ['文章', '怎样拍出有层次的风景'], ['帖子', '如何坚持复盘'],
];
const CAPTURES = ['下班路上想起要给相机充电', '数学卷子第三题有一种更快的解法', '土豆今天在门口等了我十分钟',
  '把明天的三件事先写下来', '图书馆三楼靠窗的位置下午有太阳', '听完一集播客，记一个关键词：节奏',
  '想到一个视频开头，先记下来', '给错题本加一个「已消化」的标记', '今天的晚霞很好看', '练琴时左手还是紧',
  '复习计划要按周排，不按天', '把收藏夹里的文章挑三篇读掉'];

function main() {
  if (!fs.existsSync(path.join(VAULT, '.obsidian'))) {
    console.error('不是 Obsidian 库：' + VAULT);
    process.exit(1);
  }
  const hasContent = ['笔记', '任务', '项目', '领域', '信息'].some((d) => {
    const p = path.join(VAULT, d);
    return fs.existsSync(p) && fs.readdirSync(p).length > 0;
  });
  if (hasContent && !CLEAN) {
    console.error('库里已有内容，若确认要覆盖演示数据请加 --clean');
    process.exit(1);
  }
  if (hasContent && CLEAN) {
    for (const d of ['笔记', '任务', '项目', '领域', '信息', '主页', 'Inbox']) {
      fs.rmSync(path.join(VAULT, d), { recursive: true, force: true });
    }
  }

  write('主页/.gitkeep', '');

  // 领域
  for (const area of AREAS) {
    write(`领域/${area}/${area}.md`, fm({ 'FLO.W': ['Area'], Status: 'Doing' }) + `# ${area}\n\n` + body(2));
  }

  // 项目
  for (const [title, status, startOffset, endOffset, area] of PROJECTS) {
    const name = `${compact(day(startOffset))} - ${title}`;
    const folder = status === 'Done' ? '项目/已完成' : status === 'Todo' ? '项目/待处理' : '项目';
    const f = { 'FLO.W': ['Project'], Status: status, '计划开始': stamp(day(startOffset), 9), '计划结束': stamp(day(endOffset), 18), '关联领域': [`[[领域/${area}/${area}]]`] };
    if (status === 'Done') f['完成时间'] = stamp(day(endOffset), 17, 20);
    write(`${folder}/${name}.md`, fm(f) + `# ${title}\n\n## 目的\n\n${pick(PARA)}\n\n## 计划\n\n- [ ] 拆成三件能当天做完的小事\n- [ ] 每周检查一次进度\n\n` + body(2));
  }

  // 任务
  const counters = {};
  for (const [title, status] of TASKS) {
    counters[status] = (counters[status] || 0) + 1;
    const startOffset = status === 'Done' ? -Math.floor(rnd() * 25) - 1 : status === 'Doing' ? -Math.floor(rnd() * 5) : Math.floor(rnd() * 10) + 1;
    const area = pick(AREAS);
    const f = { 'FLO.W': ['Task'], Status: status, '计划开始': stamp(day(startOffset), 9 + Math.floor(rnd() * 8)), '关联领域': [`[[领域/${area}/${area}]]`], '下一步': pick(['先做十分钟', '把材料找齐', '拆成两步', '定一个截止时间']) };
    f['计划结束'] = stamp(day(startOffset + Math.floor(rnd() * 3)), 18);
    const folder = status === 'Done' ? '任务/已完成' : status === 'Todo' ? '任务/待处理' : '任务';
    if (status === 'Done') f['完成时间'] = stamp(day(startOffset + 1), 16, 30);
    const name = `${compact(day(startOffset))} - ${title}`;
    write(`${folder}/${name}.md`, fm(f) + `# ${title}\n\n` + body(1) + (rnd() > 0.5 ? '\n## 记录\n\n- 今天推进了一点\n' : ''));
  }

  // 笔记
  for (const [type, title] of NOTES) {
    const offset = -Math.floor(rnd() * 60);
    const name = `${compact(day(offset))} - ${title}`;
    write(`笔记/${type}/${name}.md`, fm({ 'FLO.W': ['Note'], '笔记类型': type, '日期': day(offset), '关联领域': [`[[领域/${pick(AREAS)}/${pick(AREAS)}]]`] }) + `# ${title}\n\n` + body(2));
  }

  // 信息
  for (const [carrier, title] of INFOS) {
    const status = rnd() > 0.4 ? 'Done' : rnd() > 0.5 ? 'Doing' : 'Todo';
    const folder = status === 'Done' ? '信息/已完成' : status === 'Todo' ? '信息/待处理' : '信息';
    const f = { 'FLO.W': ['Info'], Status: status, '内容载体': carrier, '来源': 'https://example.com/' + Math.floor(rnd() * 10000), '捕获意图': pick(['以后写文章时引用', '补基础', '参考方法', '先存着']), '内容梗概': pick(PARA) };
    if (status === 'Done') f['完成时间'] = stamp(day(-Math.floor(rnd() * 20)), 15);
    write(`${folder}/${title}.md`, fm(f) + `# ${title}\n\n${pick(PARA)}\n\n## 摘录\n\n- ${pick(PARA)}\n`);
  }

  // 日笔记 + 速记 + 打卡
  for (let i = 30; i >= 0; i--) {
    const d = day(-i);
    const captures = [];
    const n = Math.floor(rnd() * 4);
    for (let j = 0; j < n; j++) {
      const id = 'c' + compact(d) + j;
      const t = `${pad(8 + Math.floor(rnd() * 12))}:${pad(Math.floor(rnd() * 60))}`;
      captures.push(`<!-- flow-capture:${id} -->\n### ${t}\n${pick(CAPTURES)}\n<!-- /flow-capture:${id} -->`);
    }
    const habits = ['看书 20 分钟', '跑步', '练琴', '早睡 23:30 前', '记一笔账', '整理桌面'];
    const habitBlock = '<!-- flow-habits -->\n' + habits.map((h) => `- [${rnd() > 0.35 ? 'x' : ' '}] ${h}`).join('\n') + '\n<!-- /flow-habits -->';
    write(`笔记/Log/${compact(d)} - 日笔记.md`, fm({ 'FLO.W': ['Note'], '笔记类型': 'Log', '日期': d }) + `# ${d} 日笔记\n\n## 快速捕捉\n\n${captures.join('\n')}\n\n## 今日打卡\n\n${habitBlock}\n\n## 回顾\n\n${rnd() > 0.5 ? '- ' + pick(PARA) : ''}\n`);
  }

  // 插件数据
  const habits = [
    ['看书 20 分钟', '学习'], ['跑步', '健康'], ['练琴', '吉他练习'], ['早睡 23:30 前', '健康'], ['记一笔账', '家与家庭'], ['整理桌面', '家与家庭'],
  ].map(([name, area], i) => ({ id: 'habit-' + (i + 1), name, area: `领域/${area}/${area}.md`, created: day(-90), archived: false }));
  const checks = {};
  for (const h of habits) {
    for (let i = 0; i < 60; i++) if (rnd() > 0.32) checks[h.id + '|' + day(-i)] = { checked: true, updatedAt: Date.now() - i * 86400000 };
  }
  const focusSessions = [];
  for (let i = 0; i < 46; i++) {
    const offset = -Math.floor(rnd() * 28);
    const start = stamp(day(offset), 8 + Math.floor(rnd() * 12), 0);
    focusSessions.push({ id: 'f' + i, start, end: start, seconds: (rnd() > 0.15 ? 25 : 12 + Math.floor(rnd() * 10)) * 60, status: rnd() > 0.12 ? 'completed' : 'terminated', path: '' });
  }
  const wordDaily = {};
  for (let i = 0; i < 30; i++) wordDaily[day(-i)] = Math.floor(rnd() * 900 + 100);
  const data = {
    captures: [],
    habits,
    checks,
    focusSessions,
    timer: null,
    favorites: [
      { path: '主页/开始使用.md', group: '默认' },
      { path: `任务/${compact(day(-2))} - 把数学错题按章节分类.md`, group: '默认' },
      { path: `笔记/Exp/${compact(day(-10))} - 为什么计划总是排得太满.md`, group: '稍后读' },
      { path: `项目/${compact(day(-40))} - 把高二上学期的错题整理成册.md`, group: '默认' },
      { path: `笔记/How/${compact(day(-15))} - 把笔记变成可执行的清单.md`, group: '稍后读' },
    ],
    favoriteGroups: ['默认', '稍后读'],
    recent: [],
    drafts: [{ id: 'd1', path: `笔记/Exp/${compact(day(-10))} - 为什么计划总是排得太满.md`, text: '计划排得太满，本质是把「想做」当成了「能做」。', created: day(-1) }],
    goals: {},
    sprint: null,
    wordDaily,
    countdowns: [
      { id: 'cd1', name: '期末考', date: day(25), yearly: false, archived: false },
      { id: 'cd2', name: '生日', date: '2027-07-30', yearly: true, archived: false },
      { id: 'cd3', name: '春节', date: '2027-02-06', yearly: true, archived: false },
      { id: 'cd4', name: '搬进新书房', date: day(-40), yearly: false, archived: false },
    ],
    activity: {},
    reminders: {},
    notified: {},
  };
  const settings = {
    accent: '#86c5a8', autoRoute: true, dailyFolder: '笔记/Log', captureDays: 365, focusMinutes: 25, writeHabits: true,
    titlePrefix: true, recentLimit: 50, wordExclude: ['工具/'], birthday: '2009-07-30', lifeExpectancy: 90, retirementAge: 65,
    startupPanel: true, initialized: false, remindersEnabled: true, routes: [],
    quickActions: ['complete', 'theme', 'copy-path', 'unfold', 'fold', 'schedule', 'clean-properties', 'accent', 'copy-link'],
  };
  const pluginDir = path.join(VAULT, '.obsidian', 'plugins', 'openflow');
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'data.json'), JSON.stringify({ settings, data }, null, 2));
  console.log('seeded demo vault:', VAULT);
  console.log('objects:', fs.readdirSync(path.join(VAULT, '任务')).length, 'tasks(+2 sub) ,', NOTES.length, 'notes,', INFOS.length, 'infos,', PROJECTS.length, 'projects,', AREAS.length, 'areas');
}

main();
