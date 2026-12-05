# Mind

简称 **Mind**，一个面向心理学 / 认知神经科学方向博士生的 Windows 本地科研工作台：任务与学习计划、笔记本、网站资源入口与数据设置。
项目包含 React 界面源码和 Windows 桌面封装，使用一条构建链生成 `release\Mind.exe`。日常使用时不需要浏览器、开发服务器或命令行。

---

## 1. 技术栈

| 领域 | 选型 |
| --- | --- |
| 框架 | React 18 + Vite 5 + TypeScript 5（strict） |
| 样式 | Tailwind CSS 3（`darkMode: 'class'`，含自定义 design token） |
| 状态 | Zustand 5（`persist` 中间件 + 自定义 storage） |
| 路由 | React Router 6（`BrowserRouter` + 嵌套布局路由） |
| 图表 | 全部手写 SVG（项目进度环 / 进度曲线），未引入图表库 |
| 图标 | lucide-react |
| 日历 | 自研轻量周视图组件（HTML5 拖拽 + 任务复制粘贴） |
| 持久化 | 轻量业务数据使用 localStorage；笔记正文与图片使用 IndexedDB，单篇上限 200 MB |

## 2. 安装与运行

```bash
cd D:\.codex\work\Mind
npm install
npm run build        # 构建界面并生成 release\Mind.exe
```

### 日常使用与开发

| 方式 | 怎么用 | 特点 |
| --- | --- | --- |
| **桌面软件** | 双击 `release\Mind.exe` | 日常使用入口；独立数据目录、系统托盘、单实例和动态标志 |
| **桌面重新打包** | `npm run build` | 类型检查 → 构建 `desktop\app` → 嵌入 `release\Mind.exe` |
| **开发预览** | `npm run dev` | 仅供修改界面时快速预览，不属于日常使用入口 |

> 关闭或最小化主窗口只会隐藏到系统托盘。右键托盘图标并选择“退出 Mind”才会彻底结束程序。
> 桌面数据保存在 `%LOCALAPPDATA%\Mind\DesktopData`，与 Edge 浏览器的数据相互独立。

其他脚本：

```bash
npm run typecheck          # TypeScript 类型检查
npm run build:desktop-ui   # 只构建内嵌界面 desktop/app/index.html
npm run build:desktop      # 构建界面并生成 release/Mind.exe
npm run check:store        # 数据层测试（163 项）
npm run check:ui           # 完整交互测试（200 项，需先 npm run dev）
npm run check:desktop      # 桌面内嵌页面自检（13 项）
npm run shots              # 视觉检查截图（需先 npm run dev）
```

> 首次打开会自动写入一份示例数据（2 个项目、4 条任务、2 条提醒、32 个预置网站资源），
> 便于立刻看到效果；在「数据设置」里可以一键恢复或清空。

## 3. 项目结构

```text
Mind/
├── index.html                     # 入口 HTML（含主题预应用脚本，避免刷新闪白）
├── package.json
├── vite.desktop.config.ts         # 桌面界面构建配置（把 JS/CSS 内联进一个 HTML）
├── vite.config.ts
├── tailwind.config.js             # 色板 / 圆角 / 阴影 / 字体
├── postcss.config.js
├── tsconfig.json
├── desktop/
│   ├── Program.cs                 # Windows 外壳、WebView2、托盘、动态标志
│   ├── build.ps1                  # 把 desktop/app 打包为 release/Mind.exe
│   ├── app/                       # 自动生成的桌面内嵌界面
│   └── .sdk/                      # 构建所需的 WebView2 SDK
├── release/
│   └── Mind.exe                   # 最终桌面程序
├── tools/
│   ├── desktop-check.mjs          # 桌面内嵌页面自检
│   ├── e2e-check.mjs              # 完整交互回归测试
│   └── store-check.ts             # 数据层测试
└── src/
    ├── main.tsx                   # React 挂载 + HashRouter（file:// 下也能切页面）
    ├── App.tsx                    # 路由表、主题同步、Ctrl+Z 撤销
    ├── index.css                  # Tailwind 层 + 组件类（card/btn/input/badge…）
    ├── types.ts                   # 全部数据模型（单一事实来源）
    ├── data/
    │   ├── adapter.ts              # PersistenceAdapter 接口 + localStorage/内存实现 + Supabase 示例
    │   ├── noteBodies.ts           # 笔记正文与图片的 IndexedDB 存储、迁移和 200 MB 限制
    │   ├── initial.ts              # 初始示例数据
    │   ├── seed.ts                 # 预置网站资源与学习路线模板（历史数据用）
    │   └── index.ts
    ├── lib/
    │   ├── date.ts                 # 本地时区日期工具（周 / 月矩阵、时段、格式化）
    │   ├── repeat.ts               # 重复任务下次发生日期
    │   ├── planning.ts              # 学期（研一上…博四下）与月份定义
    │   ├── richtext.ts              # 笔记富文本：图片压缩、HTML 清洗、字数统计、内联样式
    │   ├── stats.ts                # 完成率、连续打卡、热力图、周期统计
    │   └── utils.ts                # cn / uid / 优先级与状态样式映射
    ├── store/
    │   ├── workspace.ts            # Zustand store：全部业务动作 + 撤销栈 + 持久化
    │   └── ui.ts                   # Toast 提示（不持久化）
    ├── hooks/
    │   ├── useClock.ts             # 每秒时钟
    │   └── useCheckInReminder.ts   # 打卡提醒（每天一次站内提示）
    ├── components/
    │   ├── layout/                 # Sidebar / AppLayout / PageHeader
    │   ├── ui/                     # Card、Button、Badge、Progress、Modal、ConfirmDialog、ToastHost、表单
    │   ├── dashboard/              # TodayOverview、RemindersPanel、TodayTasksPanel、
    │   ├── calendar/               # WeekBoard（三段式周视图）、WeekTaskBlock（项目色任务块）
    │   ├── projects/               # ProjectCard、ProjectTaskRow、ProjectProgressRing、
    │   │                           # ProgressSparkline、ProjectEditorModal（项目视图）
    │   ├── notes/                  # RichTextEditor（富文本 + 图片）、NotebookSidebar（笔记本管理）
    │   ├── planning/              # GoalList（长期目标：勾选 / 编辑 / 删除 / 新增）
    │   └── resources/              # CategoryEditor（资源分类的增删管理）
    └── pages/
        ├── Dashboard.tsx           # 总览首页
        ├── CalendarPage.tsx        # 日历打卡
        ├── PlanningPage.tsx        # 长期目标（月 / 学期内容）
        ├── StudyPlanPage.tsx       # 学习计划统一页：周 / 月 / 学期三视图
        ├── NotesPage.tsx           # 笔记本
        ├── ResourcesPage.tsx       # 网站资源
        └── SettingsPage.tsx        # 数据设置
```

## 4. 功能地图

### 4.1 总览首页

- 问候语 + 实时时间；4 张统计卡：今日任务总量、今日已完成（含完成率）、本周完成率、连续打卡天数。
- 今日任务：**整行通栏展示**，按 全天 / 上午 / 下午 / 晚上 四列排布；任务卡使用与日历一致的项目色背景和左侧色条，行内可直接勾选完成、看到项目与子任务进度，支持回车快速添加任务。
- **子任务打卡**：点击「子任务 x/y」会展开子任务列表，再点击任意子任务即可逐条勾选 / 取消，计数即时更新。
- **专注时长**：替换原「近期提醒」区域，按今日每项任务汇总累计时间并绘制圆环；任务卡片上的「开始 / 停止」按钮直接控制计时。圆环使用任务所属项目色，同项目多个任务会自动采用由深到浅的不同色阶；未归属项目的任务统一使用中性灰蓝色。停止或切换任务时自动写入当天专注记录，刷新页面后仍保留。任务改名或更换项目后图表同步更新；删除任务会自动移除对应专注记录；每条汇总右侧的删除按钮可手动清空该任务的全部专注记录。

> 按需求，首页原来的「专注番茄钟」和「本周节奏」两个模块已删除（番茄钟的 store 接口与数据保留，暂时没有界面入口）。

### 4.2 学习计划 · 周视图

侧边栏保留一个「学习计划」入口。页面默认进入周视图，顶部标签从左到右依次为 **周视图 / 月视图 / 学期视图**，三个视图在同一页面切换：

- **周视图（主视图，7 天 × 4 时段网格）**：一周铺开成 7 列，行是**全天 / 上午 / 下午 / 晚上**四个时段模块，模块之间用 2px 实线分隔；
  最左侧是时段标签栏（时段名、时间范围、本周该时段任务数、批量新建按钮）。
- **任务块整块上色**：任务块用**所属项目的颜色**填充（左侧再压一条同色实线），未归属项目的任务用中性灰蓝；
  块上直接显示标题与项目简称，勾选圆圈即可完成任务；预计 / 实际时长和优先级不再展示。
- **格子内直接建任务**：每个时段格子 hover 出现「+ 新建任务」，左栏的 + 也可以按当前选中日批量新建；任务弹窗里的「时段」现在有全天 / 上午 / 下午 / 晚上四个选项。
- 每个日期列头有当日完成进度条、`今天` 标记，以及当天的提醒（如 `⏰ 14:00 组会汇报`）。
- 底部一行图例汇总：本周任务数与完成数，并说明颜色规则。
- 按需求，月视图及其切换入口已完全删除；日历只保留周视图。
- **拖拽改期**照旧：把任务块拖到别的天数或时段即可（HTML5 drag & drop）。
- **复制 / 粘贴任务**：任务卡片右下角的复制图标会把标题、项目、子任务等任务内容复制到临时剪贴板；到目标日期与时段点击“粘贴任务”即可生成独立的新待办，实际用时与子任务勾选会重置，复制状态可随时取消。
- **拖拽删除**：拖动任务时会从屏幕底部浮出一个「拖到这里删除」的垃圾箱，拖到上面会变红，松手弹「确定要删除该任务吗？」（确定 / 取消），确认后删除（可用「撤销」找回）。
- 日期快速跳转：上 / 下页 + 「今天」+ 原生日期选择器。

> 按需求，右侧的「当日详情面板」和底部的「拖拽移动任务」说明卡都已删除，日历因此变宽。
> **时段打卡功能已整体下线**（原来格子里的「✓ 时段打卡 / 跳过」按钮与状态点都已移除），`TaskSession` 字段与 `setSessionStatus` 接口仅保留用于历史 / 导入数据。
> 原本在面板里的**时段备注**（`setSessionNote`）与考勤打卡的 store 接口也还在，数据不丢，只是暂时没有入口，需要时可以再挂回来。
> `DailyCheckIn.attendance` 字段同样保留：历史记录与导入数据里的考勤仍然参与「连续打卡」统计。

### 4.3 任务管理

页面把「项目 → 任务」两层结构直接可视化，只保留**项目视图**（看板视图已删除）：

- **项目卡片**：环形进度（SVG，颜色跟随项目色）+ 横向进度条 + `已完成 / 进行中 / 待开始 / 已跳过` 计数 + **近 8 周进度曲线**（用真实的 `completedAt` 时间戳按周累计，没有完成记录时显示「暂无完成记录」而不是一条假线）。
- **颜色可自选**：新建 / 编辑项目时有 10 个预设色，也可以点「自定义颜色」用系统调色板挑任意颜色；自定义色以 `#RRGGBB` 存进 `Project.color`，进度环、进度条、任务标记都会跟着变（预设键与 hex 值都支持，旧数据里的预设键照常工作）。
- **进度怎么走**：进度 = 已完成 /（全部 − 已跳过）。勾选任意一条任务即打卡完成，所属项目的进度环、进度条、计数、曲线同步 +1；项目卡片支持 名称 / 简称 / 颜色 / 状态（进行中 / 已暂停 / 已归档）/ 截止 / 标签 / 描述。
- **收起 / 展开（重点）**：点击项目卡片任意位置（或右侧箭头）就在「只看项目与进度」和「展开任务清单」之间切换；逐个点掉所有卡片，整页就变成一张进度总览。
- **任务清单**：表格式排布 —— 打卡勾选 / 任务名（含重复标记）/ 状态 / 截止 / 备注 / 操作。每条任务都能编辑、删除（二次确认）、勾选完成；带子任务的任务会显示「子任务 x/y」，点开可逐条勾选。
- **新建**：页面右上角可新建项目或新建任务；每个项目卡片底部有「在「项目名」下新建任务」，新建时自动带上该项目。
- **未归属项目**：没有归属项目的任务会单独成组展示，功能与普通项目一致（只是没有项目级编辑）。
- **已完成任务自动收起**：任务完成后会在页面里继续显示 2 天，超过 2 天自动不再显示（数据仍保留，打卡历史与统计不受影响），避免已完成任务越堆越多。
- 字段与规则：标题、描述、项目、状态、**开始日期 / 结束日期**、时段、子任务、重复规则（每天 / 每周（可选星期）/ 自定义间隔 / **选择具体日期**）。关联文献、优先级、预计时长与实际时长已从新建 / 编辑表单移除；旧数据字段保留用于兼容导入。
- **重复任务一次性铺到日历**：保存时就把区间内所有会发生的日子都生成为独立任务（指定日期模式只铺所选日期），**不需要先完成前一个**才能看到后面的；每个实例可以各自完成 / 编辑 / 删除，完成一个不会再额外生成新任务。
- **「选择具体日期」重复**：在任务弹窗里用内置月历点选日期，可多选、可取消；只有「开始日期 ～ 结束日期」之间的日期可以点，其余日期变灰且不可点，另有「全选区间 / 清空」。
- 删除任务 / 项目均有二次确认，并可通过侧边栏「撤销」回滚。

### 4.4 学习计划 · 月视图与学期视图

这两个视图与周视图整合在同一个「学习计划」页面，使用顶部标签即可切换。**这里写的是宏观目标，不是任务**：

- **学期视图（默认）**：硕士阶段（研一上 → 研三下）+ 博士阶段（博一上 → 博四下），每个学期一张横向卡片，可以写多条长期目标；支持勾选完成 / 编辑 / 删除，学期卡片和整个阶段都有完成进度。
- **月视图**：按年份展示 12 个月（3 列 × 4 行），每月一张卡片写当月目标，当前月份高亮；顶部可切换年份 / 回到今年。
- 目标文字使用加粗深色显示；没有目标时只保留输入框，不显示多余的占位提示，卡片更紧凑。
- 页面顶部明确提示：这些目标**不会进入任务管理、日历或打卡统计**；需要执行时再去「任务管理」拆成具体任务。
- 目标按「学期 / 月份」两个维度独立存储（`PlanGoal`），自动保存，也会随「导出 JSON」一起备份。
- 旧地址 `/calendar` 默认打开周视图，`/planning` 默认打开学期视图，仅用于兼容旧收藏；侧边栏不会显示旧入口。

### 4.5 笔记本

页面把「笔记本 → 笔记」两层结构和富文本编辑放在一起，左侧列表 + 右侧编辑器：

- **富文本编辑**：字号（12/14/16/18/24/32）、文字颜色、背景高亮（6 个预设色 + 任意取色）、
  加粗 / 斜体 / 下划线 / 删除线、行间距（1.0/1.5/2.0/2.5，**按篇保存**）、段落对齐（左 / 中 / 右 / 两端）、清除格式。
- **图片**：三种插入方式 —— 点「插入图片」选本地文件、把图片**拖进**编辑器、**Ctrl+V 粘贴**剪贴板截图。
  插入后点中图片会出现图片工具条：可直接**拖右下角小方块**改大小，也能输入宽度（px）或用 25/50/75/100% 快捷设置，
  还能设置左 / 中 / 右对齐、删除图片；图片下方会自动生成一个段落，可以接着写笔记。
- **笔记本管理**：新建 / 重命名 / 删除笔记本，删除笔记本会连带删除它的笔记（二次确认 + 可撤销）；
  按「更新」或「名称」排序，支持在笔记标题与正文里搜索。
- **笔记管理**：新建 / 重命名 / 删除笔记；标题、字数、保存时间实时显示；正文**自动保存**（输入防抖 600ms + 失焦 + 切换笔记时强制落盘）。
- **本地优先**：图片会被压到最长边 1600px 以内再以 data URL 内嵌进正文，所以离线、桌面版、导出 JSON 都能完整带走；
  每篇笔记正文与图片的合计存储上限为 **200 MB**。正文存入 IndexedDB，localStorage 只保存笔记目录和元数据。
  当前笔记容量显示在编辑器外部的页面底部。

### 4.6 网站资源

- 预置 32 个入口，覆盖：一般数据库（Google Scholar、PubMed、Web of Science、Scopus、PsycINFO、ScienceDirect、SpringerLink、Wiley）、预印本（arXiv、bioRxiv、medRxiv、PsyArXiv）、脑成像（OpenNeuro、NeuroVault、BrainMap、Neurosynth、Cognitive Atlas、SPM、FSL、MNE-Python）、心理学期刊（JOCN、NeuroImage、Cerebral Cortex、Nature Neuroscience、APA PsycNet）、写作与统计工具（APA Style、Overleaf、Zotero、R、JASP、jamovi、PsychoPy、Prolific）、OSF。
- 分类筛选（数据库 / 预印本 / 脑成像 / 心理学 / 写作工具 / 统计工具）+ 关键词搜索 + 「常用」星标。
- 自定义网站：名称、URL、分类、备注；**预置资源同样可以删除**（删除前二次确认，误删可用「撤销」回滚，或到「数据设置 → 恢复示例数据」整体还原）。
- 资源卡片只显示用户实际设置的分类标签，不再自动附加「自定义 / 预置」徽标；预置属性仍保留在数据层，用于统计与恢复。
- **网站卡片可拖拽排序**：按住卡片拖到另一张卡片的前半边或后半边，可放到目标之前 / 之后；高亮与侧边指示线会提示放置位置，顺序自动保存并在刷新后保留。新添加的网站默认排在最前面，星标不会再打乱手动顺序。
- **分类可自行增删**：在「添加网站」弹窗里点分类标签即可选中，标签上的 × 删除，输入框添加新分类；右上角筛选区也有「管理分类」入口（带每个分类的资源数量）。仍被资源使用的分类会拒绝删除并提示先改分类，避免出现没有分类的资源。
- 点击「打开」在新标签页访问（`target="_blank" rel="noreferrer"`）。

### 4.7 数据设置

- 导出 JSON（带版本号与导出时间）、导入 JSON（兼容导出文件 / 纯数据 / Zustand persist 结构）。
- 「恢复示例数据」与「清除本地数据」均为二次确认，清空操作需要连续确认两次。
- 主题切换：**浅色 / 深色 + 6 种强调色**（藏青 / 青绿 / 紫罗兰 / 琥珀 / 玫瑰 / 天蓝，按钮、选中导航、进度条跟着变）。深色模式使用独立的 **`ink` 中性灰阶**（页面近黑 #0d0d0f、卡片 #17171a、边框 #2a2a30，类似 Codex 的黑灰主题），不再带藏蓝色调；`class` 与 `data-accent` 都通过首屏内联脚本提前应用，切换立即生效、刷新不会闪白。
- 称呼、每日目标（任务数 / 专注分钟）、打卡提醒开关与时间；番茄钟时长设置保留（功能入口已下线）。
- 数据模型总览：14 个实体的实时记录数（设置、任务、时段、打卡、项目、学习计划 / 条目、资源、番茄钟、任务专注、提醒、笔记本、笔记、长期目标）。
- 显示当前持久化适配器与占用体积。

## 5. 数据模型

| 实体 | 关键字段 | 说明 |
| --- | --- | --- |
| `UserSettings` | `theme`, `pomodoroFocusMinutes`, `pomodoroBreakMinutes`, `dailyTaskGoal`, `dailyFocusGoalMinutes`, `checkInReminderEnabled`, `checkInReminderTime`, `researchDirections`, `resourceCategories` | 全局偏好设置，单例；`researchDirections` 与 `resourceCategories` 都是在页面上自行增删的列表 |
| `Task` | `title`, `projectId`, `status`, `dueDate`, `scheduledDate`, `slot`, `subtasks[]`, `repeat`, `completedAt`, `order` | 任务；`scheduledDate + slot` 决定其在日历中的位置。旧版的优先级、预计 / 实际时长、关联文献等字段保留用于兼容，但界面已不再录入或展示 |
| `TaskSession` | `id = date::slot`, `date`, `slot`, `status`, `checkedInAt`, `note` | 时段状态与备注；**时段打卡 UI 已下线**，字段保留用于历史 / 导入数据。任务成员关系由 `Task` 派生 |
| `DailyCheckIn` | `date`, `attendance[]`, `focusMinutes`, `completedTaskIds[]`, `note` | 每日打卡：考勤（上工 / 下工 / 请假 / 病假）、专注分钟、当日完成任务 |
| `Project` | `name`, `code`, `color`, `status`, `deadline`, `tags[]`, `description` | 项目 |
| `LearningPlan` | `title`, `direction`, `description`, `startDate`, `targetDate` | 学习路线 |
| `LearningItem` | `planId`, `stage`, `title`, `status`, `estimatedHours`, `targetDate`, `completedAt`, `taskId`, `url` | 学习条目，可关联日历任务 |
| `AcademicResource` | `name`, `url`, `category`（字符串，取自 `settings.resourceCategories`）, `note`, `favorite`, `builtin` | 网站资源入口 |
| `PomodoroSession` | `mode`, `taskId`, `category`, `startedAt`, `endedAt`, `focusMinutes`, `date`, `status` | 番茄钟记录（完成专注后写入并累加到当天 `focusMinutes`） |
| `TaskFocusSession` | `taskId`, `taskTitle`, `projectId`, `date`, `startedAt`, `endedAt`, `durationSeconds` | 每项任务的每日专注记录；用于首页专注圆环和历史汇总 |
| `TaskFocusTimer` | `status`, `taskId`, `date`, `startedAt` | 当前正在计时的任务；同一时间只允许一个任务计时，切换任务会自动结算上一条 |
| `Reminder` | `title`, `type`, `date`, `time`, `projectId`, `note`, `done` | 提醒类型：学习 `study` / 科研 `research` / 活动 `activity` / 运动 `sport`（旧版的投稿截止 / 组会 / 实验预约 / 论文里程碑 / 自定义会在迁移时分别映射为科研或活动） |
| `Notebook` | `name`, `createdAt`, `updatedAt` | 笔记本；删除时会级联删除其下所有笔记 |
| `Note` | `notebookId`, `title`, `contentHtml`, `lineHeight`, `createdAt`, `updatedAt` | 笔记元数据进入常规快照；HTML 正文（图片以 data URL 内嵌）单独存入 IndexedDB，单篇上限 200 MB |
| `PlanGoal` | `scope`（semester / month）, `period`, `text`, `done` | 学习规划的长期目标，按学期或月份归档，**不参与任务 / 日历 / 打卡** |

补充：

- 时段（`SlotId`）固定为 `morning` / `afternoon` / `evening`；优先级 `low` / `medium` / `high`；任务状态 `todo` / `in_progress` / `done` / `skipped`。
- 所有日期字段都是本地时区的 `YYYY-MM-DD` 字符串，避免 UTC 偏移造成「错一天」。
- 轻量业务数据以单键快照写入 localStorage：`mind:v1`（Zustand `persist` 结构 `{ state, version }`），不含笔记正文。
  笔记正文存放在同源 IndexedDB `mind-note-bodies` 中；首次启动会自动迁移旧快照里的正文和图片。
  早期版本使用 `phd-workspace:v1`，读取时若新键为空会自动迁移旧数据，改名不会导致已有记录丢失。

## 6. 数据层抽象与替换方式

```ts
// src/data/adapter.ts
export interface PersistenceAdapter {
  readonly label: string
  isAvailable(): boolean
  load(): Promise<string | null>
  save(data: string): Promise<void>
  clear(): Promise<void>
  size(): number
}
```

`src/store/workspace.ts` 通过 `createJSONStorage` 把 Zustand 的读写转发给 `persistenceAdapter`，
UI 与业务动作完全不知道底层是 localStorage。要切换后端只需：

1. 在 `src/data/adapter.ts` 里实现新的适配器（文件中已给出 Supabase 示例骨架）；
2. 修改一行 `export const persistenceAdapter = ...`；
3. 若需要区分用户，把 `persistenceAdapter` 换成带 `userId` 的工厂函数即可（`importData` / `clearAll` 逻辑不受影响）。

### 历史数据兼容

持久化配置里带了 `normalizePersisted()`：任何缺少新增字段的旧快照（例如新版本才有
`settings.resourceCategories`）在读取时都会被补齐到当前 schema，并配合 `version: 2`
的 `migrate` 一起生效。zustand 默认的浅合并会让旧 `settings` 整体覆盖默认值，
导致新字段变成 `undefined`、页面渲染报错白屏——这里显式规避了这一点，
`tools/e2e-check.mjs` 里也有一条专门喂旧格式数据、断言页面不白屏的回归用例。

## 7. 交互细节

- 所有打卡、任务状态变化都会写入 store 并立即刷新 UI，同时弹出 Toast 反馈。
- 每次数据变更都会自动持久化（Zustand 订阅式 `setItem`）。
- 撤销：最近 30 步操作可回滚，支持侧边栏「撤销」按钮与 `Ctrl/Cmd + Z`（输入框内不触发）。
- 重要操作二次确认：删除任务 / 资源 / 提醒 / 项目 / 学习计划 / 学习条目、恢复示例数据、清空本地数据。

## 8. 开发期自检

项目自带三套不依赖测试框架的自检脚本（也可以直接当作回归测试用）：

| 脚本 | 覆盖内容 | 说明 |
| --- | --- | --- |
| `npm run check:store` | 163 项：任务 CRUD、完成打卡联动、重复任务生成、时段与考勤打卡、番茄钟结算、任务专注计时与每日汇总、任务改名同步、删除/手动清空专注、同项目任务色阶、资源分类、项目进度、导入导出清空、学习规划、文献表格、每日文献打卡、撤销、统计与日期工具 | 用 esbuild 把 store 打包到 Node 运行，最小化模拟 `window.localStorage` / `document` |
| `npm run check:ui` | 全新安装载入示例数据、任务表单、专注计时、项目视图、学习计划的周 / 月 / 学期视图、网站资源、日历、笔记本、主题、撤销、侧边栏和旧数据升级 | 通过 CDP 驱动本机 Edge 无头模式，断言真实 DOM |
| `npm run check:desktop` | 13 项：桌面内嵌页面渲染、示例数据、localStorage 可读写、刷新后仍在、全部菜单点击切换、控制台零报错 | 直接打开 `desktop/app/index.html`，验证桌面内嵌页面 |
| `npm run shots` | 六个主页面 + 学习计划三种视图 + 项目视图折叠态 + 新建项目 / 新建任务弹窗 + 专注运行态 + 深色主题截图 | 输出到 `shots/`，用于人工核对视觉效果 |

> `tools/browser.mjs` 里的启动方式是针对 Windows 上「Edge 已在运行导致 headless 直接返回」这一情况做的处理：
> 先用 `--remote-debugging-port` 起无头实例，再用 puppeteer-core 通过 CDP 连接，配置文件放在系统临时目录，不会污染项目目录。

## 9. 关于首页热力图

按需求，首页的「历史记录热力图」组件已移除（`src/components/dashboard/HeatmapCard.tsx` 已删除）。
计算逻辑 `buildHeatmap()` 仍保留在 [src/lib/stats.ts](src/lib/stats.ts) 并在自检脚本中覆盖，
如果以后想换个形式看打卡历史（例如放到数据设置页或单独一页），可以直接复用这份逻辑重新挂载。

## 10. 后续可扩展方向

1. **接入 Supabase**：实现 `SupabaseAdapter`，把快照改成按表增量同步；配合 RLS 做多设备同步与协作。
2. **接入日历 API**：把 `Task.scheduledDate + slot` 映射为 Google Calendar / Outlook 事件，双向同步（拉取会议与机时）。
3. **接入 Zotero**：用 Zotero Web API 把 `linkedRefs` 变成真实文献条目，任务详情里展示标题、DOI、笔记。
4. **接入 OpenAI API**：根据 `researchDirections` 与历史完成情况自动生成周计划、学习路线与每日任务拆解；也可做文献摘要与写作润色。
5. **统计增强**：加入实验进度看板（被试招募、扫描机时、数据采集阶段）、投稿状态流水线、毕业论文章节里程碑。
6. **数据可视化扩展**：任务耗时 vs 预计时长偏差分析、专注时段分布（一天中什么时间最高效）、项目燃尽图。
7. **同步与备份**：File System Access API 做本地目录自动备份；导出 Markdown 周报。
8. **移动端 / 平板优化**：把侧边栏折叠为抽屉，日历改为按天滚动视图。
9. **提醒升级**：接入 Notification API 与 Service Worker，实现真正的系统级提醒。
10. **测试**：为 `lib/stats.ts`、`lib/date.ts`、`repeat.ts` 增加 Vitest 单元测试，为关键流程加 Playwright 端到端测试。
