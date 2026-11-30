"use strict";
/* ============================================================
 * 6. RAG 面经问答（BM25 + 端侧向量混合检索；接入模型后真实生成）
 *    检索层实现见文件下半部分「BM25 + 端侧向量混合」，40 条面经向量
 *    由 Transformers.js（all-MiniLM-L6-v2）在浏览器内计算并缓存 localStorage。
 * ============================================================ */
const KB = [
  { title: "字节跳动后端二面高频问题（合成面经）", source: "合成面经·字节跳动后端（示例）", tags: ["字节","后端","二面","项目深挖"], content: "字节后端二面通常围绕简历项目深挖：项目 QPS 与峰值、慢查询定位、缓存一致性方案、分布式锁实现与坑；手撕代码多为字符串处理与简单动态规划；终面关注职业规划与跨部门协作案例。" },
  { title: "后端开发工程师 JD（互联网大厂·示例）", source: "合成JD·后端开发（示例）", tags: ["后端","Java","分布式","MySQL","Redis"], content: "岗位要求：熟练掌握 Java/Go 至少一门语言；熟悉 MySQL 索引与事务、Redis 缓存设计；了解分布式系统基本原理，有高并发场景经验；熟悉 Docker 与 Linux 日常运维。" },
  { title: "STAR 法则讲项目（合成题库）", source: "合成题库·STAR（示例）", tags: ["STAR","项目","表达"], content: "STAR：Situation 背景一句话交代业务与团队；Task 说明你的目标与衡量指标；Action 讲 2-3 个关键动作，突出个人贡献与技术决策；Result 用量化数据收尾，如延迟降低 40%、转化率提升 12%。" },
  { title: "MySQL 索引八股：为什么选 B+ 树（合成题库）", source: "合成题库·MySQL（示例）", tags: ["MySQL","索引","八股"], content: "B+ 树数据只在叶子节点、叶子间有链表，范围查询与排序友好；层高通常 3 层以内，千万级数据约 3 次磁盘 IO；相比二叉树与 B 树，B+ 树单节点可存更多键，IO 更少。" },
  { title: "Redis 缓存穿透/击穿/雪崩区别（合成题库）", source: "合成题库·Redis（示例）", tags: ["Redis","缓存","八股"], content: "穿透：查询不存在的数据，用布隆过滤器或空值缓存解决；击穿：热点 key 过期，用互斥锁或逻辑过期解决；雪崩：大量 key 同时过期，用随机 TTL 与多级缓存解决。" },
  { title: "算法岗面试常见流程（合成面经）", source: "合成面经·算法工程师（示例）", tags: ["算法","机器学习","八股"], content: "算法岗一面重基础：过拟合与正则化、梯度消失与解决、LR 与 SVM 区别；二面重项目：特征工程思路、模型上线与 AB 实验；手撕代码以数据预处理为主。" },
  { title: "产品经理群面与单面要点（合成面经）", source: "合成面经·产品经理（示例）", tags: ["产品","群面","案例分析"], content: "产品群面考察结构化表达与推动共识的能力；单面常考需求优先级判断、数据异动分析、AB 实验设计；建议准备 2 个完整的从 0 到 1 案例，用数据讲结果。" },
  { title: "无实习经历如何包装课程项目（合成题库）", source: "合成题库·STAR（示例）", tags: ["STAR","课程项目","简历"], content: "课程项目同样适用 STAR：把课程要求转化为任务目标，把技术选型转化为 Action 中的决策对比，把课程评分转化为可量化结果；强调你在团队中的角色与协作冲突的处理。" },
];

/* ============================================================
 * v88 · 知识手册与编程实练（题库页合并升级为「知识库」）
 *   KB_MANUAL  ：计算机技术面试六大主题的知识条目，按主题浏览；
 *   KB_PROBLEMS：内置编程题（JavaScript），含本地测试用例与参考实现。
 *   两者与上面的 KB（面经检索语料）相互独立：手册走结构化浏览，
 *   编程题在页面内直接编写与运行，AI 检测走 /api/kb/codecheck。
 * ============================================================ */
const KB_MANUAL = [
  {
    id: "ds", icon: "🧱", name: "数据结构",
    desc: "数组、链表、栈队列、哈希表、树与堆——几乎所有算法题的地基。",
    items: [
      { t: "数组与链表", d: "数组连续内存、随机访问 O(1)、中间插删 O(n)；链表非连续、插删 O(1)、访问 O(n)。实际选型看读写比例：读多写少用数组，频繁插删用链表。" },
      { t: "栈与队列", d: "栈 LIFO，典型应用：括号匹配、函数调用帧、浏览器前进后退；队列 FIFO，典型应用：BFS、任务调度。双端队列（deque）两头都能进出，可同时当栈和队列用。" },
      { t: "哈希表", d: "键经哈希函数映射到桶，均摊 O(1) 查改。冲突解决：链地址法（拉链）与开放寻址。负载因子过高触发扩容 rehash。JS 的 Map 键可以是任意类型，Object 键只能是字符串/符号。" },
      { t: "二叉树与堆", d: "二叉搜索树左<根<右，平衡后操作 O(log n)；完全二叉树可用数组存（i 的孩子是 2i+1、2i+2）。大顶堆根最大，适合 Top-K 与优先队列；建堆 O(n)，插入/弹出 O(log n)。" },
      { t: "面试问答", d: "", qa: [
        { q: "为什么哈希表查询是 O(1) 还可能退化？", a: "哈希冲突严重或扩容瞬间会退化：极端情况所有键落同一桶退化为链表 O(n)；rehash 需要搬移全部条目造成一次性开销。工程上靠良好哈希函数、控制负载因子、渐进式 rehash（Redis 的做法）缓解。" },
      ] },
    ],
  },
  {
    id: "algo", icon: "🧮", name: "算法思想",
    desc: "二分、双指针、滑动窗口、DFS/BFS、动态规划——解题时先想「套路」再写代码。",
    items: [
      { t: "二分查找", d: "前提是有序（或答案具有单调性）。循环不变式：区间 [lo, hi) 中若答案存在必在其中；每次折半排除一半。注意边界：lo <= hi 还是 lo < hi、mid 是否 ±1，写错就死循环。" },
      { t: "双指针与滑动窗口", d: "对撞指针处理有序数组（两数之和 II、回文判断）；快慢指针找中点、判环。滑动窗口维护「窗口内满足条件」的可变区间，右指针扩张、左指针收缩，整体 O(n)。" },
      { t: "DFS 与 BFS", d: "DFS 走到底再回溯，省内存、适合找路径与连通性（栈/递归实现）；BFS 逐层扩散，适合无权图最短路径（队列实现）。回溯 = DFS + 撤销选择，注意剪枝。" },
      { t: "动态规划", d: "三要素：状态定义、转移方程、初始与边界。先写暴力递归找重叠子问题，再加备忘录，最后改自底向上。常见维opt：一维（爬楼梯）、二维（编辑距离）、区间、状态压缩。" },
      { t: "面试问答", d: "", qa: [
        { q: "如何判断一道题该用 DFS 还是 DP？", a: "看是否问「所有方案/路径枚举」——是则 DFS 回溯；问「最优值/方案数」且有重叠子问题——DP。数据规模也提示方向：n≤20 大概率回溯暴力，n≥10⁵ 需要 O(n log n) 以内的 DP 或贪心。" },
      ] },
    ],
  },
  {
    id: "os", icon: "💻", name: "操作系统",
    desc: "进程线程、内存管理、调度与死锁——后端与客户端面试的通用底座。",
    items: [
      { t: "进程与线程", d: "进程是资源分配单位（独立地址空间），线程是调度单位（共享进程资源）。进程切换要换页表开销大，线程切换只换寄存器与栈。通信：进程靠管道/消息队列/共享内存/Socket，线程共享内存但需要锁。" },
      { t: "虚拟内存", d: "每个进程有独立虚拟地址空间，MMU 通过页表把虚拟页映射到物理帧，缺页时从磁盘调入。好处：隔离、按需加载、超分配。页面置换常见 LRU、Clock。" },
      { t: "进程调度与死锁", d: "调度算法：FCFS、SJF、时间片轮转、多级反馈队列。死锁四条件：互斥、持有等待、不可剥夺、循环等待——破坏任意一个即可预防；银行家算法做避免。" },
      { t: "IO 多路复用", d: "select/poll 每次传全量 fd 且内核遍历；epoll 用红黑树注册 fd、就绪链表回调通知，O(1) 获取就绪事件，适合海量连接。Redis、Nginx 的事件驱动都基于它。" },
      { t: "面试问答", d: "", qa: [
        { q: "协程和线程的区别是什么？", a: "线程由内核调度，切换要陷入内核态；协程是用户态轻量执行单元，切换只保存寄存器上下文、成本极低，但无法利用多核（除非配合多线程调度器），且阻塞系统调用会卡住整个调度循环。Go 的 goroutine、Python 的 asyncio 都是典型实现。" },
      ] },
    ],
  },
  {
    id: "net", icon: "🌐", name: "计算机网络",
    desc: "TCP/UDP、握手挥手、HTTP/HTTPS、DNS——从传输层到应用层一条线。",
    items: [
      { t: "TCP 与 UDP", d: "TCP 面向连接、可靠（确认重传、滑动窗口、拥塞控制）、字节流；UDP 无连接、不可靠、报文保边界、开销小。选型：文件传输/网页用 TCP，直播/游戏/DNS 用 UDP。" },
      { t: "三次握手与四次挥手", d: "握手 SYN → SYN+ACK → ACK：确认双方收发能力并同步序列号。挥手 FIN → ACK → FIN → ACK：被动方可能还有数据要发所以 ACK 先单独回。TIME_WAIT 等 2MSL 防止旧报文干扰新连接。" },
      { t: "HTTP 与 HTTPS", d: "HTTP1.1 队头阻塞、2 多路复用、3 基于 QUDC/UDP。HTTPS = TLS 握手（非对称交换密钥）+ 对称加密通信 + 证书链校验身份。常考：为什么对称加密还要非对称——非对称慢，只用来安全地商量对称密钥。" },
      { t: "从输入 URL 到页面展示", d: "DNS 解析（缓存逐级回源）→ TCP 握手（HTTPS 再加 TLS）→ 发送 HTTP 请求 → 服务器响应 → 浏览器解析 HTML 构建 DOM/CSSOM → 渲染树 → 布局绘制。经典综合题，每层都要能展开。" },
      { t: "面试问答", d: "", qa: [
        { q: "TCP 粘包是怎么回事，怎么解决？", a: "TCP 是字节流没有消息边界，应用层读到的「一包」可能粘着多条或多条被拆开——这不是 TCP 的 bug 而是流语义。解决：定长消息、分隔符（如 \\n）、长度前缀（先读 4 字节长度再读 body），HTTP 的 Content-Length 就是长度前缀的实例。" },
      ] },
    ],
  },
  {
    id: "db", icon: "🗄", name: "数据库与缓存",
    desc: "索引、事务、隔离级别、SQL 优化与 Redis——后端面试的绝对高频区。",
    items: [
      { t: "索引为什么用 B+ 树", d: "数据只在叶子节点且叶子成链表，范围查询与排序友好；层高通常 3 层以内，千万行约 3 次磁盘 IO。相比哈希索引（不支持范围）、二叉树（太深）、B 树（非叶也存数据，扇出小）综合最优。" },
      { t: "事务 ACID 与隔离级别", d: "原子性（undo log 回滚）、一致性（其余三者共同保证）、隔离性（锁 + MVCC）、持久性（redo log）。隔离级别：读未提交 → 读已提交 → 可重复读（MySQL 默认，MVCC+间隙锁）→ 串行化，逐级解决脏读/不可重复读/幻读。" },
      { t: "SQL 优化思路", d: "EXPLAIN 看执行计划：type 是否全表扫描、rows 扫描量、Extra 有无 filesort/temporary。常招：命中索引最左前缀、避免函数包裹索引列、大分页改游标（where id > ? limit n）、大事务拆小。" },
      { t: "Redis 缓存三连问", d: "穿透（查不存在的数据）：布隆过滤器/空值缓存；击穿（热点 key 过期）：互斥锁/逻辑过期；雪崩（大量 key 同时过期）：随机 TTL/多级缓存。缓存一致性常用「先更新库再删缓存」+ 延迟双删。" },
      { t: "面试问答", d: "", qa: [
        { q: "Redis 为什么快？", a: "纯内存操作 + 单线程命令执行省去锁与上下文切换 + epoll 事件驱动 + 高效数据结构（SDS、跳表、压缩列表、intset）。6.0 后网络 IO 多线程化但命令执行仍是单线程，保证原子性语义。" },
      ] },
    ],
  },
  {
    id: "js", icon: "⚙️", name: "JavaScript 与前端",
    desc: "闭包、原型链、事件循环、异步——前端岗与全栈岗的必考区。",
    items: [
      { t: "作用域与闭包", d: "JS 是词法作用域：函数在定义处确定变量查找链。闭包 = 函数 + 定义时的词法环境，让内部函数持续访问外部变量（计数器、柯里化、模块模式）。代价是变量不能回收，滥用易内存泄漏。" },
      { t: "原型与继承", d: "访问属性沿 __proto__ 链上溯到 Object.prototype；构造函数的 prototype 是实例的原型。class 是原型继承的语法糖。instanceof 沿原型链检测构造函数 prototype。" },
      { t: "事件循环", d: "调用栈空后：先清空所有微任务（Promise.then、queueMicrotask），再取一个宏任务（setTimeout、I/O），如此循环。所以 Promise.then 总比 setTimeout(fn,0) 先执行。渲染在每轮宏任务之间按需发生。" },
      { t: "Promise 与 async/await", d: "Promise 三态不可逆；then 返回新 Promise 形成链。async 函数返回 Promise，await 暂停当前函数把后续塞进微任务。并发用 Promise.all（全成才成）/allSettled（都落定）/race（第一个落定）。" },
      { t: "面试问答", d: "", qa: [
        { q: "节流和防抖的区别与实现要点？", a: "防抖：事件停触发后延迟 n 毫秒才执行（搜索框输入），实现是每次触发清掉旧定时器；节流：n 毫秒内最多执行一次（滚动监听），实现是时间戳判断或定时器占位。都可用 {leading, trailing} 控制首末次是否执行。" },
      ] },
    ],
  },
];

/* ---------- 编程实练题库：JS 实现，tests 本地可跑，solution 为参考实现源码 ---------- */
const KB_PROBLEMS = [
  {
    id: "two-sum", title: "两数之和", diff: "简单", tags: ["数组", "哈希表"],
    desc: "给定整数数组 nums 与目标值 target，返回数组中和为 target 的两个元素的下标。同一元素不能用两次，答案唯一，返回顺序任意。",
    fn: "twoSum", starter: "function twoSum(nums, target) {\n  // 请在此实现\n}",
    tests: [
      { args: [[2, 7, 11, 15], 9], expect: [0, 1] },
      { args: [[3, 2, 4], 6], expect: [1, 2] },
      { args: [[3, 3], 6], expect: [0, 1] },
    ],
    hints: ["暴力是 O(n²)：对每个数再扫一遍找 target-x。", "用哈希表记录「值 → 下标」，边遍历边查 target-x 是否出现过，可降到 O(n)。", "注意先查再存，避免同一元素被用两次。"],
    solution: "function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}",
  },
  {
    id: "valid-parentheses", title: "有效的括号", diff: "简单", tags: ["栈", "字符串"],
    desc: "给定只含 ()[]{} 的字符串 s，判断括号是否全部正确闭合且嵌套有序。正确返回 true，否则 false。空字符串视为有效。",
    fn: "isValid", starter: "function isValid(s) {\n  // 请在此实现\n}",
    tests: [
      { args: ["()"], expect: true },
      { args: ["()[]{}"], expect: true },
      { args: ["(]"], expect: false },
      { args: ["([)]"], expect: false },
      { args: ["{[]}"], expect: true },
    ],
    hints: ["后出现的左括号必须先被闭合——这是典型的栈结构。", "左括号入栈；遇到右括号时，栈顶必须是它对应的左括号，否则无效。", "最后栈必须为空（还有剩余左括号也是无效的）。"],
    solution: "function isValid(s) {\n  const pair = { ')': '(', ']': '[', '}': '{' };\n  const stack = [];\n  for (const c of s) {\n    if (c === '(' || c === '[' || c === '{') stack.push(c);\n    else if (stack.pop() !== pair[c]) return false;\n  }\n  return stack.length === 0;\n}",
  },
  {
    id: "binary-search", title: "二分查找", diff: "简单", tags: ["数组", "二分"],
    desc: "给定升序数组 nums 与目标值 target，返回 target 的下标；不存在返回 -1。要求时间复杂度 O(log n)。",
    fn: "binarySearch", starter: "function binarySearch(nums, target) {\n  // 请在此实现\n}",
    tests: [
      { args: [[-1, 0, 3, 5, 9, 12], 9], expect: 4 },
      { args: [[-1, 0, 3, 5, 9, 12], 2], expect: -1 },
      { args: [[5], 5], expect: 0 },
      { args: [[], 1], expect: -1 },
    ],
    hints: ["维护闭区间 [lo, hi]，循环条件 lo <= hi。", "mid = Math.floor((lo + hi) / 2)；比 target 小则 lo = mid + 1，大则 hi = mid - 1。", "注意空数组要先返回 -1（循环条件本身能兜住，但别让 mid 计算越界）。"],
    solution: "function binarySearch(nums, target) {\n  let lo = 0, hi = nums.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >> 1;\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) lo = mid + 1;\n    else hi = mid - 1;\n  }\n  return -1;\n}",
  },
  {
    id: "max-subarray", title: "最大子数组和", diff: "中等", tags: ["动态规划", "数组"],
    desc: "给定整数数组 nums（含负数），找到和最大的连续子数组，返回其和。至少包含一个元素。",
    fn: "maxSubArray", starter: "function maxSubArray(nums) {\n  // 请在此实现\n}",
    tests: [
      { args: [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], expect: 6 },
      { args: [[1]], expect: 1 },
      { args: [[5, 4, -1, 7, 8]], expect: 23 },
      { args: [[-3, -1, -2]], expect: -1 },
    ],
    hints: ["定义 f(i) = 以 i 结尾的最大子数组和。", "转移：f(i) = max(nums[i], f(i-1) + nums[i])——前面的累积如果是负数就弃掉。", "答案取所有 f(i) 的最大值；可以只存一个变量滚动计算（Kadane 算法）。"],
    solution: "function maxSubArray(nums) {\n  let best = nums[0], cur = nums[0];\n  for (let i = 1; i < nums.length; i++) {\n    cur = Math.max(nums[i], cur + nums[i]);\n    best = Math.max(best, cur);\n  }\n  return best;\n}",
  },
  {
    id: "climb-stairs", title: "爬楼梯", diff: "简单", tags: ["动态规划", "斐波那契"],
    desc: "你在爬一个 n 阶楼梯，每次可以爬 1 或 2 阶，问有多少种不同的走法。n ≥ 1。",
    fn: "climbStairs", starter: "function climbStairs(n) {\n  // 请在此实现\n}",
    tests: [
      { args: [1], expect: 1 },
      { args: [2], expect: 2 },
      { args: [3], expect: 3 },
      { args: [10], expect: 89 },
    ],
    hints: ["走到第 n 阶的最后一步，要么从 n-1 迈 1 阶，要么从 n-2 迈 2 阶。", "所以 f(n) = f(n-1) + f(n-2)——就是斐波那契数列（平移一位）。", "递归会重复计算，用两个变量滚动即可 O(n) 时间 O(1) 空间。"],
    solution: "function climbStairs(n) {\n  let a = 1, b = 1;\n  for (let i = 2; i <= n; i++) {\n    const c = a + b;\n    a = b;\n    b = c;\n  }\n  return b;\n}",
  },
  {
    id: "dedupe", title: "有序数组去重", diff: "简单", tags: ["双指针", "数组"],
    desc: "给定升序数组 nums，原地删除重复项使每个元素只出现一次，返回去重后的长度 k（前 k 个元素为结果）。要求 O(1) 额外空间。",
    fn: "removeDuplicates", starter: "function removeDuplicates(nums) {\n  // 请在此实现\n}",
    tests: [
      { args: [[1, 1, 2]], expect: 2 },
      { args: [[0, 0, 1, 1, 1, 2, 2, 3, 3, 4]], expect: 5 },
      { args: [[7]], expect: 1 },
    ],
    hints: ["慢指针指向「已去重部分的末尾」，快指针向前扫描。", "当 nums[fast] !== nums[slow] 时，把它放到 slow+1 的位置并前移慢指针。", "返回去重长度 = 慢指针下标 + 1。"],
    solution: "function removeDuplicates(nums) {\n  if (nums.length === 0) return 0;\n  let k = 1;\n  for (let i = 1; i < nums.length; i++) {\n    if (nums[i] !== nums[k - 1]) {\n      nums[k] = nums[i];\n      k++;\n    }\n  }\n  return k;\n}",
  },
  {
    id: "merge-sorted", title: "合并两个有序数组", diff: "简单", tags: ["双指针", "数组"],
    desc: "nums1 前 m 个元素与 nums2 的 n 个元素各自升序（nums1 长度为 m+n，尾部留空）。原地合并使 nums1 整体升序。",
    fn: "merge", starter: "function merge(nums1, m, nums2, n) {\n  // 请在此实现\n}",
    tests: [
      { args: [[1, 2, 3, 0, 0, 0], 3, [2, 5, 6], 3], expect: [1, 2, 2, 3, 5, 6] },
      { args: [[1], 1, [], 0], expect: [1] },
      { args: [[0], 0, [1], 1], expect: [1] },
    ],
    hints: ["从后往前比较，把较大的放 nums1 末尾，就不会覆盖还没处理的元素。", "三个指针：i 指向 nums1 有效尾部、j 指向 nums2 尾部、k 指向 nums1 物理尾部。", "循环条件是 j >= 0；j 先耗尽时剩下的 nums1 前缀本来就在正确位置。"],
    solution: "function merge(nums1, m, nums2, n) {\n  let i = m - 1, j = n - 1, k = m + n - 1;\n  while (j >= 0) {\n    if (i >= 0 && nums1[i] > nums2[j]) nums1[k--] = nums1[i--];\n    else nums1[k--] = nums2[j--];\n  }\n  return nums1;\n}",
  },
  {
    id: "flatten", title: "数组扁平化", diff: "中等", tags: ["递归", "数组"],
    desc: "把可能嵌套任意层的数组拍平成一维。不使用 Array.prototype.flat。",
    fn: "flatten", starter: "function flatten(arr) {\n  // 请在此实现\n}",
    tests: [
      { args: [[1, [2, [3, [4]], 5]]], expect: [1, 2, 3, 4, 5] },
      { args: [[]], expect: [] },
      { args: [[1, [2], 3]], expect: [1, 2, 3] },
    ],
    hints: ["遍历每个元素：是数组就递归拍平后逐个放入结果，否则直接放入。", "递归深度即嵌套深度，任意层嵌套自然由递归兜住。", "也可以用栈 + 迭代避免深嵌套爆栈，面试可以主动提。"],
    solution: "function flatten(arr) {\n  const out = [];\n  for (const x of arr) {\n    if (Array.isArray(x)) out.push(...flatten(x));\n    else out.push(x);\n  }\n  return out;\n}",
  },
  {
    id: "chunk", title: "数组分块", diff: "简单", tags: ["数组", "实现"],
    desc: "把数组按 size 切成若干子数组，最后一块可以不满。size 为正整数。",
    fn: "chunk", starter: "function chunk(arr, size) {\n  // 请在此实现\n}",
    tests: [
      { args: [[1, 2, 3, 4, 5], 2], expect: [[1, 2], [3, 4], [5]] },
      { args: [[1, 2, 3], 5], expect: [[1, 2, 3]] },
      { args: [[], 3], expect: [] },
    ],
    hints: ["以步长 size 跳着截取：for (let i = 0; i < arr.length; i += size)。", "每轮取 arr.slice(i, i + size)，slice 越界自动截断，最后一块不满是自然结果。", "注意空数组要返回 []，循环条件天然满足。"],
    solution: "function chunk(arr, size) {\n  const out = [];\n  for (let i = 0; i < arr.length; i += size) {\n    out.push(arr.slice(i, i + size));\n  }\n  return out;\n}",
  },
  {
    id: "longest-prefix", title: "最长公共前缀", diff: "简单", tags: ["字符串", "数组"],
    desc: "查找字符串数组中的最长公共前缀，不存在公共前缀返回空字符串。",
    fn: "longestCommonPrefix", starter: "function longestCommonPrefix(strs) {\n  // 请在此实现\n}",
    tests: [
      { args: [["flower", "flow", "flight"]], expect: "fl" },
      { args: [["dog", "racecar", "car"]], expect: "" },
      { args: [["abc"]], expect: "abc" },
    ],
    hints: ["以第一个字符串为候选前缀，逐个与其他串对比收缩。", "也可以按列比较：第 i 列所有串字符相同才能把前缀延长一位。", "空数组直接返回 \"\"；某个串是空串时前缀必为 \"\"。"],
    solution: "function longestCommonPrefix(strs) {\n  if (!strs.length) return \"\";\n  let p = strs[0];\n  for (let i = 1; i < strs.length; i++) {\n    while (!strs[i].startsWith(p)) p = p.slice(0, p.length - 1);\n  }\n  return p;\n}",
  },
];

/* ============================================================
 * v10 · 面经知识库扩充（8 → 40）
 * ============================================================ */
KB.push(
  // ----- 公司面经 -----
  { title: "腾讯后端一面高频问题（合成面经）", source: "合成面经·腾讯后端（示例）", tags: ["腾讯","后端","一面","C++"], content: "腾讯后端一面重基础：C++ 内存模型、虚函数、智能指针、多线程同步；算法题偏字符串与链表；项目要求讲清技术选型与压测数据。" },
  { title: "阿里 Java 后端二面（合成面经）", source: "合成面经·阿里Java后端（示例）", tags: ["阿里","Java","二面","JVM"], content: "阿里 Java 二面深挖 JVM：GC 算法对比、CMS/G1 区别、JVM 调优经验；中间件常考 RocketMQ 顺序消息、事务消息实现；分布式事务方案设计。" },
  { title: "美团算法岗面试流程（合成面经）", source: "合成面经·美团算法（示例）", tags: ["美团","算法","机器学习"], content: "美团算法岗：一面基础（LR 与 GBDT 区别、过拟合）；二面项目（推荐系统、特征工程）；三面系统设计（如何设计外卖推荐系统）；HR 面关注学习能力。" },
  { title: "字节前端三面（合成面经）", source: "合成面经·字节前端（示例）", tags: ["字节","前端","三面","性能优化"], content: "字节前端三面：性能优化（首屏、懒加载、SSR）；工程化（Webpack/Vite 原理）；手写 Promise.all、防抖节流、深拷贝；项目深挖技术选型。" },
  { title: "拼多多数据分析面试（合成面经）", source: "合成面经·拼多多数据分析（示例）", tags: ["拼多多","数据分析","SQL"], content: "拼多多数分：SQL 多表关联 + 窗口函数（必考）；业务题如 GMV 下降如何拆解；AB 实验设计与显著性判断；Excel 建模能力。" },
  { title: "华为研发岗综合面（合成面经）", source: "合成面经·华为研发（示例）", tags: ["华为","研发","综合面"], content: "华为研发：技术面重基础（数据结构、操作系统、网络）；综合面关注抗压能力、团队协作、职业规划；性格测试需提前了解企业文化。" },
  { title: "小米产品经理面试（合成面经）", source: "合成面经·小米产品（示例）", tags: ["小米","产品经理","案例分析"], content: "小米 PM：产品 Sense（如何改进手机系统）；数据分析（留存下降怎么办）；竞品分析（小米 vs 友商）；逻辑表达清晰，准备 2 个完整项目案例。" },
  { title: "网易游戏策划面试（合成面经）", source: "合成面经·网易游戏策划（示例）", tags: ["网易","游戏策划","数值"], content: "网易游戏策划：系统设计（设计一个社交玩法）；数值计算（用 Excel 建立数值模型）；游戏阅历（准备 3 款拆解深度案例）；笔试含游戏拆解报告。" },

  // ----- 技术八股 -----
  { title: "操作系统进程与线程区别（合成题库）", source: "合成题库·操作系统（示例）", tags: ["操作系统","进程","线程"], content: "进程是资源分配单位，有独立地址空间；线程是调度单位，共享进程资源；进程切换开销大（需切换页表），线程切换开销小；进程通信方式：管道、消息队列、共享内存、信号量、Socket。" },
  { title: "TCP 三次握手四次挥手（合成题库）", source: "合成题库·网络（示例）", tags: ["TCP","网络","握手"], content: "三次握手：SYN → SYN+ACK → ACK；目的是确认双方收发能力并同步序列号。四次挥手：FIN → ACK → FIN → ACK；TIME_WAIT 等待 2MSL 确保最后 ACK 到达，防止旧连接数据干扰。" },
  { title: "HTTP 与 HTTPS 区别（合成题库）", source: "合成题库·网络（示例）", tags: ["HTTP","HTTPS","网络"], content: "HTTP 明文传输，HTTPS 通过 TLS 加密；HTTPS 默认 443 端口，HTTP 为 80；HTTPS 需要 CA 证书，握手多 2 个 RTT；HTTPS 防篡改、防窃听、防冒充。" },
  { title: "JVM 内存结构与 GC（合成题库）", source: "合成题库·JVM（示例）", tags: ["JVM","Java","GC"], content: "JVM 内存：堆、栈、方法区、程序计数器、本地方法栈；堆分新生代（Eden + 2 个 Survivor）和老年代；GC 算法：标记清除、复制、标记整理；常见收集器：CMS、G1、ZGC。" },
  { title: "MySQL 事务隔离级别（合成题库）", source: "合成题库·MySQL（示例）", tags: ["MySQL","事务","隔离级别"], content: "四种隔离级别：读未提交、读已提交（RC）、可重复读（RR，MySQL 默认）、串行化；RC 解决脏读，RR 解决不可重复读（通过 MVCC），串行化解决幻读（通过间隙锁）。" },
  { title: "Redis 持久化 RDB 与 AOF（合成题库）", source: "合成题库·Redis（示例）", tags: ["Redis","持久化","RDB","AOF"], content: "RDB：定时快照，文件小恢复快，但可能丢数据；AOF：追加写日志，可配置 everysec / always / no，丢数据少但文件大；生产建议 RDB + AOF 混合使用。" },
  { title: "分布式锁的三种实现（合成题库）", source: "合成题库·分布式（示例）", tags: ["分布式锁","Redis","ZooKeeper"], content: "1）Redis SET NX + 过期时间（注意锁续期）；2）ZooKeeper 临时顺序节点；3）数据库唯一索引；Redis 性能最好但需处理续期和误删，ZooKeeper 更可靠但性能略低。" },
  { title: "CAP 与 BASE 理论（合成题库）", source: "合成题库·分布式（示例）", tags: ["CAP","BASE","分布式"], content: "CAP：一致性、可用性、分区容错性三者不可兼得，分布式系统必须保 P；BASE：基本可用、软状态、最终一致；常见选择：CP（ZooKeeper）vs AP（Eureka）。" },
  { title: "微服务架构核心组件（合成题库）", source: "合成题库·微服务（示例）", tags: ["微服务","架构","Spring Cloud"], content: "核心组件：注册中心（Nacos/Eureka）、配置中心、网关（Gateway）、负载均衡、熔断降级（Sentinel/Hystrix）、链路追踪（SkyWalking）、消息队列。" },

  // ----- 算法与手撕 -----
  { title: "手撕：LRU 缓存（合成题库）", source: "合成题库·手撕（示例）", tags: ["手撕","LRU","数据结构"], content: "LRU 用哈希表 + 双向链表实现，get/put O(1)；面试变体：LFU、带过期时间；注意判空、边界条件、并发场景加锁。" },
  { title: "手撕：反转链表（合成题库）", source: "合成题库·手撕（示例）", tags: ["手撕","链表","算法"], content: "双指针迭代法：pre=null, cur=head; while(cur){ next=cur.next; cur.next=pre; pre=cur; cur=next; } return pre；递归法注意终止条件与栈溢出。" },
  { title: "手撕：Promise.all 实现（合成题库）", source: "合成题库·手撕（前端）", tags: ["手撕","Promise","前端"], content: "核心：维护 count 和 results 数组；遍历 promises，每个 then 里 count++，当 count===len 时 resolve(results)；注意处理非 Promise 值和错误短路。" },
  { title: "手撕：快排与归并（合成题库）", source: "合成题库·手撕（示例）", tags: ["手撕","快排","归并"], content: "快排：选基准，分治，平均 O(n log n)，最坏 O(n²)，不稳定；归并：分治 + 合并有序数组，稳定 O(n log n)，需 O(n) 额外空间。面试常考快排优化（三数取中、小数组插排）。" },

  // ----- 行为面试 -----
  { title: "STAR 法则与行为面试（合成题库）", source: "合成题库·行为面试（示例）", tags: ["行为面试","STAR","软技能"], content: "STAR：Situation 背景（1 句）、Task 目标（1 句）、Action 行动（2-3 个关键动作，突出个人贡献）、Result 结果（量化数据）；常考题：最有成就感的项目、最大的失败、与团队冲突如何处理。" },
  { title: "自我介绍 3 分钟模板（合成题库）", source: "合成题库·自我介绍（示例）", tags: ["自我介绍","面试技巧"], content: "结构：背景（学校/专业/届别）+ 核心技能（3 个关键词）+ 代表项目（1 个，用 STAR）+ 求职动机（为什么这个岗位/公司）。控制在 90-180 秒，突出与岗位强相关的经历。" },
  { title: "如何回答「你的缺点」（合成题库）", source: "合成题库·面试技巧（示例）", tags: ["面试技巧","缺点"], content: "避坑：不要说「我太追求完美」这种套路；建议说一个真实但可改进的缺点 + 具体改进动作 + 目前的改善效果；如「公开表达不够自信 → 主动争取了 3 次技术分享 → 现在能独立主持组会」。" },
  { title: "谈薪与 offer 选择（合成题库）", source: "合成题库·谈薪（示例）", tags: ["谈薪","offer"], content: "1）先了解市场价；2）不要先报具体数字，让 HR 先说范围；3）综合考虑：薪资结构、base 地点、团队、成长空间、行业前景；4）有竞争 offer 时礼貌告知，但不要撒谎。" },

  // ----- 综合与行业 -----
  { title: "应届生求职时间线（合成指南）", source: "合成指南·求职时间线", tags: ["求职","校招","时间线"], content: "大三暑假：暑期实习（可转正）；大四 9-10 月：秋招提前批 + 正式批；11-12 月：补录与补招；春招（3-4 月）：补录；建议：提前 3 个月准备简历与项目，暑期实习是秋招最重要的跳板。" },
  { title: "无实习如何提升简历竞争力（合成指南）", source: "合成指南·简历提升", tags: ["简历","实习","项目"], content: "1）开源贡献（提 PR 到自己常用的库）；2）独立项目（有线上地址 + 数据）；3）实战（Kaggle、天池、蓝桥杯）；4）技术博客（沉淀思考，面试官会看）；5）课程项目深挖（把课程项目做到极致）。" },
  { title: "AI 时代求职趋势（合成报告）", source: "合成报告·AI 求职趋势", tags: ["AI","趋势","求职"], content: "近年趋势：1）AI 工程化人才需求激增（会调 API 是基础，懂 RAG/Agent 编排是加分）；2）传统前端/后端岗位要求「AI 集成能力」；3）Prompt 工程、MCP 生态是新兴方向；4）软技能（沟通、业务理解）权重提升。" },
  { title: "技术面试常见套路（合成指南）", source: "合成指南·面试套路", tags: ["面试","套路","技巧"], content: "1）不会的问题：先说思路，再写伪代码，避免沉默；2）遇到 bug：说明排查过程，体现调试能力；3）手撕代码：先问边界条件，再写主体；4）项目深挖：准备好「为什么这么做」「有什么替代方案」。" },
  { title: "简历投递渠道对比（合成指南）", source: "合成指南·投递渠道", tags: ["简历","投递","渠道"], content: "1）官网直投：命中率高但流程慢；2）内推：进度快，可查状态，但需要靠谱内推人；3）招聘平台：沟通成本高但机会多；4）校园宣讲会：部分公司现场收简历可直通面试。" },
  { title: "Linux 排障常用命令（合成题库）", source: "合成题库·Linux（示例）", tags: ["Linux","运维","排障"], content: "CPU/内存：top、free、vmstat；磁盘：df、du、iostat；网络：ss、netstat、tcpdump；进程：ps、pstree；日志：journalctl、tail -f、grep。面试官常问「线上 CPU 飙到 100% 怎么排查」，标准答法：top 找进程 → top -Hp 找线程 → jstack/perf 抓栈 → 定位热代码。" },
  { title: "Docker 与 Kubernetes 面试要点（合成题库）", source: "合成题库·云原生（示例）", tags: ["Docker","Kubernetes","云原生"], content: "Docker：镜像分层与 UnionFS、Dockerfile 优化（多阶段构建、减少层数）、容器与虚拟机区别（共享内核）。K8s：Pod/Deployment/Service/Ingress 关系、探针（liveness/readiness）、滚动更新与回滚、HPA 扩缩容、ConfigMap 与 Secret 区别。" }
);


/* ============================================================
 * beta1.0 · 检索层：BM25 + 端侧向量混合 + 特征重排（RAG retrieval）
 *   ① 分词：中文 bigram + 英文/数字整词（与 lib/ai/rag.ts 同款策略）
 *   ② BM25：k1=1.5 / b=0.75，标题字段加权（标题重复计入）+ 文档长度归一
 *   ③ 向量：all-MiniLM-L6-v2（Transformers.js，384 维，浏览器内推理，
 *           模型权重走浏览器缓存，零后端、零 API）；无模型文件时降级为
 *           n-gram hashing 向量（256 维，纯本地计算，离线可跑）
 *   ④ 融合：两路各自 min-max 归一分后加权求和（余弦 0.6 / BM25 0.4）
 *   ⑤ 重排：对融合召回的 Top-8 候选用 5 个可解释词面/结构特征精排
 *           （标题覆盖 / 标签覆盖 / 短语命中 / 类型先验 / 长度先验）
 *   ⑥ 缓存：40 条面经向量预计算一次写入 localStorage，二次访问零推理
 * ============================================================ */
const VEC_CFG = {
  dimHash: 256,
  dimMinilm: 384,
  model: "Xenova/all-MiniLM-L6-v2",
  /* 运行时库：fastly 节点在国内实测最快；cdn.jsdelivr 主域间歇不可达，降为备选 */
  cdn: [
    "https://fastly.jsdelivr.net/npm/@xenova/transformers@2.17.2",
    "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2",
    "https://esm.sh/@xenova/transformers@2.17.2",
    "https://unpkg.com/@xenova/transformers@2.17.2",
  ],
  cdnTimeout: 10000,        // 单个运行时源的最长等待（避免国内网络下长时间挂起）
  /**
   * 权重源（按优先级）：
   *   ① 本站同源的 models/ —— 权重随站点一起发布，同源读取，零跨域、零墙（首选）
   *   ② GitHub Pages 上的 models/ —— 带 Access-Control-Allow-Origin: *
   *   ③ hf-mirror.com —— 国内可访问，但其响应缺 ACAO，浏览器 fetch 会被 CORS 拦
   *   ④ huggingface.co —— 国内基本不可达，仅作最后的兜底
   */
  hosts: [
    "https://penguin-zhou.github.io/FutureMirror/models/",
    "https://hf-mirror.com/",
    "https://huggingface.co/",
  ],
  probeTimeout: 8000,       // 单个权重源的连通性探测上限
  /* ONNX Runtime 的 wasm 运行时：站点自托管优先，CDN 兜底 */
  ortPath: "ort/",
  ortCdn: "https://fastly.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/",
  storeKey: "fm_kb_vec_v1",
  wVec: 0.6,        // 融合权重：余弦相似度
  wBm25: 0.4,       // 融合权重：BM25
  minCosMinilm: 0.15,   // 纯语义召回门槛（MiniLM）
  minCosHash: 0.32,     // 纯语义召回门槛（hashing，无真实语义能力，门槛更高）
};

const vecIndex = {
  provider: "none",     // none | hash | minilm
  dim: 0,
  model: "",
  vectors: null,
  extractor: null,
  ready: false,
  building: false,
  source: "",           // memory | cache
  builtAt: 0,
  reloadTried: false,
};

/* ---------- 分词：英文/数字整词 + 中文 bigram ---------- */
function tokenList(text) {
  const raw = String(text).toLowerCase()
    .split(/[\s，。、；：？！,.;:?!()（）[\]{}"'“”…·\u3000]+/).filter(t => t.length >= 2);
  const out = raw.slice();
  for (const t of raw) {
    if (/[\u4e00-\u9fff]/.test(t)) {
      for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
    }
  }
  return out;
}

function tokenize(text) { return [...new Set(tokenList(text))]; }

/* ---------- BM25 索引（惰性构建，KB 为静态数据只建一次） ---------- */
let BM25_INDEX = null;
function bm25Index() {
  if (BM25_INDEX) return BM25_INDEX;
  const docs = KB.map(entry => {
    // 标题重复一次 = 标题字段权重 ×2
    const list = tokenList(`${entry.title} ${entry.title} ${entry.tags.join(" ")} ${entry.content}`);
    const tf = new Map();
    for (const t of list) tf.set(t, (tf.get(t) || 0) + 1);
    return { tf, len: list.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  BM25_INDEX = {
    docs, df,
    N: docs.length,
    avgdl: docs.reduce((s, d) => s + d.len, 0) / docs.length,
    k1: 1.5, b: 0.75,
  };
  return BM25_INDEX;
}

function bm25Score(qTokens) {
  const { docs, df, N, avgdl, k1, b } = bm25Index();
  return docs.map(d => {
    let s = 0;
    for (const t of qTokens) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));   // 恒正，避免高频词负权重
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / avgdl));
    }
    return s;
  });
}

/* ---------- 向量层 ---------- */
function docVecText(entry) {
  return `${entry.title}。${entry.tags.join("、")}。${entry.content}`;
}

function l2normalize(vec) {
  let n = 0;
  for (const x of vec) n += x * x;
  n = Math.sqrt(n) || 1;
  return vec.map(x => Math.round((x / n) * 10000) / 10000);
}

/* 有符号特征哈希：同一 token 落两个桶一正一负，降低碰撞导致的相似度虚高 */
function hashEmbed(text, dim) {
  const v = new Array(dim).fill(0);
  const toks = tokenize(text).slice(0, 160);
  for (const tok of toks) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    v[h % dim] += 1;
    v[(h >>> 11) % dim] -= 1;
  }
  return l2normalize(v);
}

function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function buildHashIndex() {
  vecIndex.provider = "hash";
  vecIndex.dim = VEC_CFG.dimHash;
  vecIndex.model = "n-gram hashing（离线兜底）";
  vecIndex.vectors = KB.map(e => hashEmbed(docVecText(e), VEC_CFG.dimHash));
  vecIndex.ready = true;
  vecIndex.source = "memory";
  vecIndex.builtAt = Date.now();
  return vecIndex.vectors;
}

function persistVecIndex() {
  try {
    localStorage.setItem(VEC_CFG.storeKey, JSON.stringify({
      v: 1,
      provider: vecIndex.provider,
      dim: vecIndex.dim,
      model: vecIndex.model,
      n: KB.length,
      builtAt: vecIndex.builtAt,
      vectors: vecIndex.vectors,
    }));
    return true;
  } catch (e) { return false; }   // 隐私模式 / 配额不足：内存态继续可用
}

function restoreVecIndex() {
  try {
    const raw = localStorage.getItem(VEC_CFG.storeKey);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (!d || d.n !== KB.length || !Array.isArray(d.vectors) || d.vectors.length !== KB.length) return false;
    if (!d.vectors[0] || d.vectors[0].length !== d.dim) return false;
    vecIndex.provider = d.provider || "hash";
    vecIndex.dim = d.dim;
    vecIndex.model = d.model || "";
    vecIndex.vectors = d.vectors;
    vecIndex.ready = true;
    vecIndex.source = "cache";
    vecIndex.builtAt = d.builtAt || 0;
    return true;
  } catch (e) { return false; }
}

/* 同步确保索引可用：优先 localStorage 缓存，其次现算 hashing 向量（毫秒级） */
function ensureVecIndex() {
  if (vecIndex.ready && vecIndex.vectors && vecIndex.vectors.length === KB.length) return true;
  if (restoreVecIndex()) { renderVecBar(); return true; }
  buildHashIndex();
  persistVecIndex();
  renderVecBar();
  return true;
}

/* ---------- 混合打分 ---------- */
function scoreAll(qTokens, queryVec) {
  const bm = bm25Score(qTokens);
  const maxBm = bm.reduce((m, x) => Math.max(m, x), 0);
  const vecs = vecIndex.vectors;
  const useVec = !!(queryVec && vecs && vecs.length === KB.length && queryVec.length === vecs[0].length);
  const gate = vecIndex.provider === "minilm" ? VEC_CFG.minCosMinilm : VEC_CFG.minCosHash;
  const out = [];
  KB.forEach((entry, i) => {
    const lexical = bm[i] > 0;
    const cos = useVec ? Math.max(0, cosine(queryVec, vecs[i])) : 0;
    if (!lexical && !(useVec && cos >= gate)) return;
    const bmNorm = maxBm > 0 ? bm[i] / maxBm : 0;
    const score = VEC_CFG.wVec * cos + VEC_CFG.wBm25 * bmNorm;
    if (score <= 0.001) return;
    out.push({
      entry, index: i,
      bm25: +bm[i].toFixed(3),
      bm25Norm: +bmNorm.toFixed(3),
      cos: +cos.toFixed(3),
      score: +score.toFixed(4),
    });
  });
  return out.sort((a, b) => b.score - a.score);
}

/* ---------- 重排序：混合召回复用后的精排 ---------- */
/* 为什么需要重排：加权融合假设「余弦高」与「词面准」等价重要，但面试
 * 场景里「标题命中查询意图」几乎总是更强信号——用户搜「字节后端二面」，
 * 标题含这四个字的条目应排在只含「后端」二字的条目前面。重排阶段把
 * 这类可解释的词面/结构特征显式建模，且每个特征的得分都随证据展示。 */
const RERANK_CFG = {
  topN: 8,                                   // 先混合召回 8 条候选，再重排
  wHybrid: 0.55,                             // 最终分中混合分的权重
  wFeat: 0.45,                               // 最终分中特征分的权重
  featW: { title: 0.34, tag: 0.22, phrase: 0.24, type: 0.12, len: 0.08 },
  typePrior: { "合成面经": 1.0, "合成JD": 0.95, "合成题库": 0.9, "合成指南": 0.85, "合成报告": 0.8 },
  idealLen: 170,                             // 条目正理想长度（过短信息量不足，过长稀释密度）
};

/* 查询词在文本中的覆盖率 [0,1]（bigram 已含在 qTokens 中） */
function coverage(tokens, text) {
  if (!tokens.length || !text) return 0;
  const t = String(text).toLowerCase();
  let hit = 0;
  for (const tok of tokens) if (t.includes(tok)) hit++;
  return hit / tokens.length;
}

/* 最长公共子串占比：raw 查询与目标文本的 LCS 长度 / 较短串长度。
 * 滚动数组版 DP，O(n·m)，查询与条目都是短文本，开销可忽略。 */
function lcsRatio(a, b) {
  if (!a || !b) return 0;
  const A = String(a).toLowerCase(), B = String(b).toLowerCase();
  const prev = new Array(B.length + 1).fill(0);
  let best = 0;
  for (let i = 1; i <= A.length; i++) {
    let diag = 0;                              // 上一行第 j-1 列的值
    for (let j = 1; j <= B.length; j++) {
      const above = prev[j];
      prev[j] = A[i - 1] === B[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) best = prev[j];
      diag = above;
    }
  }
  return best / Math.max(1, Math.min(A.length, B.length));
}

/* 对混合召回的候选池重排；返回按 final 降序的完整分解（供证据展示） */
function rerank(query, pool) {
  if (!pool.length) return [];
  const qToks = tokenize(query);
  const rawQ = String(query).trim().toLowerCase();
  const maxHybrid = pool.reduce((m, r) => Math.max(m, r.score), 0) || 1;
  return pool.map(r => {
    const e = r.entry;
    const title = coverage(qToks, e.title);
    const tag = coverage(qToks, (e.tags || []).join(" "));
    // 标题中的完整短语比正文中的同样短语更有说服力（×1.0 vs ×0.6）
    const phrase = Math.max(lcsRatio(rawQ, e.title), lcsRatio(rawQ, e.content) * 0.6);
    const type = RERANK_CFG.typePrior[String(e.source).split("·")[0]] ?? 0.85;
    const len = Math.max(0, 1 - Math.abs(String(e.content).length - RERANK_CFG.idealLen)
      / (RERANK_CFG.idealLen * 2));
    const feat = RERANK_CFG.featW.title * title + RERANK_CFG.featW.tag * tag
      + RERANK_CFG.featW.phrase * phrase + RERANK_CFG.featW.type * type
      + RERANK_CFG.featW.len * len;
    const hybridNorm = r.score / maxHybrid;
    const final = RERANK_CFG.wHybrid * hybridNorm + RERANK_CFG.wFeat * feat;
    return {
      ...r,
      feat: { title: +title.toFixed(3), tag: +tag.toFixed(3), phrase: +phrase.toFixed(3), type, len: +len.toFixed(3) },
      featScore: +feat.toFixed(4),
      hybridNorm: +hybridNorm.toFixed(4),
      final: +final.toFixed(4),
    };
  }).sort((a, b) => b.final - a.final);
}

/* 同步检索：无模型时（hash / 缓存命中但模型未加载）走 BM25 + hashing 余弦 */
function hybridRetrieve(query, k = 3) {
  const qTokens = tokenize(query);
  if (!qTokens.length) return [];
  ensureVecIndex();
  const queryVec = vecIndex.provider === "minilm" && !vecIndex.extractor
    ? null
    : hashEmbed(query, VEC_CFG.dimHash);
  // 先混合召回 Top-N，再重排取 top-k（召回管「相关」，重排管「排序」）
  const pool = scoreAll(qTokens, queryVec).slice(0, RERANK_CFG.topN);
  return rerank(query, pool).slice(0, k);
}

/* 异步检索：MiniLM 已加载时用模型编码 query，走真实语义余弦 */
async function hybridRetrieveAsync(query, k = 3) {
  const qTokens = tokenize(query);
  if (!qTokens.length) return [];
  ensureVecIndex();
  let queryVec = null;
  if (vecIndex.provider === "minilm") {
    if (vecIndex.extractor) {
      try {
        const rows = await embedWithModel([query]);
        queryVec = rows[0];
      } catch (e) { queryVec = null; }
    } else if (!vecIndex.reloadTried && !vecIndex.building) {
      // 向量来自缓存但模型未在本会话加载：本次先走 BM25，同时后台热加载
      vecIndex.reloadTried = true;
      loadVecModel(true);
    }
  } else {
    queryVec = hashEmbed(query, VEC_CFG.dimHash);
  }
  const pool = scoreAll(qTokens, queryVec).slice(0, RERANK_CFG.topN);
  return rerank(query, pool).slice(0, k);
}

function retrieve(query, k = 3) { return hybridRetrieve(query, k).map(r => r.entry); }

/* ---------- Transformers.js 端侧模型 ---------- */
async function embedWithModel(texts) {
  const out = await vecIndex.extractor(texts, { pooling: "mean", normalize: true });
  const rows = typeof out.tolist === "function" ? out.tolist() : out;
  return rows.map(row => Array.from(row, x => Math.round(x * 10000) / 10000));
}

/* 给动态 import 加超时：国内网络下部分 CDN 会长时间挂起而不是快速失败 */
function importWithTimeout(url, ms) {
  let timer = null;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("连接超时")), ms);
  });
  // 用 then 包一层，把「不支持动态 import」之类的同步异常也转成异步 reject
  const task = Promise.resolve().then(() => import(url));
  return Promise.race([task, guard]).finally(() => { if (timer) clearTimeout(timer); });
}

/* 权重源列表：本站同源优先（自托管 models/），再退回公开镜像 */
function vecHosts() {
  const list = [];
  try {
    if (typeof location !== "undefined" && /^https?:$/.test(location.protocol)) {
      list.push(new URL("models/", location.href).href);
    }
  } catch (e) { /* 忽略：非浏览器环境 */ }
  list.push(...VEC_CFG.hosts);
  return Array.from(new Set(list));
}

function hostLabel(host) {
  try {
    const u = new URL(host);
    const same = typeof location !== "undefined" && u.origin === location.origin;
    return same ? "本站 models/" : u.host;
  } catch (e) {
    return host;
  }
}

/* 探测单个源：先取 config.json，能在超时内拿到合法 JSON 才值得加载 23MB 权重 */
async function probeHost(host) {
  if (typeof fetch !== "function") return true;   // jsdom 等无 fetch 环境，交给 pipeline 自己报错
  const url = `${host}${VEC_CFG.model}/resolve/main/config.json`;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, VEC_CFG.probeTimeout);
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok) return `HTTP ${res.status}`;
    const cfg = await res.json();
    return cfg && cfg.model_type ? true : "config 内容异常";
  } catch (e) {
    if (e && e.name === "AbortError") return "探测超时";
    return (e && e.message) || "网络不可达";
  } finally {
    clearTimeout(timer);
  }
}

/* 探测 ONNX 运行时 wasm 是否随该源一起托管（有则同源加载，避免 CDN 抖动导致后端初始化失败） */
async function probeWasm(host) {
  if (typeof fetch !== "function") return false;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, VEC_CFG.probeTimeout);
  try {
    const res = await fetch(`${host}${VEC_CFG.ortPath}ort-wasm-simd.wasm`, ctrl ? { method: "HEAD", signal: ctrl.signal } : { method: "HEAD" });
    return !!res.ok;
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function loadVecModel(silent) {
  if (vecIndex.building) return false;
  if (vecIndex.provider === "minilm" && vecIndex.extractor) {
    if (!silent) toast("MiniLM 端侧模型已就绪");
    return true;
  }
  vecIndex.building = true;
  renderVecBar();
  let failReason = "";
  try {
    /* ① 取运行时库：多个 CDN 逐个试，每个带超时 */
    let mod = null;
    for (let i = 0; i < VEC_CFG.cdn.length; i++) {
      setVecStatus(`正在加载 Transformers.js 运行时（源 ${i + 1}/${VEC_CFG.cdn.length}）…`, "load");
      try {
        const m = await importWithTimeout(VEC_CFG.cdn[i], VEC_CFG.cdnTimeout);
        if (m && typeof m.pipeline === "function") { mod = m; break; }
        failReason = "响应不含 pipeline";
      } catch (e) {
        failReason = (e && e.message) || "网络不可达";
      }
    }
    if (!mod) throw new Error(`运行时 CDN 均不可达（${failReason}）`);

    if (mod.env) {
      mod.env.allowLocalModels = false;
      mod.env.useBrowserCache = true;
      // wasm 运行时无需显式指定：transformers.js 会从运行时库自身所在 CDN 推导，
      // 因此换成哪个可用源，wasm 也跟着走，不会指向不可达的主域
    }

    /* ② 取模型权重：同源自托管优先，探测通过才下载（避免在不可达源上白等 23MB） */
    let extractor = null;
    const hostErrors = [];
    for (const host of vecHosts()) {
      const hostName = hostLabel(host);
      setVecStatus(`正在探测权重源：${hostName}…`, "load");
      const probe = await probeHost(host);
      if (probe !== true) {
        hostErrors.push(`${hostName}: ${probe}`);
        continue;
      }
      setVecStatus(`模型权重加载中（源：${hostName}，首次约 23MB，之后走浏览器缓存）…`, "load");
      try {
        if (mod.env) mod.env.remoteHost = host;
        /* wasm 运行时同样优先同源：CDN 一旦抖动，ORT 会直接报 no available backend */
        const wasmSameOrigin = await probeWasm(host);
        const wasmEnv = mod.env && mod.env.backends && mod.env.backends.onnx && mod.env.backends.onnx.wasm;
        if (wasmEnv) wasmEnv.wasmPaths = wasmSameOrigin ? `${host}${VEC_CFG.ortPath}` : VEC_CFG.ortCdn;
        extractor = await mod.pipeline("feature-extraction", VEC_CFG.model, {
          quantized: true,
          progress_callback: p => {
            if (p && p.status === "progress" && p.total) {
              setVecStatus(`模型权重下载中 ${Math.round(p.loaded / p.total * 100)}%（${hostName}）…`, "load");
            }
          },
        });
        break;
      } catch (e) {
        hostErrors.push(`${hostName}: ${(e && e.message) || "下载失败"}`);
      }
    }
    if (!extractor) throw new Error(`权重下载失败（${hostErrors.join("；")}）`);

    vecIndex.extractor = extractor;
    setVecStatus("正在为 40 条面经计算 384 维向量…", "load");
    const rows = await embedWithModel(KB.map(docVecText));
    vecIndex.provider = "minilm";
    vecIndex.dim = VEC_CFG.dimMinilm;
    vecIndex.model = VEC_CFG.model.replace("Xenova/", "");
    vecIndex.vectors = rows;
    vecIndex.ready = true;
    vecIndex.source = "memory";
    vecIndex.builtAt = Date.now();
    const cached = persistVecIndex();
    renderVecBar();
    setVecStatus(`MiniLM 就绪 · ${rows.length} 条 × ${rows[0].length} 维${cached ? " · 已写入 localStorage" : ""}`, "ok");
    if (!silent) toast("端侧向量索引已就绪（浏览器内计算，零 API）");
    return true;
  } catch (e) {
    vecIndex.building = false;
    renderVecBar();
    setVecStatus(`端侧模型加载失败：${e.message} · 已自动改用离线 hash 向量（${vecIndex.dim || VEC_CFG.dimHash}d，BM25 词面检索仍可用）`, "warn");
    if (!silent) toast("模型未能加载（网络受限），已保持离线 hash 向量；RAG 仍可用");
    return false;
  } finally {
    vecIndex.building = false;
  }
}

/* ---------- 索引状态条 ---------- */
function vecProviderLabel() {
  if (!vecIndex.ready) return "未初始化";
  if (vecIndex.provider === "minilm") return `MiniLM ${vecIndex.dim}d`;
  return `hash-ngram ${vecIndex.dim}d`;
}

function setVecStatus(text, kind) {
  const el = $("vec-status"), dot = $("vec-dot");
  if (el) el.textContent = text;
  if (dot) dot.className = "vec-dot " + (kind || "");
}

function renderVecBar() {
  const el = $("vec-status"), dot = $("vec-dot"), btn = $("vec-build-btn");
  if (!el) return;
  if (vecIndex.ready) {
    const tag = vecIndex.source === "cache" ? " · localStorage 缓存命中" : "";
    const sem = vecIndex.provider === "minilm" ? "语义" : "词面";
    el.textContent = `向量索引 ${vecIndex.vectors.length} 条 · ${vecProviderLabel()}（${sem}）${tag} · 融合 余弦×${VEC_CFG.wVec} + BM25×${VEC_CFG.wBm25} · 重排 5 特征`;
    setVecStatus(el.textContent, vecIndex.provider === "minilm" ? "ok" : "warn");
  } else {
    setVecStatus("向量索引未初始化", "");
  }
  if (dot) dot.className = "vec-dot " + (vecIndex.provider === "minilm" ? "ok" : (vecIndex.ready ? "warn" : ""));
  if (btn) {
    if (vecIndex.provider === "minilm" && vecIndex.ready) {
      btn.disabled = true;
      btn.textContent = "✅ MiniLM 端侧模型已就绪";
    } else if (vecIndex.building) {
      btn.disabled = true;
      btn.textContent = "⏳ 模型加载中…";
    } else {
      btn.disabled = false;
      btn.textContent = "⚡ 加载端侧模型 MiniLM（需联网，约 23MB）";
    }
  }
}

function askRagPreset(q) {
  $("rag-input").value = q;
  askRag();
}

/* v39：AI 生成内容的免责说明（合规底线——答案来自本地演示面经库，不得当作权威信息） */
const RAG_DISCLAIMER = `<div class="rag-disclaimer" role="note">⚠️ 本回答由 AI 基于本地面经资料生成，<b>仅供面试练习参考</b>：资料库仅 40 条演示面经，不保证内容准确、完整或时效，求职决策请以企业官方信息为准。</div>`;

async function askRag(skipLlm) {
  if (!requireLogin()) return;
  const qEl = $("rag-input");
  if (!guardField(qEl, 4, "问题")) return;
  const q = qEl.value.trim();
  const box = $("rag-result");
  // v39：检索阶段先上骨架屏（向量模型冷启动 / 大库排序都需要时间），避免「点了没反应」
  const skel = box && window.bpSkeleton
    ? window.bpSkeleton(box, { rows: 3, cols: 1, height: 14, minDwell: 240 })
    : null;
  // beta1.0：混合检索——BM25 词面召回 + 端侧向量余弦语义召回，归一后加权融合
  let ranked;
  try {
    ranked = await hybridRetrieveAsync(q, 3);
  } catch (e) {
    if (skel) skel.clear(true);
    box.innerHTML = `<div class="rag-answer weak fade-up">检索失败：${escHtml(e && e.message ? e.message : String(e))}。请稍后重试，或改用更短的关键词。</div>`;
    return;
  }
  if (skel) skel.clear(true);
  const hits = ranked.map(r => r.entry);
  if (!hits.length) {
    box.innerHTML = `<div class="rag-answer weak fade-up">知识库中暂未检索到相关资料，请更换关键词，例如「STAR 法则」「MySQL 索引」「字节 二面」。</div>`;
    return;
  }
  const citeBlock = `<div class="rag-cite"><b style="font-size:12px;color:var(--faint)">引用来源（BM25 / 余弦 / 重排 三阶段得分）</b>
      ${ranked.map((r, i) => `<p>[${i + 1}] <b style="color:var(--muted)">${r.entry.source}</b> — ${r.entry.content.slice(0, 70)}…
        <code style="color:var(--faint)">bm25 ${r.bm25} · cos ${r.cos} · 融合 ${r.score} · 重排 ${r.final}</code></p>`).join("")}
    </div>`;
  const retrieverTag = `hybrid(bm25×${VEC_CFG.wBm25}+cos×${VEC_CFG.wVec})+rerank(5特征) · vec=${vecProviderLabel()}`;

  // v22.1：后端在线同样走模型（Key 在服务端，前端零接触）
  const useLlm = (llm || fmApi.backendReady()) && !skipLlm;
  const modelLabel = fmApi.backendReady() ? `后端 ${fmApi.backendModel()}` : (llm ? llm.model : "模型");
  if (useLlm) {
    box.innerHTML = `<div class="rag-answer fade-up"><b>（真实模型 · ${modelLabel}）</b>基于以下 ${hits.length} 条检索结果生成：<div id="rag-stream"></div></div>`;
    const target = $("rag-stream");
    const ctx = hits.map((h, i) => `[${i + 1}] ${h.source}：${h.content}`).join("\n");
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 60000);
    let full = "";
    try {
      await streamChat([
        { role: "system", content: "你是面经问答助手。只能基于给定资料回答，用中文，条理清晰；引用资料时标注序号如 [1]；资料无法回答时明确说「暂无相关资料」。" },
        { role: "user", content: `问题：${q}\n\n资料：\n${ctx}` },
      ], piece => { full += piece; target.textContent = full; }, ctrl.signal);
      target.textContent = full;
      box.querySelector(".rag-answer").insertAdjacentHTML("beforeend", RAG_DISCLAIMER + citeBlock + `<div class="rag-score">retriever=${retrieverTag} · llm=${modelLabel} · hits=${hits.length}</div>`);
    } catch (e) {
      toast("真实模型调用失败，已降级为关键词检索结果");
      askRag(true);
    }
    return;
  }

  box.innerHTML = `<div class="rag-answer fade-up">
    <b>（Mock 模式）</b>混合检索命中 ${hits.length} 条相关资料，最相关的是「${hits[0].source}」；接入模型后，这里将由真实模型基于以下资料生成带引用的完整回答：
    ${RAG_DISCLAIMER}${citeBlock}
    <div class="rag-score">retriever=${retrieverTag} · tokens=${tokenize(q).length} · hits=${hits.length}</div>
  </div>`;
}

