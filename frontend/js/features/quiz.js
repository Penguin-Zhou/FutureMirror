"use strict";
/* ============================================================
 * v19 · 题库与小测模块 + VIP 会员体系
 *   ① QUIZ_CATS / QUIZ_BANK 题库数据层
 *   ② VIP 体系：isVip / syncVipUi / renderVipCard / toggleVipDemo
 *   ③ 题库页：renderQuizPage / switchQuizTab / showQuizCat / backToQuizCats
 *   ④ 小测引擎：startQuiz / 计时器 / answerQuiz / nextQuiz / finishQuiz / quitQuiz
 *   ⑤ 成绩档案：getQuizData / saveQuizRecord / renderQuizStats（fm_quiz）
 * ============================================================ */

/* ---------- ① 题库数据 ---------- */
const QUIZ_CATS = [
  { id: "sql",     icon: "🗄", name: "SQL 数据库",     desc: "连接、索引、事务与 SQL 注入——后端面试高频考点。", vip: false },
  { id: "network", icon: "🌐", name: "计算机网络",     desc: "TCP/UDP、HTTP 与 HTTPS、DNS——网络基础一网打尽。", vip: false },
  { id: "os",      icon: "💻", name: "操作系统",       desc: "进程线程、内存管理、死锁与 IO 模型。", vip: true },
  { id: "algo",    icon: "🧮", name: "算法与数据结构", desc: "复杂度分析、哈希、排序与高频算法思路。", vip: true },
  { id: "star",    icon: "⭐", name: "STAR 行为面",    desc: "行为面试经典问题与结构化表达框架。", vip: true },
];

const QUIZ_BANK = [
  /* ---- SQL 数据库（免费） ---- */
  {
    id: "sql-1", cat: "sql", level: "基础",
    q: "SQL 中 LEFT JOIN 与 INNER JOIN 的核心区别是？",
    opts: [
      "LEFT JOIN 以左表为准保留全部行，INNER JOIN 只保留两表匹配的行",
      "INNER JOIN 以左表为准保留全部行，LEFT JOIN 只保留匹配的行",
      "两者完全等价，只是写法不同",
      "LEFT JOIN 只能用于两表，INNER JOIN 可以用于多表",
    ],
    ans: 0,
    explain: "LEFT JOIN 保留左表全部记录，右表无匹配时填 NULL；INNER JOIN 只返回两表联结条件同时满足的记录，任一侧未匹配都会被丢弃。",
  },
  {
    id: "sql-2", cat: "sql", level: "基础",
    q: "关于数据库索引，下列说法正确的是？",
    opts: [
      "索引越多越好，可以显著提升所有操作性能",
      "索引通过减少扫描行数加快查询，但会带来写入与存储开销",
      "索引对 WHERE、ORDER BY、JOIN 都没有帮助",
      "建立索引后查询计划不会再变化",
    ],
    ans: 1,
    explain: "索引以 B+ 树等结构维护，查询时可将 O(n) 全表扫描降为 O(log n) 级别；但每次插入/更新/删除都要维护索引，且占用额外空间，因此不是越多越好。",
  },
  {
    id: "sql-3", cat: "sql", level: "进阶",
    q: "以下哪种情况最容易导致索引失效？",
    opts: [
      "WHERE 条件使用索引列作为等值条件",
      "在索引列上使用函数或隐式类型转换",
      "ORDER BY 使用索引列排序",
      "JOIN 条件使用已建索引的外键列",
    ],
    ans: 1,
    explain: "对索引列套函数（如 WHERE YEAR(create_time)=2024）或发生隐式类型转换（字符串列与数字比较）时，优化器无法直接使用索引，通常退化为全表扫描。",
  },
  {
    id: "sql-4", cat: "sql", level: "基础",
    q: "事务的 ACID 中，「隔离性（Isolation）」指的是？",
    opts: [
      "事务提交后数据永久保存，重启不丢失",
      "事务要么全部成功要么全部回滚",
      "并发事务之间互不干扰，彼此看不到对方未提交的中间状态",
      "数据库必须始终满足预设的业务约束",
    ],
    ans: 2,
    explain: "隔离性关注并发控制：通过锁与 MVCC 等机制，使并发执行的事务效果与串行执行等价。「永久保存」是持久性，「全部成功或回滚」是原子性，「满足约束」是一致性。",
  },
  {
    id: "sql-5", cat: "sql", level: "进阶",
    q: "什么是 SQL 注入？最有效的防御手段是？",
    opts: [
      "数据库被物理损坏；定期备份即可",
      "攻击者通过构造恶意输入改变 SQL 语义；使用参数化查询（预编译）",
      "查询速度太慢导致拒绝服务；增加缓存",
      "索引失效导致慢查询；重建索引",
    ],
    ans: 1,
    explain: "SQL 注入把用户输入拼进 SQL 语句从而改变语义（如 ' OR '1'='1）。参数化查询让数据与代码分离，输入永远作为参数值而非 SQL 片段执行，是根治手段。",
  },
  {
    id: "sql-6", cat: "sql", level: "进阶",
    q: "「不可重复读」和「幻读」的区别是？",
    opts: [
      "没有区别，只是不同教材的叫法",
      "不可重复读是同一条记录内容被修改，幻读是符合范围的记录行数发生变化",
      "幻读只发生在读已提交隔离级别，不可重复读只发生在串行化级别",
      "不可重复读是插入新记录，幻读是更新已有记录",
    ],
    ans: 1,
    explain: "同一事务内两次读取：不可重复读指同行数据内容变了（UPDATE/DELETE）；幻读指同样范围查询返回的行集合变了（INSERT 导致多出/少了几行）。",
  },

  /* ---- 计算机网络（免费） ---- */
  {
    id: "net-1", cat: "network", level: "基础",
    q: "TCP 与 UDP 的核心区别是？",
    opts: [
      "TCP 无连接、不可靠但快；UDP 面向连接、可靠但慢",
      "TCP 面向连接、可靠传输、有流量与拥塞控制；UDP 无连接、尽力交付",
      "两者都可靠，只是 TCP 传输层在 UDP 之上",
      "TCP 用于局域网，UDP 只能用于广域网",
    ],
    ans: 1,
    explain: "TCP 通过三次握手建立连接，提供序号、确认、重传、窗口与拥塞控制，保证可靠有序；UDP 无连接、无状态、头部开销小，适合实时音视频、DNS 查询等场景。",
  },
  {
    id: "net-2", cat: "network", level: "基础",
    q: "HTTPS 相比 HTTP 的安全性主要来自？",
    opts: [
      "使用了更快的传输协议",
      "在 HTTP 之下加入 TLS，提供加密、身份验证与完整性保护",
      "服务器开启了防火墙",
      "只允许 POST 请求",
    ],
    ans: 1,
    explain: "HTTPS = HTTP over TLS。TLS 通过握手协商密钥、证书验证服务器身份，之后的数据传输经过对称加密并带 MAC 校验，兼具机密性、完整性与身份认证。",
  },
  {
    id: "net-3", cat: "network", level: "进阶",
    q: "TCP 三次握手中，第二次握手的报文标志位是？",
    opts: [
      "只有 SYN",
      "SYN + ACK",
      "只有 ACK",
      "FIN + ACK",
    ],
    ans: 1,
    explain: "第一次：客户端发 SYN；第二次：服务端回应 SYN + ACK（同意建立连接并确认收到请求）；第三次：客户端发 ACK。之后进入 ESTABLISHED，开始传输数据。",
  },
  {
    id: "net-4", cat: "network", level: "进阶",
    q: "浏览器输入 URL 到看到页面，第一个发生的网络动作通常是？",
    opts: [
      "直接向目标服务器发送 HTTP 请求",
      "DNS 解析，把域名转换为 IP 地址",
      "与服务器进行 TCP 三次握手",
      "渲染进程解析 HTML",
    ],
    ans: 1,
    explain: "顺序大致是：DNS 解析（含浏览器/系统/运营商多级缓存）→ TCP 三次握手（TLS 握手若为 HTTPS）→ 发送 HTTP 请求 → 接收响应并解析渲染。",
  },
  {
    id: "net-5", cat: "network", level: "基础",
    q: "HTTP 常见的状态码 404 与 502 分别表示？",
    opts: [
      "404 服务器内部错误；502 资源不存在",
      "404 请求的资源不存在；502 网关/代理从上游收到无效响应",
      "两者都表示请求成功",
      "404 未授权；502 请求超时",
    ],
    ans: 1,
    explain: "404 属于 4xx 客户端错误，表示路径没有对应资源；502 Bad Gateway 属于 5xx 服务端错误，表示反向代理/网关与上游服务器通信时收到无效响应。",
  },
  {
    id: "net-6", cat: "network", level: "进阶",
    q: "DNS 污染 / 缓存投毒攻击主要利用了什么？",
    opts: [
      "DNS 查询与响应的明文传输及缺少来源校验",
      "TCP 序列号可预测",
      "HTTP 无状态特性",
      "CDN 节点过少",
    ],
    ans: 0,
    explain: "传统 DNS 查询使用 UDP 明文，攻击者在响应中抢先注入伪造答案即可让域名指向恶意 IP。防御手段包括 DNSSEC 签名校验、DoH/DoT 加密传输等。",
  },

  /* ---- 操作系统（VIP） ---- */
  {
    id: "os-1", cat: "os", level: "基础",
    q: "进程（Process）与线程（Thread）的关系，下列说法正确的是？",
    opts: [
      "一个进程只能有一个线程",
      "线程是 CPU 调度的基本单位，同一进程内的线程共享进程地址空间",
      "线程拥有独立地址空间，进程之间共享地址空间",
      "线程切换开销比进程切换更大",
    ],
    ans: 1,
    explain: "进程是资源分配的基本单位，拥有独立地址空间；线程是调度执行的基本单位，同一进程的线程共享代码段、堆与全局数据，但各有栈与寄存器。线程切换更轻量。",
  },
  {
    id: "os-2", cat: "os", level: "进阶",
    q: "死锁产生的四个必要条件不包括以下哪项？",
    opts: [
      "互斥条件",
      "请求与保持条件",
      "优先级抢占条件",
      "循环等待条件",
    ],
    ans: 2,
    explain: "四个必要条件是：互斥、请求与保持（占有部分资源再请求新资源）、不可剥夺、循环等待。「优先级抢占」不是死锁必要条件——死锁关注资源僵持，而非调度优先级。",
  },
  {
    id: "os-3", cat: "os", level: "进阶",
    q: "用户态与内核态的区别，描述正确的是？",
    opts: [
      "用户态代码可以直接操作硬件",
      "内核态拥有最高权限，可执行特权指令；用户态通过系统调用陷入内核",
      "两者只是命名不同，权限完全一样",
      "只有磁盘读写需要进入内核态",
    ],
    ans: 1,
    explain: "CPU 分用户态与内核态（特权级别）。普通应用运行在用户态，访问硬件、修改页表等必须通过系统调用/中断陷入内核态执行，形成安全边界。",
  },
  {
    id: "os-4", cat: "os", level: "进阶",
    q: "关于虚拟内存与页面置换，下列说法正确的是？",
    opts: [
      "虚拟内存让程序可以使用比物理内存更大的地址空间",
      "页面置换算法只工作在编译期",
      "缺页中断意味着程序一定出现了 bug",
      "交换分区（swap）比内存条更快",
    ],
    ans: 0,
    explain: "虚拟内存通过分页把磁盘作为内存的扩展，程序看到的是连续的虚拟地址空间；缺页时触发缺页中断，由操作系统按置换算法（如 LRU）把所需页调入物理内存。",
  },

  /* ---- 算法与数据结构（VIP） ---- */
  {
    id: "algo-1", cat: "algo", level: "基础",
    q: "二分查找的时间复杂度是？",
    opts: ["O(n)", "O(log n)", "O(n log n)", "O(1)"],
    ans: 1,
    explain: "每轮比较把候选区间减半，n 个元素最多需要 log₂n 轮，故为 O(log n)。前提是数据有序且支持随机访问。",
  },
  {
    id: "algo-2", cat: "algo", level: "进阶",
    q: "哈希表平均查找 O(1)，最坏情况下可能退化到什么程度？",
    opts: ["O(log n)", "O(n)", "O(n log n)", "仍然保持 O(1)"],
    ans: 1,
    explain: "大量 key 冲突到同一桶（或恶意构造碰撞）时，桶内退化成链表/长串扫描，查找变为 O(n)。工业级实现用链地址法 + 扩容/树化来控制退化。",
  },
  {
    id: "algo-3", cat: "algo", level: "进阶",
    q: "快速排序的最坏时间复杂度与触发场景是？",
    opts: [
      "O(n log n)，任何输入都一样",
      "O(n²)，每次分区都极度不均（如已排序数组且总取端点为主元）",
      "O(n²)，输入完全随机时",
      "O(n)，数组已经有序时",
    ],
    ans: 1,
    explain: "快排最坏情况是每次分区一边为空：序列基本有序又总取首/尾元素做主元时，递归深度退化为 n，复杂度 O(n²)。随机主元或三数取中可显著降低概率。",
  },
  {
    id: "algo-4", cat: "algo", level: "基础",
    q: "以下排序算法中，属于稳定排序的是？",
    opts: ["快速排序", "堆排序", "归并排序", "简单选择排序"],
    ans: 2,
    explain: "稳定排序保证相等元素的相对顺序不变。归并排序在合并时按「左优先」策略取元素，因此稳定；快排的分区交换、堆排序的跳跃交换、选择排序的远距离交换都可能改变相等元素的相对次序。",
  },

  /* ---- STAR 行为面（VIP） ---- */
  {
    id: "star-1", cat: "star", level: "基础",
    q: "STAR 法则的四个字母分别代表？",
    opts: [
      "Situation 情境、Task 任务、Action 行动、Result 结果",
      "Skill 技能、Time 时间、Attitude 态度、Result 结果",
      "Story 故事、Target 目标、Analysis 分析、Review 复盘",
      "Strategy 策略、Tactic 战术、Action 行动、Reward 回报",
    ],
    ans: 0,
    explain: "STAR 是行为面试的结构化表达框架：先交代背景情境（S），明确目标任务（T），重点讲你做了什么（A，突出个人贡献而非团队泛泛而谈），最后用可量化结果收尾（R）。",
  },
  {
    id: "star-2", cat: "star", level: "进阶",
    q: "回答「你遇到过最大的挑战是什么？」时，最加分的讲法是？",
    opts: [
      "强调挑战来自他人不配合，突出自己的无奈",
      "把 80% 篇幅放在渲染困难多严重",
      "选一个与目标岗位能力相关的真实挑战，用 STAR 讲清决策与行动，并量化结果",
      "直接回答没有遇到过挑战",
    ],
    ans: 2,
    explain: "面试官通过这道题考察问题解决与抗压。选与岗位核心能力匹配的真实案例，用 STAR 结构化呈现，把重点放在你的分析、决策与行动上，并用数据（转化率、耗时、稳定性）量化结果。",
  },
  {
    id: "star-3", cat: "star", level: "进阶",
    q: "行为面中「量化成果」最恰当的做法是？",
    opts: [
      "尽可能把数字往大里说，突出影响力",
      "给出与业务直接相关的基线 → 行动 → 对比，数字可被追问细节",
      "避免用数字，只说「效果很好」",
      "只引用团队总数据，不区分个人贡献",
    ],
    ans: 1,
    explain: "可信的量化 = 清晰基线 + 你的行动带来的前后对比，且经得起追问（口径、周期、样本）。编造或夸大的数字一旦被细节问倒，可信度会崩塌。",
  },
  {
    id: "star-4", cat: "star", level: "基础",
    q: "被问「你的缺点是什么」时，较好的策略是？",
    opts: [
      "说一个真实存在、已在改进的短板，并给出改进动作与阶段进展",
      "把优点包装成缺点（「我太追求完美」）",
      "回答「我没有缺点」",
      "说一个与岗位核心能力冲突严重的致命短板",
    ],
    ans: 0,
    explain: "面试官考察自我认知与成长性。安全的答法：选非核心岗位能力的真实短板 + 具体改进措施（课程/工具/复盘机制）+ 已看到的进展。避重就轻的「伪缺点」会减分。",
  },

  /* ---- v88 扩充：SQL 数据库 ---- */
  {
    id: "sql-7", cat: "sql", level: "进阶",
    q: "InnoDB 可重复读级别下，防止幻读主要依靠什么机制？",
    opts: [
      "MVCC 快照读 + 间隙锁（Next-Key Lock）锁定当前读的范围",
      "只靠行锁锁住已存在的记录就足够",
      "把隔离级别自动提升为串行化",
      "依靠表级锁锁住整张表",
    ],
    ans: 0,
    explain: "快照读（普通 SELECT）靠 MVCC 读历史版本避免看到新插入行；当前读（SELECT ... FOR UPDATE / UPDATE）靠间隙锁锁住索引区间阻止范围内插入，两者合称 Next-Key Lock。",
  },
  {
    id: "sql-8", cat: "sql", level: "基础",
    q: "关于 WHERE 与 HAVING 的区别，正确的是？",
    opts: [
      "WHERE 在分组前过滤行，HAVING 在分组后过滤聚合结果",
      "两者可以完全互换使用",
      "HAVING 只能过滤字符串列",
      "WHERE 中可以使用聚合函数",
    ],
    ans: 0,
    explain: "WHERE 作用于原始行，聚合函数不可用；HAVING 作用于 GROUP BY 之后的分组结果，可以引用 COUNT/SUM 等聚合值。执行顺序：FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY。",
  },
  {
    id: "sql-9", cat: "sql", level: "进阶",
    q: "以下哪种写法会导致索引失效（无法走索引扫描）？",
    opts: [
      "WHERE DATE(create_time) = '2026-01-01'",
      "WHERE create_time >= '2026-01-01' AND create_time < '2026-01-02'",
      "WHERE id = 12345",
      "WHERE name LIKE 'abc%'（name 有索引）",
    ],
    ans: 0,
    explain: "对索引列套函数（DATE()、UPPER 等）会破坏索引列与查询值的对应关系，优化器只能全表扫描。等价改法是范围条件写法（选项 B）；LIKE 前缀匹配（'abc%'）可以走索引，'%abc' 则不能。",
  },
  {
    id: "sql-10", cat: "sql", level: "基础",
    q: "数据库连接池存在的核心意义是？",
    opts: [
      "复用已建立的连接，避免每次请求都经历 TCP 握手与认证的高开销",
      "加密客户端与数据库之间的通信",
      "自动备份慢查询日志",
      "把 SQL 语句翻译成执行计划",
    ],
    ans: 0,
    explain: "建立连接涉及 TCP 三次握手、TLS 协商与鉴权，通常毫秒级且消耗服务端资源。连接池维持一批长连接并复用分发，同时限制并发连接数，保护数据库不被突发流量打垮。",
  },
  {
    id: "sql-11", cat: "sql", level: "进阶",
    q: "深分页 LIMIT 1000000, 10 很慢，最有效的通用优化是？",
    opts: [
      "改成游标式分页：WHERE id > 上次最大id LIMIT 10，配合有序索引",
      "给 OFFSET 加大索引",
      "把 LIMIT 改成 TOP 关键字",
      "去掉 ORDER BY 减少排序开销",
    ],
    ans: 0,
    explain: "LIMIT n, m 需要扫描并丢弃前 n 行，越翻越慢。游标（keyset）分页用索引直接定位起点，每页代价恒定；其代价是只能顺序翻页不能跳页——产品上通常可接受。",
  },
  {
    id: "sql-12", cat: "sql", level: "基础",
    q: "联合索引 (a, b, c)，下列哪个条件组合能完整用到该索引？",
    opts: [
      "a = 1 AND b = 2 AND c = 3",
      "b = 2 AND c = 3",
      "a = 1 AND c = 3",
      "c = 3",
    ],
    ans: 0,
    explain: "联合索引按 a→b→c 排序，必须从最左列开始连续命中才能利用后续列（最左前缀原则）。选项 C 命中 a 后跳过 b，c 只能部分使用或回表过滤；B、D 完全不命中。",
  },
  {
    id: "sql-13", cat: "sql", level: "进阶",
    q: "redo log 与 binlog 的关系，说法正确的是？",
    opts: [
      "redo log 是 InnoDB 的物理崩溃恢复日志，binlog 是服务层的逻辑日志用于复制与归档",
      "两者是同一份数据的两个名字",
      "binlog 用于崩溃恢复，redo log 用于主从复制",
      "redo log 记录 SELECT 语句",
    ],
    ans: 0,
    explain: "redo log 保证崩溃时已提交事务不丢（WAL：先写日志再刷数据页）；binlog 记录逻辑变更用于主从复制与数据恢复。两阶段提交保证两者一致：redo prepare → 写 binlog → redo commit。",
  },
  {
    id: "sql-14", cat: "sql", level: "基础",
    q: "COUNT(*)、COUNT(1)、COUNT(列名) 的关系，正确的是？",
    opts: [
      "COUNT(*) 与 COUNT(1) 等价；COUNT(列名) 需排除该列为 NULL 的行，语义与代价都不同",
      "COUNT(1) 永远最快，官方推荐",
      "COUNT(*) 是最慢的，要避免使用",
      "三者语义完全相同，没有任何区别",
    ],
    ans: 0,
    explain: "InnoDB 对 COUNT(*) / COUNT(1) 有专门优化（选最小的可用索引扫描），两者等价。COUNT(列) 语义不同——不计 NULL——如果列允许 NULL，需要逐行判断，不能享受主键计数的捷径。",
  },

  /* ---- v88 扩充：计算机网络 ---- */
  {
    id: "net-7", cat: "network", level: "进阶",
    q: "TCP 拥塞控制的阶段描述，正确的是？",
    opts: [
      "慢启动指数增长 → 到阈值后拥塞避免线性增长 → 丢包后快重传/快恢复",
      "拥塞避免 → 慢启动 → 快恢复 → 快重传",
      "慢启动 → 立即进入快恢复 → 拥塞避免",
      "TCP 没有拥塞控制，只有流量控制",
    ],
    ans: 0,
    explain: "慢启动 cwnd 每轮翻倍（指数），达到 ssthresh 转拥塞避免每轮 +1（线性）；超时丢包回退慢启动，收到 3 个重复 ACK 触发快重传并进入快恢复（减半而非重置）。流量控制（滑动窗口）防接收方过载，与拥塞控制互补。",
  },
  {
    id: "net-8", cat: "network", level: "基础",
    q: "HTTP 状态码 301、302、304 的含义分别是？",
    opts: [
      "301 永久重定向 / 302 临时重定向 / 304 协商缓存命中",
      "301 临时重定向 / 302 永久重定向 / 304 找不到资源",
      "301 服务器错误 / 302 网关超时 / 304 永久重定向",
      "301 永久重定向 / 302 临时重定向 / 304 未授权",
    ],
    ans: 0,
    explain: "301 告知资源永久迁移（浏览器缓存新地址，SEO 权重转移）；302 只是临时跳转；304 配合 If-None-Match / If-Modified-Since 表示资源未变，客户端直接用本地缓存。未授权是 401，服务器错误是 5xx。",
  },
  {
    id: "net-9", cat: "network", level: "基础",
    q: "DNS 标准查询主要使用哪个传输协议？为什么？",
    opts: [
      "UDP 53 端口——查询短小、一次往返即可，无需建连开销",
      "TCP 53 端口——需要可靠传输",
      "HTTP 80 端口",
      "UDP 80 端口",
    ],
    ans: 0,
    explain: "标准 DNS 查询用 UDP:53，报文小、一问一答，省去握手成本；响应超 512 字节或区域传送（zone transfer）时才用 TCP。现代扩展（DNS over TLS/HTTPS）则运行在 TCP/HTTPS 之上。",
  },
  {
    id: "net-10", cat: "network", level: "进阶",
    q: "HTTP/2 相比 HTTP/1.1 的核心改进是？",
    opts: [
      "二进制分帧 + 多路复用：一个 TCP 连接并行传输多个流，消除 HTTP 层队头阻塞",
      "把传输层从 TCP 换成了 UDP",
      "取消了请求头，全部用 URL 传参",
      "禁止明文部署，只支持加密",
    ],
    ans: 0,
    explain: "HTTP/2 把报文拆成二进制帧，多个流在同一连接上交织传输，响应不再互相阻塞（TCP 层的队头阻塞仍在，这是 HTTP/3 改用 QUIC/UDP 的动机）。HTTP/2 实际部署普遍走 TLS。",
  },
  {
    id: "net-11", cat: "network", level: "基础",
    q: "浏览器同源策略下，下列哪种行为会被跨域限制？",
    opts: [
      "用 fetch 读取另一个域名接口的响应内容",
      "通过 <script src> 加载 CDN 上的 JS 文件",
      "通过 <img src> 显示另一个域名的图片",
      "页面跳转到另一个域名",
    ],
    ans: 0,
    explain: "同源策略限制的是「读取」跨域响应：fetch/XHR 的响应体默认不可读。<script>/<img>/<link> 等资源加载不受此限（所以能用 CDN 与 JSONP），页面导航也不受限。跨域读取需要 CORS 响应头或代理。",
  },
  {
    id: "net-12", cat: "network", level: "进阶",
    q: "关于 HTTPS 握手中证书的作用，正确的是？",
    opts: [
      "证书由 CA 签发，把服务器公钥与域名绑定，客户端用内置的 CA 根证书验证信任链",
      "证书用于加密后续所有通信数据本身",
      "证书是服务器生成的自签名文件，无需第三方",
      "证书只在浏览器和网站之间传递登录密码",
    ],
    ans: 0,
    explain: "TLS 握手时服务器出示证书（公钥 + 域名 + CA 签名），客户端沿信任链逐级验证到内置根证书，防中间人伪造。通信数据用握手协商出的对称密钥加密，证书本身只负责身份认证与密钥交换。",
  },
  {
    id: "net-13", cat: "network", level: "基础",
    q: "ARP 协议的作用是？",
    opts: [
      "把同一局域网内的 IP 地址解析为 MAC 地址",
      "把域名解析为 IP 地址",
      "为主机分配 IP 地址",
      "在路由器之间交换路由信息",
    ],
    ans: 0,
    explain: "以太网帧靠 MAC 寻址，ARP 通过广播「谁持有这个 IP」获取对应 MAC 并缓存。域名解析是 DNS，地址分配是 DHCP，路由交换是 OSPF/BGP——四个协议别混淆。",
  },
  {
    id: "net-14", cat: "network", level: "进阶",
    q: "WebSocket 与 HTTP 轮询相比的核心优势是？",
    opts: [
      "一次握手后保持全双工长连接，服务端可主动推送，省去反复建连与冗余头开销",
      "使用 UDP 传输所以更快",
      "完全不受代理与防火墙影响",
      "不需要浏览器支持，任何环境可用",
    ],
    ans: 0,
    explain: "轮询每次都是完整 HTTP 请求（握手 + 头部开销），且有轮询间隔的实时性损失；WebSocket 经一次 HTTP 升级握手后转入帧协议，双向低延迟。注意它仍基于 TCP，部分代理环境需要额外配置。",
  },

  /* ---- v88 扩充：操作系统 ---- */
  {
    id: "os-5", cat: "os", level: "进阶",
    q: "用户态线程切换与内核态进程切换，开销差异的根本原因是？",
    opts: [
      "用户态切换只保存寄存器上下文，进程切换要陷入内核并更换页表与缓存",
      "用户态切换不需要保存任何状态",
      "进程切换时内存数据会被清零重新加载",
      "两者开销完全相同",
    ],
    ans: 0,
    explain: "进程切换要陷入内核态、保存恢复完整上下文、切换页表导致 TLB 与 CPU 缓存大量失效，内存访问局部性都要重建；线程切换共享地址空间代价小得多；用户态协程更进一步，不陷入内核。",
  },
  {
    id: "os-6", cat: "os", level: "基础",
    q: "下列哪一项不是操作系统的基本职能？",
    opts: [
      "把高级语言源码编译成机器码",
      "进程管理与调度",
      "内存管理与地址转换",
      "文件系统与设备管理",
    ],
    ans: 0,
    explain: "编译由编译器（gcc/javac 等）完成，属于系统软件但不是 OS 的职责。OS 四大职能：处理机管理、存储管理、设备管理、文件管理，外加用户接口。",
  },
  {
    id: "os-7", cat: "os", level: "进阶",
    q: "关于零拷贝（zero-copy）技术，正确的是？",
    opts: [
      "sendfile/mmap 让数据不经过用户态缓冲区来回拷贝，减少 CPU 拷贝与上下文切换",
      "零拷贝表示磁盘不参与数据读取",
      "零拷贝指网络传输没有丢包",
      "零拷贝必须放弃 DMA 传输",
    ],
    ans: 0,
    explain: "传统读-写路径数据要「磁盘→页缓存→用户缓冲区→Socket 缓冲区→网卡」拷贝多次。sendfile 去掉中间的用户态拷贝（配合 DMA gather 可降到 2 次拷贝），Kafka、Nginx 的高吞吐都依赖它。",
  },
  {
    id: "os-8", cat: "os", level: "基础",
    q: "进程间通信（IPC）方式中，速度最快、适合大数据量共享的是？",
    opts: [
      "共享内存（配合信号量同步）",
      "匿名管道",
      "消息队列",
      "Socket",
    ],
    ans: 0,
    explain: "共享内存映射同一块物理内存，读写无需内核中转拷贝，是 IPC 中最快的方式；代价是要自己处理同步互斥（信号量/互斥锁）。管道与消息队列都要经过内核两次拷贝。",
  },
  {
    id: "os-9", cat: "os", level: "进阶",
    q: "页面置换算法 LRU 的含义与常用实现是？",
    opts: [
      "淘汰最久未使用的页；用哈希表 + 双向链表实现 O(1) 访问与淘汰",
      "淘汰随机页；用数组实现",
      "淘汰最先进入的页（那是 FIFO）",
      "淘汰使用次数最少的页（那是 LFU）",
    ],
    ans: 0,
    explain: "LRU（Least Recently Used）依据时间局部性：最近用过的页大概率还会用。哈希表定位节点、双向链表维护访问顺序，两者配合 O(1)——这也是手写 LRU 缓存的经典面试题。FIFO 淘汰最早进入者，LFU 淘汰频次最低者。",
  },
  {
    id: "os-10", cat: "os", level: "基础",
    q: "僵尸进程是如何产生的？如何清除？",
    opts: [
      "子进程已退出但父进程未调用 wait 回收退出状态；需让父进程 wait 或杀死父进程",
      "子进程死循环导致；kill -9 即可清除",
      "父进程退出后子进程残留；由 init 自动清理，无需干预",
      "是磁盘缓存未释放导致，重启解决",
    ],
    ans: 0,
    explain: "子进程退出后内核保留其退出信息等父进程读取（wait/waitpid）；父进程一直不读，子进程就变成僵尸（Z 状态），占用进程表项。kill 对僵尸无效——杀掉父进程后僵尸被 init 收养并回收。",
  },
  {
    id: "os-11", cat: "os", level: "进阶",
    q: "select、poll、epoll 三者的关系，正确的是？",
    opts: [
      "select/poll 每次传入全部 fd 并由内核线性扫描，epoll 注册后由就绪事件回调，活跃连接少时效率高",
      "三者复杂度相同，只是接口不同",
      "epoll 支持的 fd 数量比 select 更少",
      "poll 只能用于网络 socket",
    ],
    ans: 0,
    explain: "select 有 1024 fd 上限且每次全量拷贝 + O(n) 扫描；poll 去掉数量上限但仍线性扫描；epoll 把「注册」与「等待」分离，内核维护就绪链表，只返回活跃连接。海量连接但活跃率低的场景（长连接网关）epoll 优势最大。",
  },

  /* ---- v88 扩充：算法与数据结构 ---- */
  {
    id: "algo-5", cat: "algo", level: "基础",
    q: "快速排序的平均时间复杂度与最坏时间复杂度分别是？",
    opts: [
      "平均 O(n log n)，最坏 O(n²)（如已有序且固定选首元素为基准）",
      "平均 O(n²)，最坏 O(n log n)",
      "平均 O(n log n)，最坏也是 O(n log n)——它是最稳定的",
      "平均 O(n)，最坏 O(n log n)",
    ],
    ans: 0,
    explain: "快排平均 O(n log n)、常数小、原地排序；当基准划分极度不平衡（正序/逆序 + 固定基准）退化 O(n²)。随机化基准或三数取中可避免；堆排序/归并提供 O(n log n) 最坏保证。",
  },
  {
    id: "algo-6", cat: "algo", level: "进阶",
    q: "判断链表是否有环，最优解法及其复杂度是？",
    opts: [
      "快慢指针（Floyd 判圈）：快者每次走 2 步，相遇即有环，O(n) 时间 O(1) 空间",
      "哈希表记录访问过的节点，O(n) 时间 O(n) 空间",
      "排序后比较相邻节点，O(n log n)",
      "链表无法判断是否有环",
    ],
    ans: 0,
    explain: "哈希法正确但费 O(n) 空间；快慢指针不需要额外空间——若有环快指针必在圈内「追上」慢指针。找到相遇点后，一指针回到头、两者同速前进，再相遇处即入环口。哈希法思路简单也要会说，快慢指针是加分项。",
  },
  {
    id: "algo-7", cat: "algo", level: "基础",
    q: "哈希表、平衡二叉搜索树、跳表按「有序遍历与范围查询支持」比较，正确的是？",
    opts: [
      "平衡树与跳表天然有序且支持范围查询，哈希表无序不支持",
      "哈希表有序，平衡树无序",
      "三者都支持有序遍历",
      "跳表不支持范围查询",
    ],
    ans: 0,
    explain: "哈希表按键散列，遍历顺序无意义且不支持范围查询；平衡树（红黑树/AVL）中序遍历即有序；跳表底层是有序链表 + 多级索引，同样支持有序与范围。Redis 的 ZSet 用跳表正是因为要按分数排序与范围取值。",
  },
  {
    id: "algo-8", cat: "algo", level: "进阶",
    q: "「无重复字符的最长子串」的标准解法是？",
    opts: [
      "滑动窗口：右指针扩张，遇到重复字符时左指针跳到上次出现位置之后，整体 O(n)",
      "枚举所有子串逐一检查，O(n³)",
      "先对字符串排序再去重计数",
      "动态规划必须用二维数组 O(n²) 空间",
    ],
    ans: 0,
    explain: "窗口 [l, r] 内无重复，用哈希表记每个字符最近下标；r 前进遇到窗口内已有字符时 l 直接跳到该字符上次出现位置 + 1，每步 O(1)，总 O(n)。这是滑动窗口套路的代表题。",
  },
  {
    id: "algo-9", cat: "algo", level: "基础",
    q: "堆排序建初始堆的时间复杂度是？",
    opts: [
      "O(n)——自底向上下沉，大部分节点下沉深度小",
      "O(n log n)——每个节点都要下沉到底",
      "O(n²)",
      "O(log n)",
    ],
    ans: 0,
    explain: "自底向上对每个非叶节点执行下沉，第 k 层节点下沉最多 h-k 层，求和收敛于 O(n)。之后每次取堆顶再调整是 O(log n)，整体排序 O(n log n)。",
  },
  {
    id: "algo-10", cat: "algo", level: "进阶",
    q: "贪心算法能得到全局最优的前提是？",
    opts: [
      "问题具有贪心选择性质与最优子结构，局部最优选择不会破坏后续最优解",
      "任何问题只要先排序就能贪心",
      "贪心总是等价于动态规划，取其一即可",
      "贪心适用于所有最优化问题",
    ],
    ans: 0,
    explain: "贪心每步取局部最优且不回退，正确性依赖可证明的结构性质（区间调度按右端点排序是经典可证案例）。DP 保留所有子问题答案，适用面更广但代价更高；DP 可解的贪心不一定可解，面试时要能举反例（如 0-1 背包）。",
  },
  {
    id: "algo-11", cat: "algo", level: "基础",
    q: "下列哪种排序是稳定的？",
    opts: [
      "归并排序",
      "快速排序",
      "堆排序",
      "选择排序",
    ],
    ans: 0,
    explain: "稳定指相等元素相对次序不变。归并合并时优先取左侧所以稳定；快排的交换会打乱相等元素、堆的调整跨距离交换、选择排序远距离交换，三者都不稳定。稳定性的实际意义：多关键字排序可以先按次关键字排再按主关键字稳定排。",
  },

  /* ---- v88 扩充：STAR 行为面 ---- */
  {
    id: "star-5", cat: "star", level: "基础",
    q: "被问到「和同事发生分歧怎么办」，最合适的回答框架是？",
    opts: [
      "用具体案例讲：分歧事实 → 交换各自依据 → 以数据/用户价值为共同标准 → 结果与反思",
      "强调自己从不与人分歧，团队一直很和谐",
      "讲述对方如何被你说服的细节",
      "回避问题，说这属于领导决策范畴",
    ],
    ans: 0,
    explain: "考察协作与冲突处理能力。要点：对事不对人、展示倾听与依据交换、有客观决策标准（数据/目标）、结果导向并复盘。完美无分歧是回避，单方面压制他人暴露协作短板。",
  },
  {
    id: "star-6", cat: "star", level: "进阶",
    q: "面试官问「这个项目如果重做一次你会怎么改进」，考察的是？",
    opts: [
      "复盘能力与技术视野：能否诚实指出不足并给出有依据的改进方案",
      "对新框架的熟悉程度",
      "项目负责人的管理能力",
      "对旧团队决策的批评意愿",
    ],
    ans: 0,
    explain: "高分的回答结构：先认可当时的约束与选择合理性（不装完美），再指出 1-2 个具体改进点（技术债、架构、验证方式），说明预期收益与验证手段。诚实 + 有方案比全盘否定更体现工程成熟度。",
  },
  {
    id: "star-7", cat: "star", level: "基础",
    q: "自我介绍的最佳时长与结构通常是？",
    opts: [
      "1-2 分钟，按「我是谁 → 技术栈与核心项目 → 与岗位的匹配点」三段走",
      "5 分钟以上，逐条念简历",
      "30 秒以内只说姓名与学校",
      "从大学第一门课讲起按时间顺序",
    ],
    ans: 0,
    explain: "自我介绍的作用是给面试官一张「提问地图」：把最想被深挖的 1-2 个项目亮点放进结构里引导追问。超过 3 分钟容易变成念简历，低于 1 分钟浪费展示窗口。",
  },
  {
    id: "star-8", cat: "star", level: "进阶",
    q: "回答「为什么选择我们公司」时，最有说服力的做法是？",
    opts: [
      "结合公司业务/技术栈的具体事实，与自己想做的东西建立交集，双向论证",
      "夸公司规模大、待遇好",
      "说是海投策略，随便投的",
      "复述公司官网首页的口号",
    ],
    ans: 0,
    explain: "考察求职诚意与信息搜集能力。给出具体证据（产品、技术博客、开源项目）+ 自己的能力与兴趣如何互补，说明「你选它」也「它选你值得」。空泛的夸奖与敷衍同样减分。",
  },
  {
    id: "star-9", cat: "star", level: "基础",
    q: "被问到不会的技术问题时，最好的应对是？",
    opts: [
      "坦承不会，然后基于已有知识推导最可能的答案并明确标注这是推测",
      "硬编一个听起来专业的答案",
      "直接沉默等待下一个问题",
      "反问面试官答案然后复述一遍",
    ],
    ans: 0,
    explain: "面试也在测诚实度与思维方式：直接承认知识边界 + 展示推理过程（从已知原理外推）通常比碰运气答对更受认可。编造答案一旦被追问就崩塌，且损害整体可信度。",
  },
  {
    id: "star-10", cat: "star", level: "进阶",
    q: "谈期望薪资时，相对稳妥的策略是？",
    opts: [
      "先了解市场区间，给出与自身定价一致的范围并说明依据，保持可谈空间",
      "报一个远超市场的数字试探底线",
      "完全说「无所谓，给多少拿多少」",
      "当面承诺愿意接受任何降价",
    ],
    ans: 0,
    explain: "「无所谓」等于放弃议价权也不显诚意；离谱高价显得不了解自己。合理做法：调研同岗位区间 → 结合自身能力定位 → 给区间而非死数 → 强调价值创造而非价格底线。",
  },];

const QUIZ_LEN = 5;          /* 每轮题数 */
const QUIZ_PER_Q = 60;       /* 每题秒数 */
const QUIZ_DAILY_FREE = 1;   /* 非 VIP 每日免费小测次数 */

let quizTab = "learn";                 /* learn / exam / stats */
let quizLearnCat = null;               /* 学习模式下正在查看的分类 */
let quizState = {
  running: false, list: [], idx: 0, answered: false,
  correct: 0, cat: "mix", left: QUIZ_PER_Q,
  timer: null, wrongList: [], result: null,
  mode: "exam",
};

function quizCatName(id) {
  const c = QUIZ_CATS.find(x => x.id === id);
  return c ? c.name : id;
}
function quizAllowed(q) {
  const c = QUIZ_CATS.find(x => x.id === q.cat);
  return !c || !c.vip || isVip();
}

/* ---------- ② VIP 会员体系 ---------- */
function isVip() {
  try { return getProfile().vip === true; } catch (e) { return false; }
}
function setVip(on) {
  const next = !!on;
  saveProfile({ vip: next });
  syncVipUi();
  return next;
}
/* 演示用权益开关：真实产品中此处应为支付 / 兑换流程 */
function toggleVipDemo() {
  const next = setVip(!isVip());
  toast(next ? "👑 VIP 权益已开通（演示）" : "VIP 权益已关闭（演示）");
}
/* VIP 相关 UI 同步：顶栏徽章 / 个人中心卡片 / 题库页锁态 */
function syncVipUi() {
  const pill = $("vip-pill");
  if (pill) pill.hidden = !(currentUser && isVip());
  const card = $("vip-card");
  if (card) card.outerHTML = renderVipCard();
  if (typeof currentPage === "function" && currentPage() === "quiz") renderQuizPage();
}
function renderVipCard() {
  const vip = isVip();
  const perks = [
    { ico: "📚", t: "解锁全部题库分类：操作系统 / 算法 / STAR 行为面" },
    { ico: "⏱", t: "不限次数限时小测（免费版每日 1 次）" },
    { ico: "📈", t: "小测成绩档案与进步曲线追踪" },
    { ico: "👑", t: "专属 VIP 标识与评估报告封面徽章" },
  ];
  return `
    <div class="vip-card${vip ? "" : " vip-off"}" id="vip-card">
      <div class="vip-card-top">
        <span class="vip-card-badge">${vip ? "VIP 会员" : "未开通"}</span>
        <span class="vip-card-title">${vip ? "VIP 权益已生效" : "开通 VIP，解锁全部题库"}</span>
      </div>
      <div class="vip-card-perks">
        ${perks.map(p => `<div class="vip-perk${vip ? " on" : ""}"><span class="pk-ico">${p.ico}</span><span>${p.t}</span></div>`).join("")}
      </div>
      <div class="vip-card-row">
        ${vip
          ? `<button class="vip-btn ghost" onclick="toggleVipDemo()">演示：关闭 VIP</button>`
          : `<button class="vip-btn" onclick="toggleVipDemo()">👑 立即开通（演示）</button>`}
        <span class="vip-card-note">演示版权益开关。测试账号 demo@futuremirror.app 登录后自动获得 VIP。</span>
      </div>
    </div>`;
}

/* ---------- ③ 题库页 ---------- */
function renderQuizPage() {
  const learn = $("quiz-pane-learn"), exam = $("quiz-pane-exam"), stats = $("quiz-pane-stats"),
        wrong = $("quiz-pane-wrong"), fav = $("quiz-pane-fav");
  if (!learn || !exam || !stats) return;
  learn.innerHTML = renderQuizLearnPane();
  exam.innerHTML = quizState.running ? renderQuizRunner()
    : quizState.result ? renderQuizResult()
    : renderQuizIntro();
  stats.innerHTML = renderQuizStats();
  if (wrong) wrong.innerHTML = renderQuizWrongPane();
  if (fav) fav.innerHTML = renderQuizFavPane();
  /* v88：知识手册每次重建（内容廉价）；编程实练走 ensureLabPane——
   * 编辑器里有用户正在写的代码，绝不能随页签切换被覆盖 */
  const manual = $("quiz-pane-manual"), lab = $("quiz-pane-lab");
  if (manual) manual.innerHTML = renderManualPane();
  if (lab) ensureLabPane(lab);
  /* v20：搜索状态在重渲染后恢复（输入框 value 已随 HTML 重建） */
  if (quizSearchKw) { try { runQuizSearch(); } catch (e) {} }
  // v27：全站交互层——小测得分数字滚动（reduced-motion 下静态落位）
  try { if (window.__bpApp && window.__bpApp.countUpScan) window.__bpApp.countUpScan(exam); } catch (e) {}
}
function switchQuizTab(tab) {
  quizTab = tab;
  ["manual", "lab", "learn", "exam", "stats", "wrong", "fav"].forEach(t => {
    const pane = $("quiz-pane-" + t);
    if (pane) pane.hidden = t !== tab;
    const btn = document.querySelector('.quiz-tab[data-quiz="' + t + '"]');
    if (btn) {
      btn.classList.toggle("active", t === tab);
      btn.setAttribute("aria-selected", t === tab ? "true" : "false");
    }
  });
  /* v20：收藏夹 / 错题本内容可被其他页签的操作改变，切换到时刷新，避免展示陈旧数据 */
  if (tab === "fav" || tab === "wrong") renderQuizPage();
  /* v31：子页签切换回顶——停留在上一页签的滚动位置会让新页签「滑不动」（已反馈） */
  try {
    const page = document.querySelector(".app-page.active");
    const top = page ? page.getBoundingClientRect().top + (window.scrollY || 0) : 0;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  } catch (e) {}
}
function showQuizCat(catId) {
  const cat = QUIZ_CATS.find(c => c.id === catId);
  if (!cat) return;
  if (cat.vip && !isVip()) { toast("🔒 「" + cat.name + "」为 VIP 专属分类，开通后即可学习"); return; }
  quizLearnCat = catId;
  renderQuizPage();
}
function backToQuizCats() {
  quizLearnCat = null;
  renderQuizPage();
}
function renderQuizLearnPane() {
  if (quizLearnCat) {
    const cat = QUIZ_CATS.find(c => c.id === quizLearnCat);
    /* 权益失效（VIP 到期 / 登出）时回落分类网格，避免绕过锁看到内容 */
    if (!cat || (cat.vip && !isVip())) { quizLearnCat = null; }
  }
  if (quizLearnCat) {
    const cat = QUIZ_CATS.find(c => c.id === quizLearnCat);
    const qs = QUIZ_BANK.filter(q => q.cat === quizLearnCat);
    return `
      <div class="learn-back-row">
        <button class="btn btn-ghost" onclick="backToQuizCats()">← 返回全部分类</button>
      </div>
      <div class="page-card" style="margin-bottom:16px">
        <div class="card-section-title">${cat.icon} ${esc(cat.name)} · 知识点学习</div>
        <p class="card-section-sub">${esc(cat.desc)}共 ${qs.length} 题，先看解析建立知识框架，再去「限时小测」检验记忆。</p>
      </div>
      ${qs.map((q, i) => quizLearnItem(q, i)).join("")}
    `;
  }
  const vip = isVip();
  const favN = getFavs().length;
  const wrongN = getWrongBook().length;
  const searching = !!quizSearchKw;
  return `
    <div class="quiz-search-box">
      <input type="text" id="quiz-search-input" placeholder="搜索题目 / 选项 / 分类关键词，回车搜索" value="${esc(quizSearchKw)}" onkeydown="if(event.key==='Enter')runQuizSearch()">
      <button class="btn btn-primary" onclick="runQuizSearch()">🔍 搜索</button>
    </div>
    <div id="quiz-search-results" hidden></div>
    <div class="quiz-entry-row">
      <button class="quiz-entry-card" onclick="switchQuizTab('fav')">
        <span class="qec-icon">⭐</span>
        <span class="qec-body"><span class="qec-title">收藏夹</span><span class="qec-sub">${favN} 道收藏的题目</span></span>
        <span class="qec-arrow">›</span>
      </button>
      <button class="quiz-entry-card" onclick="switchQuizTab('wrong')">
        <span class="qec-icon">📕</span>
        <span class="qec-body"><span class="qec-title">错题本</span><span class="qec-sub">${vip ? wrongN + " 道待攻克" : "VIP 专属功能"}</span></span>
        <span class="qec-arrow">›</span>
      </button>
    </div>
    <div id="quiz-cat-zone" ${searching ? "hidden" : ""}>
      <div class="quiz-cat-grid">
        ${QUIZ_CATS.map(c => {
          const locked = c.vip && !vip;
          const n = QUIZ_BANK.filter(q => q.cat === c.id).length;
          return `
          <button class="quiz-cat" onclick="showQuizCat('${c.id}')">
            <div class="quiz-cat-icon">${c.icon}</div>
            <div class="quiz-cat-name">${esc(c.name)}</div>
            <div class="quiz-cat-desc">${esc(c.desc)}</div>
            <div class="quiz-cat-meta"><span class="quiz-cat-count">${n} 题</span>${c.vip ? '<span class="quiz-cat-vip">👑 VIP</span>' : ""}</div>
            ${locked ? `<div class="quiz-cat-lock"><span style="font-size:22px">🔒</span><b>VIP 专属分类</b><span class="lock-cta">开通 VIP 解锁</span></div>` : ""}
          </button>`;
        }).join("")}
      </div>
      <div class="quiz-daily-note" style="margin-top:16px">💡 学习模式随时开放；限时小测对免费用户每天开放 <b>${QUIZ_DAILY_FREE}</b> 次，VIP 会员不限次数并解锁全部题库分类与错题本。</div>
    </div>
  `;
}
/* v20：单题学习卡（学习列表 / 搜索结果 / 收藏夹共用） */
function quizLearnItem(q, i) {
  return `
    <div class="learn-item">
      <div class="learn-q"><span class="learn-no">Q${i + 1}.</span>${esc(q.q)}${quizFavBtn(q.id)}</div>
      <div class="learn-opts">
        ${q.opts.map((o, oi) => `<div class="learn-opt${oi === q.ans ? " correct" : ""}">${"ABCD"[oi]}. ${esc(o)}${oi === q.ans ? " ✓" : ""}</div>`).join("")}
      </div>
      <div class="learn-explain"><b>解析：</b>${esc(q.explain)}</div>
    </div>`;
}

/* ---------- ④ 小测引擎 ---------- */
function renderQuizIntro() {
  const vip = isVip();
  const qd = getQuizData();
  const daily = getDaily();
  const leftFree = vip ? Infinity : Math.max(0, QUIZ_DAILY_FREE - qd.todayCount);
  const cats = QUIZ_CATS.filter(c => vip || !c.vip);
  const dis = leftFree === 0 ? "disabled" : "";
  const practicePool = QUIZ_BANK.filter(quizAllowed);
  const modes = [["exam", "⏱ 限时模考"], ["practice", "📒 顺序练习"], ["chapter", "📑 章节练习"]];
  return `
    <div class="daily-card${daily.done ? " done" : ""}">
      <div class="daily-info">
        <div class="daily-title">📅 每日一练</div>
        <div class="daily-sub">每天 ${QUIZ_DAILY_LEN} 题，完成即打卡${daily.streak > 0 ? ` · 已连续打卡 <b>${daily.streak}</b> 天` : " · 开始你的打卡之旅"}${daily.best > 0 ? ` · 最佳 ${daily.best} 天` : ""}</div>
      </div>
      <button class="btn btn-primary btn-sm" onclick="startDailyPractice()" ${daily.done ? "disabled" : ""}>${daily.done ? "今日已打卡 ✓" : "开始每日一练"}</button>
    </div>
    <div class="quiz-mode-bar" role="tablist" aria-label="练习模式">
      ${modes.map(m => `<button class="quiz-mode-btn${quizExamMode === m[0] ? " active" : ""}" data-mode="${m[0]}" role="tab" aria-selected="${quizExamMode === m[0] ? "true" : "false"}" onclick="switchQuizMode('${m[0]}')">${m[1]}</button>`).join("")}
    </div>
    <div class="quiz-mode-pane" id="quiz-mode-exam" ${quizExamMode === "exam" ? "" : "hidden"}>
      <div class="quiz-intro">
        <div class="quiz-intro-icon">⏱</div>
        <h3>限时小测 · ${vip ? "VIP 全库" : "免费题库"}</h3>
        <p>每轮随机抽取 ${QUIZ_LEN} 题，每题 ${QUIZ_PER_Q} 秒倒计时。答错或超时会立即展示解析，帮你在时间压力下定位知识盲区。</p>
        <div class="quiz-intro-rules">
          <span class="quiz-rule-chip">每轮 <b>${QUIZ_LEN}</b> 题</span>
          <span class="quiz-rule-chip">每题 <b>${QUIZ_PER_Q}</b> 秒</span>
          <span class="quiz-rule-chip">答错 <b>即看解析</b></span>
          <span class="quiz-rule-chip">成绩 <b>自动归档</b></span>
        </div>
        ${vip ? "" : `<div class="quiz-daily-note">今日免费小测剩余 <b>${leftFree}</b> / ${QUIZ_DAILY_FREE} 次${leftFree === 0 ? "，明日恢复——开通 VIP 不限次数" : ""}</div>`}
        <div class="quiz-intro-actions" style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          <button class="btn btn-primary" onclick="startQuiz('mix')" ${dis}>🚀 综合模考（${vip ? "全部分类" : "免费分类"}）</button>
          ${cats.map(c => `<button class="btn btn-ghost" onclick="startQuiz('${c.id}')" ${dis}>${c.icon} ${esc(c.name)}</button>`).join("")}
        </div>
      </div>
    </div>
    <div class="quiz-mode-pane" id="quiz-mode-practice" ${quizExamMode === "practice" ? "" : "hidden"}>
      <div class="quiz-mode-card">
        <h3>📒 顺序练习</h3>
        <p>按题库原始顺序逐题练习（当前账号可练习 <b>${practicePool.length}</b> 题），不限时、答错即看解析——适合系统性过一遍知识点，不消耗每日免费次数。</p>
        <button class="btn btn-primary" onclick="startPractice()">▶ 开始顺序练习</button>
      </div>
    </div>
    <div class="quiz-mode-pane" id="quiz-mode-chapter" ${quizExamMode === "chapter" ? "" : "hidden"}>
      <div class="quiz-mode-card">
        <h3>📑 章节练习</h3>
        <p>选定一个分类，按顺序刷完该分类全部题目，不限时，答错即看解析。</p>
        <div class="quiz-cat-chips">
          ${QUIZ_CATS.map(c => `<button class="quiz-chip" onclick="startChapter('${c.id}')" ${c.vip && !vip ? "disabled" : ""}>${c.icon} ${esc(c.name)}（${QUIZ_BANK.filter(q => q.cat === c.id).length} 题）${c.vip ? " 👑" : ""}</button>`).join("")}
        </div>
      </div>
    </div>
  `;
}
function renderQuizRunner() {
  const st = quizState;
  const q = st.list[st.idx];
  const pct = Math.round(st.idx / st.list.length * 100);
  const cfg = QUIZ_MODES[st.mode] || QUIZ_MODES.exam;
  return `
    <div class="quiz-runner">
      <div class="quiz-progress-row">
        <span class="quiz-progress-text">${esc(cfg.label)} · 第 ${st.idx + 1} / ${st.list.length} 题 · 已答对 ${st.correct}</span>
        ${cfg.timed ? `<span class="answer-timer" id="quiz-timer">⏱ ${st.left}s</span>` : `<span class="quiz-mode-chip">不限时</span>`}
      </div>
      <div class="quiz-progress-track"><div class="quiz-progress-fill" style="width:${pct}%"></div></div>
      <span class="quiz-q-cat">${esc(quizCatName(q.cat))}</span>
      <div class="quiz-q-text">${esc(q.q)}</div>
      <div class="quiz-opts">
        ${q.opts.map((o, i) => `<button class="quiz-opt" id="quiz-opt-${i}" onclick="answerQuiz(${i})"><span class="quiz-opt-key">${"ABCD"[i]}</span><span>${esc(o)}</span></button>`).join("")}
      </div>
      <div id="quiz-feedback-slot"></div>
      <div class="quiz-feedback-row" id="quiz-next-row" hidden>
        <button class="btn btn-ghost" onclick="quitQuiz()">✕ 退出${esc(cfg.label)}</button>
        <button class="btn btn-primary" onclick="nextQuiz()">${st.idx + 1 >= st.list.length ? (st.mode === "daily" ? "完成打卡 →" : "查看成绩 →") : "下一题 →"}</button>
      </div>
    </div>
  `;
}
function renderQuizResult() {
  const r = quizState.result;
  const cfg = QUIZ_MODES[r.mode] || QUIZ_MODES.exam;
  const cls = r.score >= 80 ? "good" : r.score >= 60 ? "mid" : "bad";
  const verdict = r.mode === "daily"
    ? (r.correct === r.total ? "全部答对，打卡成功！" : "打卡成功！错的题已收入错题本，明天再战。")
    : r.score >= 80 ? "表现优秀，知识掌握扎实！"
    : r.score >= 60 ? "勉强及格，薄弱点值得回看解析。"
    : "错得有点多，建议先学习再挑战。";
  return `
    <div class="quiz-result">
      <div class="quiz-result-score ${cls}">
        <span class="score-num" data-count="${r.score}">${r.score}</span>
        <span class="score-unit">得分</span>
      </div>
      <h3>${esc(cfg.label)} · 本轮到此结束</h3>
      <p class="qr-sub">${verdict}</p>
      <div class="quiz-result-stats">
        <div class="qr-stat"><div class="n">${r.correct}/${r.total}</div><div class="l">答对题数</div></div>
        <div class="qr-stat"><div class="n">${cfg.timed ? QUIZ_PER_Q + "s" : "不限时"}</div><div class="l">时间规则</div></div>
        <div class="qr-stat"><div class="n">${r.cat === "mix" ? "综合" : esc(quizCatName(r.cat))}</div><div class="l">本轮范围</div></div>
      </div>
      <div class="quiz-result-actions">
        <button class="btn btn-primary" onclick="restartQuizRound()">🔁 再来一轮</button>
        <button class="btn btn-ghost" onclick="quitQuiz()">返回小测首页</button>
        <button class="btn btn-ghost" onclick="switchQuizTab('stats')">📈 查看学习数据</button>
      </div>
    </div>
  `;
}
function startQuiz(cat, mode) {
  mode = mode || "exam";
  if (quizState.running) return;
  const vip = isVip();
  /* 分类门控 */
  if (cat !== "mix") {
    const c = QUIZ_CATS.find(x => x.id === cat);
    if (c && c.vip && !vip) { toast("🔒 「" + c.name + "」为 VIP 专属，开通后可小测"); return; }
  }
  /* 非 VIP 每日次数门控（仅限时模考） */
  if (mode === "exam" && !vip) {
    const qd = getQuizData();
    if (qd.todayCount >= QUIZ_DAILY_FREE) {
      toast("今日免费小测次数已用完，开通 VIP 不限次数");
      switchQuizTab("stats");
      renderQuizPage();
      return;
    }
  }
  let pool = QUIZ_BANK.filter(q => cat === "mix" ? true : q.cat === cat);
  if (!vip) pool = pool.filter(quizAllowed);
  if (!pool.length) { toast("题库为空，暂无法开始"); return; }
  beginQuiz(pool, mode, cat);
}
/* v20：统一出题入口（模式决定题量 / 是否乱序 / 是否计时） */
function quizShuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function startQuizTimer() {
  stopQuizTimer();
  quizState.left = QUIZ_PER_Q;
  const el = $("quiz-timer");
  quizState.timer = setInterval(() => {
    quizState.left--;
    const t = $("quiz-timer");
    if (t) {
      t.textContent = "⏱ " + quizState.left + "s";
      t.classList.toggle("warn", quizState.left <= 15);
    }
    if (quizState.left <= 0) { stopQuizTimer(); answerQuiz(-1); }
  }, 1000);
  if (el) el.classList.toggle("warn", quizState.left <= 15);
}
function stopQuizTimer() {
  if (quizState.timer) { clearInterval(quizState.timer); quizState.timer = null; }
}
function answerQuiz(i) {
  const st = quizState;
  if (!st.running || st.answered) return;
  st.answered = true;
  stopQuizTimer();
  const q = st.list[st.idx];
  const ok = i === q.ans;
  if (ok) st.correct++;
  else {
    st.wrongList.push(q);
    addWrong(q.id);          /* v20：自动收入错题本 */
  }
  recordAnswer(q, ok);       /* v20：计入学习统计（全模式） */
  q.opts.forEach((_, oi) => {
    const el = $("quiz-opt-" + oi);
    if (!el) return;
    el.disabled = true;
    if (oi === q.ans) el.classList.add("correct");
    else if (oi === i) el.classList.add("wrong");
    else el.classList.add("dim");
  });
  const slot = $("quiz-feedback-slot");
  if (slot) {
    const head = ok ? "✅ <b>回答正确！</b>"
      : i < 0 ? "⏰ <b>已超时</b>，正确答案是 " + "ABCD"[q.ans]
      : "❌ <b>回答错误</b>，正确答案是 " + "ABCD"[q.ans];
    const wrongNote = ok ? "" : `<span class="fb-wrong-note">已自动收入错题本${isVip() ? "，去「📕 错题本」反复练习" : "（VIP 可练习错题）"}</span>`;
    slot.innerHTML = `<div class="quiz-feedback ${ok ? "correct" : "wrong"}">${head}<span class="fb-explain"><b>解析：</b>${esc(q.explain)}</span>${wrongNote}${quizFavBtn(q.id)}</div>`;
  }
  const row = $("quiz-next-row");
  if (row) row.hidden = false;
}
function nextQuiz() {
  const st = quizState;
  if (!st.running) return;
  st.idx++;
  if (st.idx >= st.list.length) { finishQuiz(); return; }
  st.answered = false;
  renderQuizPage();
  const cfg = QUIZ_MODES[st.mode] || QUIZ_MODES.exam;
  if (cfg.timed) startQuizTimer();
}
function finishQuiz() {
  const st = quizState;
  st.running = false;
  stopQuizTimer();
  const total = st.list.length;
  const score = total ? Math.round(st.correct / total * 100) : 0;
  const cfg = QUIZ_MODES[st.mode] || QUIZ_MODES.exam;
  st.result = { score, correct: st.correct, total, cat: st.cat, at: Date.now(), mode: st.mode };
  if (cfg.history) saveQuizRecord(st.result);   /* 仅限时小测计入成绩档案 */
  if (st.mode === "daily") markDailyDone();     /* v20：每日一练打卡 */
  renderQuizPage();
  toast(st.mode === "daily"
    ? `每日一练完成：答对 ${st.correct}/${total}，打卡成功！`
    : `${cfg.label}完成：答对 ${st.correct}/${total}，得分 ${score}`);
}
function quitQuiz() {
  stopQuizTimer();
  quizState.running = false;
  quizState.result = null;
  renderQuizPage();
}

/* ---------- ⑤ 成绩档案（fm_quiz） ---------- */
function quizToday() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function getQuizData() {
  let d;
  try { d = store.get("fm_quiz", null); } catch (e) { d = null; }
  d = d || {};
  const today = quizToday();
  const st = (d.stats && typeof d.stats === "object") ? d.stats : {};
  return {
    history: Array.isArray(d.history) ? d.history.slice(0, 30) : [],
    today: today,
    todayCount: d.today === today ? (Number(d.todayCount) || 0) : 0,
    /* v20：学习统计（全部练习模式的累计作答） */
    stats: {
      answers: Number(st.answers) || 0,
      correct: Number(st.correct) || 0,
      perCat: (st.perCat && typeof st.perCat === "object") ? st.perCat : {},
    },
  };
}
function saveQuizRecord(rec) {
  const d = getQuizData();
  d.history.unshift({ score: rec.score, correct: rec.correct, total: rec.total, cat: rec.cat, at: rec.at });
  d.history = d.history.slice(0, 30);
  d.todayCount = d.todayCount + 1;
  try { store.set("fm_quiz", d, true); } catch (e) {}
}
function renderQuizStats() {
  const d = getQuizData();
  const h = d.history;
  const st = d.stats;
  const daily = getDaily();
  const acc = st.answers ? Math.round(st.correct / st.answers * 100) : 0;
  const trend = h.slice(0, 10).reverse();   /* 旧 → 新 */
  const catRows = QUIZ_CATS.filter(c => st.perCat[c.id] && st.perCat[c.id].a > 0);
  if (!h.length && !st.answers) {
    return `<div class="quiz-empty"><span class="qe-icon">📈</span>还没有练习记录<br>完成第一轮小测或练习后，这里会展示成绩趋势与分类掌握度</div>`;
  }
  return `
    <div class="quiz-stats-summary">
      <div class="qss-card"><div class="n">${h.length}<small> 轮</small></div><div class="l">累计小测</div></div>
      <div class="qss-card"><div class="n">${h.length ? Math.round(h.reduce((s, x) => s + x.score, 0) / h.length) : 0}</div><div class="l">平均得分</div></div>
      <div class="qss-card"><div class="n">${h.length ? Math.max.apply(null, h.map(x => x.score)) : 0}</div><div class="l">最高得分</div></div>
      <div class="qss-card"><div class="n">${acc}<small>%</small></div><div class="l">总正确率</div></div>
    </div>
    <div class="qs-panel-card">
      <div class="qs-panel-title">📅 每日一练 <span>坚持就是胜利</span></div>
      <div class="daily-stat-row">
        <div class="daily-stat"><div class="n">${daily.streak}</div><div class="l">当前连签（天）</div></div>
        <div class="daily-stat"><div class="n">${daily.best}</div><div class="l">最佳连签（天）</div></div>
        <div class="daily-stat"><div class="n">${daily.done ? "已打卡" : "未打卡"}</div><div class="l">今日状态</div></div>
      </div>
    </div>
    <div class="qs-panel-card">
      <div class="qs-panel-title">📚 分类掌握度 <span>基于全部练习作答（累计 ${st.answers} 题）</span></div>
      ${catRows.length ? catRows.map(c => {
        const pc = st.perCat[c.id];
        const pct = Math.round(pc.c / pc.a * 100);
        const cls = pct >= 80 ? "good" : pct >= 60 ? "mid" : "bad";
        return `
        <div class="qs-bar-row">
          <span class="qs-bar-name">${c.icon} ${esc(c.name)}</span>
          <div class="qs-bar-track"><div class="qs-bar-fill ${cls}" style="width:${pct}%"></div></div>
          <span class="qs-bar-val">${pc.c}/${pc.a} · ${pct}%</span>
        </div>`;
      }).join("") : `<div class="quiz-empty" style="padding:18px">还没有分类作答数据，去练习几题吧</div>`}
    </div>
    ${trend.length ? `
    <div class="qs-panel-card">
      <div class="qs-panel-title">📈 最近成绩趋势 <span>最近 ${trend.length} 轮小测</span></div>
      <div class="trend-row">
        ${trend.map((x, ti) => {
          const cls = x.score >= 80 ? "good" : "";
          const tipTxt = `第 ${ti + 1} 轮 · ${x.score} 分 · ${x.score >= 80 ? "优秀" : x.score >= 60 ? "及格" : "待提高"}`;
          return `<div class="trend-bar" tabindex="0" data-tip="${tipTxt}"><div class="trend-bar-track"><div class="trend-bar-fill ${cls}" style="height:${Math.max(4, x.score)}%"></div></div><span class="trend-bar-label">${x.score}</span></div>`;
        }).join("")}
      </div>
    </div>` : ""}
    ${h.length ? `<div class="qs-panel-title" style="margin:6px 0 12px">🕘 小测历史</div>` : ""}
    ${h.map(x => {
      const cls = x.score >= 80 ? "good" : x.score >= 60 ? "mid" : "bad";
      const label = x.score >= 80 ? "优秀" : x.score >= 60 ? "及格" : "待提高";
      return `
      <div class="quiz-history-item">
        <div class="qhi-score ${cls}">${x.score}</div>
        <div class="qhi-body">
          <div class="qhi-title">${label} · 答对 ${x.correct}/${x.total}</div>
          <div class="qhi-meta">${new Date(x.at).toLocaleString("zh-CN")}</div>
        </div>
        <span class="qhi-cat">${x.cat === "mix" ? "综合" : esc(quizCatName(x.cat))}</span>
      </div>`;
    }).join("")}
  `;
}

/* ============================================================
 * v20 · 题库增强 + AI 小助手
 *   ① 模式引擎 QUIZ_MODES（限时 / 顺序 / 章节 / 错题 / 每日 / 搜索）
 *   ② 错题本（fm_wrong · VIP 专属）
 *   ③ 收藏夹（fm_fav）
 *   ④ 题目搜索（题目 / 选项 / 分类关键词）
 *   ⑤ 每日一练（fm_daily · 连签打卡）
 *   ⑥ 学习数据看板增强（fm_quiz.stats）
 *   ⑦ AI 小助手（retrieve 检索 + streamChat 流式 / Mock 兜底）
 * ============================================================ */

/* ---------- ① 模式引擎 ---------- */
const QUIZ_DAILY_LEN = 3;
const QUIZ_MODES = {
  exam:     { label: "限时小测", timed: true,  shuffle: true,  history: true },
  practice: { label: "顺序练习", timed: false, shuffle: false, history: false },
  chapter:  { label: "章节练习", timed: false, shuffle: false, history: false },
  wrong:    { label: "错题练习", timed: false, shuffle: true,  history: false },
  daily:    { label: "每日一练", timed: false, shuffle: true,  history: false },
  search:   { label: "搜索练习", timed: false, shuffle: false, history: false },
};
let quizExamMode = "exam";      /* 小测页当前展示的模式卡 */
let quizWrongCat = null;        /* 错题本分类筛选 */
let quizSearchKw = "";          /* 学习面板搜索关键词（重渲染后恢复） */
let quizSearchIds = [];         /* 最近一次搜索命中的题目 id */

function beginQuiz(pool, mode, cat) {
  if (quizState.running) return;
  if (!pool || !pool.length) { toast("没有可练习的题目"); return; }
  const cfg = QUIZ_MODES[mode] || QUIZ_MODES.exam;
  let list = pool.slice();
  if (cfg.shuffle) list = quizShuffle(list);
  if (mode === "exam") list = list.slice(0, Math.min(QUIZ_LEN, list.length));
  if (mode === "daily") list = list.slice(0, Math.min(QUIZ_DAILY_LEN, list.length));
  quizState = {
    running: true, list, idx: 0, answered: false,
    correct: 0, cat: cat || "mix", left: QUIZ_PER_Q,
    timer: null, wrongList: [], result: null, mode,
  };
  switchQuizTab("exam");
  renderQuizPage();
  if (cfg.timed) startQuizTimer();
}
function startPractice() {
  if (quizState.running) return;
  beginQuiz(QUIZ_BANK.filter(quizAllowed), "practice", "mix");
}
function startChapter(cat) {
  if (quizState.running) return;
  const vip = isVip();
  const c = QUIZ_CATS.find(x => x.id === cat);
  if (c && c.vip && !vip) { toast("🔒 「" + c.name + "」为 VIP 专属，开通后可练习"); return; }
  const pool = QUIZ_BANK.filter(q => q.cat === cat);
  if (!pool.length) { toast("该分类暂无题目"); return; }
  beginQuiz(pool, "chapter", cat);
}
function startWrongPractice() {
  if (quizState.running) return;
  if (!isVip()) { toast("🔒 错题本为 VIP 专属功能"); switchQuizTab("wrong"); return; }
  let w = getWrongBook();
  if (quizWrongCat) {
    w = w.filter(x => { const q = QUIZ_BANK.find(b => b.id === x.id); return q && q.cat === quizWrongCat; });
  }
  const pool = w.map(x => QUIZ_BANK.find(b => b.id === x.id)).filter(Boolean);
  if (!pool.length) { toast("当前筛选下没有错题"); return; }
  beginQuiz(pool, "wrong", "mix");
}
function startDailyPractice() {
  if (quizState.running) return;
  const d = getDaily();
  if (d.done) { toast("今日每日一练已完成，明天再来保持连签"); return; }
  const pool = QUIZ_BANK.filter(quizAllowed);
  if (!pool.length) { toast("题库为空"); return; }
  beginQuiz(pool, "daily", "mix");
}
function startSearchPractice() {
  if (quizState.running) return;
  const pool = quizSearchIds.map(id => QUIZ_BANK.find(q => q.id === id)).filter(Boolean);
  if (!pool.length) { toast("请先搜索题目"); return; }
  beginQuiz(pool, "search", "mix");
}
function restartQuizRound() {
  const r = quizState.result;
  if (!r) return;
  quizState.result = null;
  if (r.mode === "daily") { startDailyPractice(); return; }
  if (r.mode === "wrong") { startWrongPractice(); return; }
  if (r.mode === "search") { startSearchPractice(); return; }
  startQuiz(r.cat, r.mode || "exam");
}
function switchQuizMode(mode) {
  quizExamMode = mode;
  ["exam", "practice", "chapter"].forEach(m => {
    const pane = $("quiz-mode-" + m);
    if (pane) pane.hidden = m !== mode;
    const btn = document.querySelector('.quiz-mode-btn[data-mode="' + m + '"]');
    if (btn) {
      btn.classList.toggle("active", m === mode);
      btn.setAttribute("aria-selected", m === mode ? "true" : "false");
    }
  });
}

/* ---------- ② 错题本（fm_wrong · VIP） ---------- */
function getWrongBook() {
  try {
    const w = store.get("fm_wrong", null);
    return Array.isArray(w) ? w.slice(0, 50) : [];
  } catch (e) { return []; }
}
function saveWrongBook(list) {
  try { store.set("fm_wrong", list.slice(0, 50), true); } catch (e) {}
}
function addWrong(qid) {
  const list = getWrongBook().filter(x => x.id !== qid);
  const old = getWrongBook().find(x => x.id === qid);
  list.unshift({ id: qid, at: Date.now(), times: old ? (old.times || 1) + 1 : 1 });
  saveWrongBook(list);
}
function removeWrong(qid) {
  saveWrongBook(getWrongBook().filter(x => x.id !== qid));
}
function removeWrongItem(qid) {
  removeWrong(qid);
  toast("已移出错题本");
  renderQuizPage();
}
function filterWrongBook(cid) {
  quizWrongCat = cid;
  renderQuizPage();
}
function showWrongQuestion(qid) {
  const q = QUIZ_BANK.find(b => b.id === qid);
  if (!q) return;
  if (q.cat && QUIZ_CATS.find(c => c.id === q.cat && c.vip) && !isVip()) { toast("🔒 该题为 VIP 专属分类"); return; }
  quizLearnCat = q.cat;
  renderQuizPage();
  switchQuizTab("learn");
  toast("已定位到「" + quizCatName(q.cat) + "」分类，找到该题查看解析");
}
function renderQuizWrongPane() {
  if (!isVip()) {
    return `<div class="vip-lock-pane">
      <div class="vlp-icon">🔒</div>
      <h3>错题本是 VIP 专属功能</h3>
      <p>开通 VIP 后，所有答错与超时的题目会自动收录到这里——支持按分类筛选、反复练习、移除已掌握，让做错的题不再错。</p>
      <button class="btn btn-primary" onclick="toggleVipDemo()">👑 立即开通（演示）</button>
    </div>`;
  }
  const all = getWrongBook();
  if (!all.length) {
    return `<div class="quiz-empty"><span class="qe-icon">📕</span>错题本是空的<br>小测中答错或超时的题目会自动收录到这里</div>`;
  }
  const cats = {};
  all.forEach(x => { const q = QUIZ_BANK.find(b => b.id === x.id); if (q) cats[q.cat] = (cats[q.cat] || 0) + 1; });
  const items = quizWrongCat
    ? all.filter(x => { const q = QUIZ_BANK.find(b => b.id === x.id); return q && q.cat === quizWrongCat; })
    : all;
  return `
    <div class="page-card" style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div>
        <div class="card-section-title">📕 错题本 · 共 ${all.length} 题</div>
        <p class="card-section-sub" style="margin-bottom:0">答错 / 超时的题目自动收录。反复练习直到不再错，掌握后即可移除。</p>
      </div>
      <button class="btn btn-primary btn-sm" onclick="startWrongPractice()">▶ 练习${quizWrongCat ? "筛选结果" : "全部"}（${items.length}）</button>
    </div>
    <div class="wrong-filter-bar">
      <button class="quiz-chip${quizWrongCat ? "" : " on"}" onclick="filterWrongBook(null)">全部（${all.length}）</button>
      ${Object.keys(cats).map(cid => `<button class="quiz-chip${quizWrongCat === cid ? " on" : ""}" onclick="filterWrongBook('${cid}')">${esc(quizCatName(cid))}（${cats[cid]}）</button>`).join("")}
    </div>
    ${items.map(x => {
      const q = QUIZ_BANK.find(b => b.id === x.id);
      if (!q) return "";
      return `
      <div class="wrong-item">
        <div class="wrong-item-body">
          <div class="wrong-item-q">${esc(q.q)}</div>
          <div class="wrong-item-meta">${esc(quizCatName(q.cat))} · 错误 <b>${x.times || 1}</b> 次 · 收录于 ${new Date(x.at).toLocaleDateString("zh-CN")}</div>
        </div>
        <div class="wrong-item-actions">
          <button class="btn btn-ghost btn-sm" onclick="showWrongQuestion('${q.id}')">📖 看解析</button>
          <button class="btn btn-ghost btn-sm" onclick="removeWrongItem('${q.id}')">🗑 移除</button>
        </div>
      </div>`;
    }).join("")}
  `;
}

/* ---------- ③ 收藏夹（fm_fav） ---------- */
function getFavs() {
  try {
    const f = store.get("fm_fav", null);
    return Array.isArray(f) ? f.slice(0, 100) : [];
  } catch (e) { return []; }
}
function isFav(qid) { return getFavs().indexOf(qid) >= 0; }
function toggleFav(qid) {
  const list = getFavs();
  const i = list.indexOf(qid);
  if (i >= 0) list.splice(i, 1); else list.unshift(qid);
  try { store.set("fm_fav", list.slice(0, 100), true); } catch (e) {}
  return list.indexOf(qid) >= 0;
}
function quizFavBtn(qid) {
  const on = isFav(qid);
  return `<button class="quiz-fav-btn${on ? " on" : ""}" data-fav-btn="${qid}" onclick="toggleFavBtn('${qid}', this)">${on ? "★ 已收藏" : "☆ 收藏"}</button>`;
}
function toggleFavBtn(qid, btn) {
  const on = toggleFav(qid);
  if (btn) {
    btn.textContent = on ? "★ 已收藏" : "☆ 收藏";
    btn.classList.toggle("on", on);
  }
  refreshFavButtons();
  /* 学习面板入口卡的收藏计数同步 */
  const subs = document.querySelectorAll(".quiz-entry-card .qec-sub");
  if (subs[0]) subs[0].textContent = getFavs().length + " 道收藏的题目";
  if (quizTab === "fav") renderQuizPage();
  toast(on ? "⭐ 已收藏该题" : "已取消收藏");
}
function refreshFavButtons() {
  document.querySelectorAll("[data-fav-btn]").forEach(b => {
    const on = isFav(b.getAttribute("data-fav-btn"));
    b.textContent = on ? "★ 已收藏" : "☆ 收藏";
    b.classList.toggle("on", on);
  });
}
function renderQuizFavPane() {
  const ids = getFavs();
  if (!ids.length) {
    return `<div class="quiz-empty"><span class="qe-icon">⭐</span>收藏夹是空的<br>在题目旁点击「☆ 收藏」，题目会出现在这里</div>`;
  }
  const qs = ids.map(id => QUIZ_BANK.find(q => q.id === id)).filter(Boolean);
  return `
    <div class="page-card" style="margin-bottom:14px">
      <div class="card-section-title">⭐ 收藏夹 · 共 ${qs.length} 题</div>
      <p class="card-section-sub" style="margin-bottom:0">收藏的题目常驻这里，方便面试前快速回顾。</p>
    </div>
    ${qs.map((q, i) => quizLearnItem(q, i)).join("")}
  `;
}

/* ---------- ④ 题目搜索 ---------- */
function runQuizSearch(kwArg) {
  const input = $("quiz-search-input");
  const box = $("quiz-search-results");
  if (!box) return;
  const raw = (kwArg != null && String(kwArg).trim()) ? String(kwArg).trim()
    : (input && input.value.trim()) ? input.value.trim() : quizSearchKw;
  quizSearchKw = raw;
  const kw = raw.toLowerCase();
  if (!kw) { clearQuizSearch(); return; }
  const vip = isVip();
  const tokens = kw.split(/\s+/).filter(Boolean);
  const hits = QUIZ_BANK.filter(q => {
    if (!vip && !quizAllowed(q)) return false;
    const hay = [q.q, q.explain, quizCatName(q.cat), q.cat].concat(q.opts).join(" ").toLowerCase();
    return tokens.every(t => hay.includes(t));
  });
  quizSearchIds = hits.map(q => q.id);
  const cz = $("quiz-cat-zone");
  if (cz) cz.hidden = true;
  box.hidden = false;
  if (!hits.length) {
    box.innerHTML = `<div class="quiz-empty">未找到与「${esc(raw)}」相关的题目${vip ? "" : "（VIP 分类需开通后才可搜索）"}，换个关键词试试</div>`;
    return;
  }
  box.innerHTML = `
    <div class="quiz-search-head">
      <span>找到 <b>${hits.length}</b> 道与「${esc(raw)}」相关的题目</span>
      <span style="display:flex;gap:6px">
        <button class="btn btn-ghost btn-sm" onclick="startSearchPractice()">▶ 练习这 ${hits.length} 题</button>
        <button class="btn btn-ghost btn-sm" onclick="clearQuizSearch()">✕ 清除</button>
      </span>
    </div>
    ${hits.map((q, i) => quizLearnItem(q, i)).join("")}
  `;
}
function clearQuizSearch() {
  quizSearchKw = "";
  quizSearchIds = [];
  const input = $("quiz-search-input");
  if (input) input.value = "";
  const box = $("quiz-search-results");
  if (box) { box.hidden = true; box.innerHTML = ""; }
  const cz = $("quiz-cat-zone");
  if (cz) cz.hidden = false;
}

/* ---------- ⑤ 每日一练（fm_daily · 连签） ---------- */
function quizDateOffset(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function getDaily() {
  let d;
  try { d = store.get("fm_daily", null); } catch (e) { d = null; }
  d = d || {};
  const today = quizToday();
  const yd = quizDateOffset(-1);
  const alive = d.lastDone === today || d.lastDone === yd;
  return {
    date: today,
    done: d.lastDone === today,
    streak: alive ? (Number(d.streak) || 0) : 0,
    best: Number(d.best) || 0,
    lastDone: d.lastDone || "",
  };
}
function markDailyDone() {
  const d = getDaily();
  const today = quizToday();
  const yd = quizDateOffset(-1);
  const streak = d.lastDone === yd ? (d.streak || 0) + 1 : 1;
  try {
    store.set("fm_daily", { lastDone: today, streak: streak, best: Math.max(streak, d.best || 0) }, true);
  } catch (e) {}
}

/* ---------- ⑥ 学习统计（fm_quiz.stats） ---------- */
function recordAnswer(q, ok) {
  const d = getQuizData();
  const st = d.stats;
  st.answers += 1;
  if (ok) st.correct += 1;
  const pc = st.perCat[q.cat] || (st.perCat[q.cat] = { a: 0, c: 0 });
  pc.a += 1;
  if (ok) pc.c += 1;
  d.stats = st;
  try { store.set("fm_quiz", d, true); } catch (e) {}
}

/* ---------- ⑦ 知识手册（v88 · data/kb.js 的 KB_MANUAL） ----------
 * 计算机技术面试六大主题的结构化手册。检索不走 BM25（那是面经语料 KB 的事），
 * 手册是「浏览型」内容：主题卡 → 条目手风琴 → 面试问答。
 * 搜索用 DOM 过滤而非重建 HTML——输入框不打断焦点。 */
let manualKw = "";
let manualOpen = null;

function renderManualPane() {
  const topics = KB_MANUAL || [];
  const doneN = topics.reduce((n, t) => n + t.items.length, 0);
  return `
    <div class="quiz-search-box">
      <input type="text" id="kb-manual-search" placeholder="搜索手册条目 / 面试问答关键词，边输边过滤" value="${esc(manualKw)}" oninput="kbManualFilter()">
      <button class="btn btn-ghost" onclick="kbManualReset()">✕ 清空</button>
      <span class="kb-manual-meta">${topics.length} 主题 · ${doneN} 条目</span>
    </div>
    <div class="kb-manual-grid">
      ${topics.map(t => {
        const open = manualOpen === t.id;
        return `
        <div class="page-card kb-topic" data-topic="${t.id}" data-kw="${esc(t.name + " " + t.desc)}">
          <button class="kb-topic-head" onclick="kbToggleTopic('${t.id}')" aria-expanded="${open}">
            <span class="kb-topic-icon">${t.icon}</span>
            <span class="kb-topic-body">
              <span class="kb-topic-name">${esc(t.name)}</span>
              <span class="kb-topic-desc">${esc(t.desc)}</span>
            </span>
            <span class="kb-topic-count">${t.items.length} 条</span>
            <span class="kb-topic-arrow">${open ? "▾" : "▸"}</span>
          </button>
          <div class="kb-topic-items" ${open ? "" : "hidden"}>
            ${t.items.map(it => `
              <details class="kb-item" data-kw="${esc((it.t + " " + it.d + " " + (it.qa || []).map(x => x.q + " " + x.a).join(" ")).toLowerCase())}">
                <summary>${esc(it.t)}</summary>
                <div class="kb-item-body">
                  ${it.d ? `<p class="kb-item-d">${esc(it.d)}</p>` : ""}
                  ${(it.qa || []).map(x => `
                    <div class="kb-qa">
                      <div class="kb-qa-q">问：${esc(x.q)}</div>
                      <div class="kb-qa-a">答：${esc(x.a)}</div>
                    </div>`).join("")}
                </div>
              </details>`).join("")}
          </div>
        </div>`;
      }).join("")}
    </div>
    <div class="kb-empty" id="kb-manual-empty" hidden>没有匹配「${esc(manualKw)}」的手册条目。</div>`;
}

function kbToggleTopic(id) {
  manualOpen = manualOpen === id ? null : id;
  renderQuizPage();
  if (quizTab !== "manual") switchQuizTab("manual");
}

/* 边输边过滤：只动 DOM 的 hidden，不重建输入框，焦点不丢 */
function kbManualFilter() {
  const box = $("kb-manual-search");
  manualKw = box ? (box.value || "").trim() : "";
  const kw = manualKw.toLowerCase();
  let visible = 0;
  document.querySelectorAll("#quiz-pane-manual .kb-topic").forEach(card => {
    let hit = 0;
    card.querySelectorAll(".kb-item").forEach(it => {
      const on = !kw || (it.dataset.kw || "").indexOf(kw) >= 0;
      it.hidden = !on;
      if (on) { hit++; if (kw) it.open = true; }
    });
    const headHit = !kw || (card.dataset.kw || "").toLowerCase().indexOf(kw) >= 0;
    const show = (hit > 0 || headHit);
    card.hidden = !show;
    if (show) visible++;
  });
  const empty = $("kb-manual-empty");
  if (empty) { empty.hidden = visible > 0; if (!visible && kw) empty.textContent = `没有匹配「${manualKw}」的手册条目。`; }
}
function kbManualReset() {
  manualKw = "";
  renderQuizPage();
}

/* ---------- ⑧ 编程实练（v88 · data/kb.js 的 KB_PROBLEMS） ----------
 * 题面 → 浏览器内编辑器（textarea + Tab 缩进 + Ctrl/Cmd+Enter 运行）→
 * 本地测试（内置用例逐条跑，深比较）→ AI 逐步检测（/api/kb/codecheck SSE）。
 * 未接入模型时 AI 按钮退成本地静态检查（语法 + 空实现检测），口径诚实。
 * 代码存 fm_lab.code（按题 id），通过记录存 fm_lab.done。 */
const labState = { pid: null, code: {}, hintsShown: {}, aiBusy: false };
let labDone = {};
try { labDone = store.get("fm_lab", {}) || {}; } catch (e) { labDone = {}; }
function labSaveDone() { try { store.set("fm_lab", labDone, true); } catch (e) {} }

function ensureLabPane(pane) {
  if (!pane) return;
  if (!pane.childElementCount) pane.innerHTML = renderLabPane();
}

function renderLabPane() {
  if (labState.pid) return renderLabEditor();
  const probs = KB_PROBLEMS || [];
  const doneN = probs.filter(p => labDone[p.id]).length;
  return `
    <div class="page-card" style="margin-bottom:16px">
      <div class="card-section-title">💻 编程实练 · ${probs.length} 道内置题</div>
      <p class="card-section-sub">在页面里直接写 JavaScript：内置用例本地即时运行；「AI 逐步检测」由模型逐段拆解你的代码并给出正确性判定（接入模型后可用，未接入时退成本地静态检查）。已通过 ${doneN}/${probs.length}。</p>
    </div>
    <div class="lab-grid">
      ${probs.map((p, i) => {
        const ok = !!labDone[p.id];
        return `
        <button class="lab-problem ${ok ? "done" : ""}" onclick="kbOpenProblem('${p.id}')">
          <span class="lab-no">${String(i + 1).padStart(2, "0")}</span>
          <span class="lab-body">
            <span class="lab-title">${esc(p.title)}${ok ? " <b class='lab-check'>✓ 已通过</b>" : ""}</span>
            <span class="lab-tags">${esc(p.tags.join(" · "))}</span>
          </span>
          <span class="lab-diff d-${p.diff === "简单" ? "easy" : "mid"}">${p.diff}</span>
        </button>`;
      }).join("")}
    </div>`;
}

function renderLabEditor() {
  const p = (KB_PROBLEMS || []).find(x => x.id === labState.pid);
  if (!p) { labState.pid = null; return renderLabPane(); }
  const shown = labState.hintsShown[p.id] || 0;
  const code = labState.code[p.id];
  return `
    <div class="lab-back-row">
      <button class="btn btn-ghost" onclick="kbBackToLab()">← 返回题目列表</button>
      ${labDone[p.id] ? "<span class='lab-check'>✓ 本题已通过全部用例</span>" : ""}
    </div>
    <div class="page-card lab-problem-card">
      <div class="card-section-title">${esc(p.title)} <span class="lab-diff d-${p.diff === "简单" ? "easy" : "mid"}">${p.diff}</span></div>
      <p class="card-section-sub">${esc(p.desc)}</p>
      <div class="lab-signature">需实现：<code>function ${p.fn}(...)</code></div>
      <div class="lab-hints">
        ${p.hints.map((h, i) => shown > i ? `<div class="lab-hint"><b>提示 ${i + 1}</b>${esc(h)}</div>` : `<button class="btn btn-ghost lab-hint-btn" onclick="kbShowHint('${p.id}', ${i + 1})">💡 提示 ${i + 1}</button>`).join("")}
      </div>
      <details class="lab-solution">
        <summary>参考实现（先自己试，再看答案）</summary>
        <pre><code>${esc(p.solution)}</code></pre>
      </details>
    </div>
    <div class="lab-toolbar">
      <button class="btn btn-ghost" onclick="kbResetCode()">↺ 载入模板</button>
      <button class="btn btn-primary" onclick="kbRunTests()">▶ 运行测试（Ctrl/⌘+Enter）</button>
      <button class="btn btn-primary" id="kb-ai-btn" onclick="kbAiCheck()">🤖 AI 逐步检测</button>
    </div>
    <div class="lab-editor-wrap">
      <textarea id="kb-code" class="lab-editor" spellcheck="false" autocapitalize="off" autocomplete="off"
        placeholder="在这里编写 JavaScript 代码…"
        oninput="kbSaveCode()" onkeydown="kbEditorKeydown(event)">${esc(code == null ? p.starter : code)}</textarea>
      <div class="lab-editor-foot" id="kb-editor-foot"></div>
    </div>
    <pre class="lab-out" id="kb-run-out" hidden></pre>
    <pre class="lab-out lab-ai" id="kb-ai-out" hidden></pre>`;
}

function kbOpenProblem(pid) {
  const p = (KB_PROBLEMS || []).find(x => x.id === pid);
  if (!p) return;
  labState.pid = pid;
  if (labState.code[pid] == null) labState.code[pid] = p.starter;
  if (labState.hintsShown[pid] == null) labState.hintsShown[pid] = 0;
  const pane = $("quiz-pane-lab");
  if (pane) pane.innerHTML = renderLabPane();
  if (quizTab !== "lab") switchQuizTab("lab");
}
function kbBackToLab() {
  labState.pid = null;
  const pane = $("quiz-pane-lab");
  if (pane) pane.innerHTML = renderLabPane();
}
function kbShowHint(pid, n) {
  labState.hintsShown[pid] = n;
  const pane = $("quiz-pane-lab");
  if (pane) pane.innerHTML = renderLabPane();
}
function kbResetCode() {
  const p = (KB_PROBLEMS || []).find(x => x.id === labState.pid);
  if (!p) return;
  labState.code[p.id] = p.starter;
  const ta = $("kb-code");
  if (ta) ta.value = p.starter;
  kbSaveCode();
  toast("已载入题目模板");
}

/* 编辑器：Tab 插入两个空格；Ctrl/⌘+Enter 直接运行测试 */
function kbEditorKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    kbRunTests();
    return;
  }
  if (e.key === "Tab") {
    e.preventDefault();
    const ta = e.target;
    const s = ta.selectionStart, epos = ta.selectionEnd;
    ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(epos);
    ta.selectionStart = ta.selectionEnd = s + 2;
    kbSaveCode();
  }
}
function kbSaveCode() {
  const ta = $("kb-code");
  if (!ta || !labState.pid) return;
  labState.code[labState.pid] = ta.value;
  const foot = $("kb-editor-foot");
  if (foot) {
    const lines = ta.value.split("\n").length;
    foot.textContent = `${lines} 行 · ${ta.value.length} 字符 · 代码随输入自动暂存`;
  }
}

function kbDeepEq(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => kbDeepEq(x, b[i]));
  return false;
}

/* 本地运行：new Function 在当前页面执行（无沙箱隔离——内置题库可信，
 * 用户代码只作用于自己浏览器；不调后端、不发网络请求） */
function kbRunTests() {
  const p = (KB_PROBLEMS || []).find(x => x.id === labState.pid);
  const ta = $("kb-code"), out = $("kb-run-out");
  if (!p || !ta || !out) return;
  let fn = null, syntaxErr = "";
  try {
    fn = new Function(ta.value + "\n;return typeof " + p.fn + "==='function' ? " + p.fn + " : null;")();
  } catch (e) { syntaxErr = String(e && e.message || e); }
  if (syntaxErr) {
    out.hidden = false;
    out.innerHTML = `<b class="lab-err">✗ 语法错误：${esc(syntaxErr)}</b>\n先修好语法，再运行测试。`;
    return;
  }
  if (!fn) {
    out.hidden = false;
    out.innerHTML = `<b class="lab-err">✗ 没找到函数 ${p.fn}</b>\n请实现 <code>function ${p.fn}(...)</code>（注意函数名一致）。`;
    return;
  }
  let pass = 0;
  const rows = p.tests.map((t, i) => {
    let got, err = "";
    try { got = fn.apply(null, t.args); } catch (e) { err = String(e && e.message || e); }
    const ok = !err && kbDeepEq(got, t.expect);
    if (ok) pass++;
    return `用例 ${i + 1}：${ok ? "✓" : "✗"}  输入 ${esc(JSON.stringify(t.args))}  期望 ${esc(JSON.stringify(t.expect))}`
      + (err ? `  抛错：${esc(err)}` : ok ? "" : `  实得 ${esc(JSON.stringify(got === undefined ? "undefined" : got))}`);
  });
  const all = pass === p.tests.length;
  if (all && !labDone[p.id]) { labDone[p.id] = true; labSaveDone(); }
  out.hidden = false;
  out.innerHTML = `<b class="${all ? "lab-ok" : "lab-err"}">${all ? "✓ 全部通过" : "✗ 通过 " + pass + "/" + p.tests.length}</b>\n` + rows.join("\n");
  /* 通过状态改变要回写到列表视图（返回列表时可见），但不动编辑器内容 */
}

/* AI 逐步检测：后端 SSE 流式返回，前端只负责把增量贴上屏。
 * 未接入模型（assistantReady() 为假）时退成本地静态检查，明确标注口径。 */
async function kbAiCheck() {
  const p = (KB_PROBLEMS || []).find(x => x.id === labState.pid);
  const ta = $("kb-code"), out = $("kb-ai-out"), btn = $("kb-ai-btn");
  if (!p || !ta || !out || labState.aiBusy) return;
  const code = ta.value;
  if (!code.trim()) { toast("代码是空的，先写点什么"); return; }

  if (!(typeof fmApi !== "undefined" && fmApi.assistantReady())) {
    const r = kbLocalAudit(p, code);
    out.hidden = false;
    out.classList.add("lab-local");
    out.innerHTML = `<b>本地静态检查（未接入模型，非 AI 结论）</b>\n` + r.join("\n")
      + `\n\n提示：接入模型后，「AI 逐步检测」会逐段拆解你的代码、对照用例推演并给出修复建议。`;
    return;
  }

  labState.aiBusy = true;
  if (btn) { btn.disabled = true; btn.textContent = "⏳ 检测中…"; }
  out.hidden = false;
  out.classList.remove("lab-local");
  out.textContent = "";
  try {
    await fmApi.codeCheck(JSON.stringify({ title: p.title, desc: p.desc, fn: p.fn, tests: p.tests.map(t => ({ args: t.args, expect: t.expect })) }),
      code,
      piece => {
        out.textContent += piece;
        out.scrollTop = out.scrollHeight;
      },
      meta => {
        if (meta && meta.model) out.textContent = `[${meta.model}]\n` + out.textContent;
      });
    if (!out.textContent.trim()) out.textContent = "（模型没有返回内容，请稍后重试）";
  } catch (e) {
    out.textContent += (out.textContent ? "\n\n" : "") + "✗ 检测失败：" + (e && e.message || e);
  } finally {
    labState.aiBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = "🤖 AI 逐步检测"; }
  }
}

/* 无模型时的兜底：语法 + 空实现 + 明显线索检查。只陈述可验证事实，不冒充 AI。 */
function kbLocalAudit(p, code) {
  const rows = [];
  let syntaxOk = true;
  try { new Function(code); } catch (e) { syntaxOk = false; rows.push(`✗ 语法错误：${String(e && e.message || e)}`); }
  if (syntaxOk) rows.push("✓ 语法可解析（new Function 编译通过）");
  const trimmed = code.replace(/\s+/g, "");
  if (trimmed === p.starter.replace(/\s+/g, "")) rows.push("△ 代码与初始模板一致——还没开始实现");
  else if (!code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, "").length) rows.push("△ 代码是空的");
  if (code.indexOf(p.fn) < 0) rows.push(`△ 代码里没有出现函数名 ${p.fn}，请确认函数签名一致`);
  rows.push(`□ 内置用例 ${p.tests.length} 条——点「运行测试」本地即时验证`);
  return rows;
}

