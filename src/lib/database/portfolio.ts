import type { DatabaseSync } from 'node:sqlite';

// A one-time import of the public portfolio. After import, Studio owns the rows.
// Project dates below are public repository creation dates, not release claims.
const github = 'https://github.com/Loong1996';
const projects = [
  {
    name: 'TimeWheel',
    date: '2026-04-17',
    status: 'shipped',
    stack: 'C++14,游戏服务端',
    tagline: '单层时间轮定时器',
    description: '把心跳、冷却和延迟回调排进同一只时间轮。节点记下剩余圈数，重复任务再把零头带到下一次调度。',
  },
  {
    name: 'ImmortalWrt-Airoha',
    date: '2026-09-05',
    status: 'running',
    stack: 'ImmortalWrt,U-Boot,Airoha',
    tagline: '给 Airoha 光猫做的固件',
    description:
      '为多款光猫维护 ImmortalWrt 固件，配套网页 U-Boot 恢复界面。仓库里可以查到设备型号、固件版本和恢复指南。',
    demo: 'https://loong1996.github.io/ImmortalWrt-Airoha/recovery-guide.html',
  },
  {
    name: 'coursera-bilingual',
    date: '2026-02-20',
    status: 'shipped',
    stack: 'JavaScript,Chrome,WebVTT',
    tagline: '看课时把几种字幕放在一起',
    description: '从课程已有的字幕中选择语言，调整每一种的显示顺序。切换视频时，扩展会记住上次的选择。',
  },
  {
    name: 'Leaderboard',
    date: '2026-04-17',
    status: 'shipped',
    stack: 'C++,STL,游戏服务端',
    tagline: '用有序数组做实时排行榜',
    description: '用一个头文件实现分数更新、同分排序和按名次翻页。适合读榜频繁、分数更新相对较少的场景。',
  },
  {
    name: 'jz-debug-ui',
    date: '2026-05-15',
    status: 'experiment',
    stack: 'C++,Dear ImGui,ImPlot,DirectX 11',
    tagline: '给游戏开发用的调试面板',
    description: '把场景视图和实时曲线放进同一套工具。可以在独立窗口调试，也可以接入游戏项目。',
  },
  {
    name: 'lumen-ink',
    date: '2026-12-05',
    status: 'running',
    stack: 'Astro,Three.js,SQLite',
    tagline: '你正在看的个人站',
    description: '把技术笔记、项目和手记放进一棵秋天的枫树、一池水和一张信笺里。内容由本站的创作台管理。',
    demo: '/',
  },
];

const articles = [
  {
    slug: 'coursera-subtitle-order',
    title: '多语字幕，哪一行放在上面？',
    category: '浏览器扩展',
    tags: 'JavaScript,Chrome,WebVTT',
    summary: '选中两条字幕轨道以后，怎样让英文始终在上、中文始终在下？关键是把语言的顺序也存起来。',
    content: `一段课程里有两条字幕。英文先出现时排在上面，下一句中文先加载，位置又换了。眼睛刚刚习惯上一行读原文、下一行看翻译，下一秒又得去找原文。

## 把选择存成一个有序列表

在 [coursera-bilingual](${github}/coursera-bilingual) 里，弹窗中勾选的语言按显示顺序保存。比如英文、简体中文和日文，顺序信息跟着这三个语言标识一起写入 Chrome 同步存储。

这也决定了上移按钮的行为。要把日文往上挪一行，只需要和它上一个已选中的语言交换位置。中间有多少个未勾选的选项都不影响结果。

## 从屏幕底部开始数

WebVTT 字幕可以用负数指定行位置。最下面的一行是 \`-1\`，再往上是 \`-2\`。有三种语言时，列表的第一项应该落在 \`-3\`，最后一项落在 \`-1\`。

所以只要知道这条轨道在偏好列表里的下标，就能决定位置。这个计算和轨道到达的先后次序无关。

## 拖动进度条之后

第一次设置行号，只能处理当时已经加载的字幕片段。跳到十分钟后，播放器可能才刚拿到那一段字幕。扩展还要在字幕切换时，给新激活的片段再应用一次位置。

检查这件事很简单。打开双语字幕，交换行序，向前拖动进度条，再切到下一节课。如果还是习惯的顺序，这次设置才算真正保存下来。

[查看扩展源码](${github}/coursera-bilingual/blob/main/content.js)`,
  },
  {
    slug: 'leaderboard-ties',
    title: '两名玩家同分，谁排在前面？',
    category: '游戏服务端',
    tags: 'C++,排行榜,数据结构',
    summary: '排行榜需要一个确定的顺序。用两个同分的玩家，看看业务排名和容器顺序各自解决了什么问题。',
    content: `假设一页排行榜只能放十个人，排在第十位和第十一位的两名玩家都是 1200 分。哪怕产品允许两人并列，服务器返回第一页时，仍然要确定发回哪一条记录。

## 两个不同的问题

第一个问题是怎么发奖励。并列的玩家是否领取同一档奖励，取决于活动规则。

第二个问题是怎么读数据。只要这两个人的记录没有变化，重复请求第一页时，页面边界上的那个人就应该保持不变。

[Leaderboard](${github}/Leaderboard) 把业务比较交给比较器。当两项的业务值相等时，容器再按唯一键决定先后。这样，分页、查找和更新可以共用一套确定的顺序。唯一键在这里负责定位记录，奖励规则依然由业务层决定。

## 为什么用 vector

如果大部分请求都在读前一百名，或者从第 201 名开始取二十个人，有序数组很直接。起点可以按下标得到，接下来读的是一段连续内存。

代价发生在改分时。假设最后一名突然升到榜首，哪怕用二分查找很快找到了插入位置，沿途的元素仍然要移动。找到位置的成本和腾出位置的成本需要分开算。

## 给榜单做一次边界测试

先放入两名同分玩家，分别请求相邻两页，记录两人的唯一键。接着让其中一人加一分，再扣回这一分。重新取两页，检查有没有重复、遗漏，顺序是否和最初一致。

这组测试只需要几条数据，却能同时检查同分规则、更新和分页三个环节。

[查看项目与基准测试](${github}/Leaderboard)`,
  },
  {
    slug: 'timewheel-remainder',
    title: '10 毫秒的时间轮，怎么跑 25 毫秒的定时器？',
    category: '游戏服务端',
    tags: 'C++,时间轮,定时器',
    summary: '每次舍掉 5 毫秒，跑一百次就差了半秒。把这点余数留给下一轮，问题就变得很直观。',
    content: `游戏服务端里有两种常见的时间单位。一种是业务配置写的毫秒数，另一种是调度器往前走的格数，也就是 tick。两者能整除时，一切都很顺。

假设时间轮每 10 毫秒前进一格。间隔 100 毫秒的心跳，排到十格之后就可以了。那 25 毫秒呢？

## 那 5 毫秒去了哪里

每次取整为两格，实际间隔就成了 20 毫秒。连续一百个间隔只过去了 2 秒，原本应该是 2.5 秒。改成每次三格也一样麻烦，偏差换了个方向。

在 [TimeWheel](${github}/TimeWheel) 里，重复定时器的节点会记住上一次换算剩下的毫秒数。下一次排期时，把余数加回去。

| 第几次排期 | 待换算的时间 | 安排格数 | 留给下一次 |
| --- | --- | --- | --- |
| 1 | 25 ms | 2 | 5 ms |
| 2 | 30 ms | 3 | 0 ms |
| 3 | 25 ms | 2 | 5 ms |
| 4 | 30 ms | 3 | 0 ms |

四次间隔分别是 20、30、20、30 毫秒，加起来正好 100 毫秒。一次舍掉的那半格，在下一次被补了回来。

## 两种精度要分开看

这能纠正长期累计的取整偏差，单次触发依然只能落在格子上。如果业务要求每一次都精确落在第 25 毫秒，那么 10 毫秒的步长本身就不合适。

还有一道边界。这个实现至少要走一格，所以间隔比一格还短时，单靠余数也补不回来。实际回调还会受到主循环推进频率和积压的影响。

## 怎么验证

用固定的步长推进时间轮，同时记录相邻两次回调的间隔和全部间隔的总和。前一项能看见抖动，后一项能看出漂移。只看平均值，很容易漏掉其中一个问题。

[查看时间轮的实现](${github}/TimeWheel/blob/main/src/TimerWheel.cpp)`,
  },
];

const notes = [
  ['一行字幕的顺序', '切换到下一节课，中文还在英文下面。浏览器扩展里，这种不用反复设置的小事很值得做。'],
  [
    '一片叶子，两套坐标',
    '第二幕的字和秋叶用同一套纹理坐标。转过一个角度，字跟着叶脉一起弯。到了池塘，接管字形的就变成了水波。',
  ],
  [
    '先画八个格子',
    '检查时间轮的边界时，在纸上画八个格子。从第二格出发，走八步正好回到原位。这个例子能检查定时器会不会多等一整圈。',
  ],
];

const tools = [
  [
    'Dear ImGui',
    'Omar Cornut',
    'jz-debug-ui',
    '把参数、按钮和调试信息放在同一个窗口，便于边运行边观察。',
    'https://github.com/ocornut/imgui',
  ],
  [
    'Three.js',
    'Three.js',
    '个人网站',
    '从山坡到水面，首页的镜头、落叶和池塘都在同一个三维场景里。',
    'https://threejs.org/',
  ],
  [
    'SQLite',
    'SQLite',
    '个人网站',
    '文章、手记和项目放在同一个本地数据库，备份时可以直接生成一致的快照。',
    'https://sqlite.org/',
  ],
];

const timeline = [
  [
    '2024-11-19',
    '给自己写了一个主页',
    '在 GitHub 上建起 homepage，用 Loong 和龙小江两个名字介绍自己。',
    '主页',
  ],
  ['2026-02-20', '把几种字幕排在一起', '做了一个 Coursera 浏览器扩展，让字幕按选定的语言顺序显示。', '扩展'],
  ['2026-04-17', '时间轮和排行榜', '把游戏服务端的两个 C++ 组件分别整理到 TimeWheel 和 Leaderboard。', 'C++'],
  ['2026-05-15', '游戏里的调试窗口', '建立 jz-debug-ui 项目，用 Dear ImGui 和 ImPlot 展示调试信息。', '工具'],
  [
    '2026-09-05',
    '整理光猫固件',
    '把 Airoha 方案的光猫固件和恢复指南集中到 ImmortalWrt-Airoha 仓库。',
    '固件',
  ],
  [
    '2026-12-05',
    '把个人站写成一本手记',
    '建立 lumen-ink 仓库，把文章、手记和开源项目放在同一个站点。',
    '主页',
  ],
];

// Called inside the initialization transaction, never during an ordinary restart.
export function insertPortfolio(db: DatabaseSync, createdAt: string) {
  const project = db.prepare(`INSERT INTO projects
    (name,tagline,description,status,tech_stack,demo_url,repo_url,featured,sort_order,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  projects.forEach((p, i) =>
    project.run(
      p.name,
      p.tagline,
      p.description,
      p.status,
      p.stack,
      p.demo || '',
      github + '/' + p.name,
      Number(i < 3),
      i + 1,
      p.date
    )
  );

  const article = db.prepare(`INSERT INTO posts
    (slug,title,summary,category,tags,content,pinned,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const p of articles) {
    article.run(
      p.slug,
      p.title,
      p.summary,
      p.category,
      p.tags,
      p.content,
      Number(p.slug === 'timewheel-remainder'),
      createdAt,
      createdAt
    );
  }
  const note = db.prepare(`INSERT INTO notes (kind,title,content,mood,weather,created_at)
    VALUES ('thinking',?,?,'','',?)`);
  for (const [title, content] of notes) note.run(title, content, createdAt);
  const tool = db.prepare(`INSERT INTO curations (kind,title,creator,status,comment,link,rating,created_at)
    VALUES ('gear',?,?,?,?,?,0,?)`);
  for (const row of tools) tool.run(...row, createdAt.slice(0, 10));
  const milestone = db.prepare(
    'INSERT INTO timeline (date_label,title,description,tag,created_at) VALUES (?,?,?,?,?)'
  );
  for (const [date, title, description, tag] of timeline) {
    milestone.run(date.slice(0, 7).replace('-', '.'), title, description, tag, date);
  }
}
