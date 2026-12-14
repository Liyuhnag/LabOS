import type { Incident } from './model'

export const system: Incident[] = [
  {
    id: 'linux-01',
    level: 1,
    title: '订单导出到一半就失败',
    report:
      '夜间导出任务连续失败，已有文件仍可下载，机器上其他服务正常。新版本上线时打开了调试日志，值班记录显示尚未关闭。',
    probes: [
      [
        '查看导出日志',
        'journalctl -u export -n 2 -o cat',
        'writing /data/orders/0312.csv\nwrite failed: No space left on device',
      ],
      [
        '检查挂载点容量',
        'df -h / /data',
        'Filesystem  Size  Used  Avail Use% Mounted on\n/dev/vda1    40G   12G    26G  32% /\n/dev/vdb1    80G   80G      0 100% /data',
      ],
      [
        '检查 inode',
        'df -i /data',
        'Filesystem  Inodes   IUsed   IFree IUse% Mounted on\n/dev/vdb1  5242880  104800 5138080    2% /data',
      ],
      ['定位大目录', 'du -xhd1 /data | sort -hr', '80G  /data\n72G  /data/debug-logs\n8.0G /data/orders'],
    ],
    causes: [
      [
        '调试日志占满了数据盘',
        '/data 剩余空间为 0，调试日志占了 80 GiB 中的 72 GiB。导出文件也写在这个挂载点。',
      ],
      [
        '订单目录没有写入权限',
        '导出已经开始写数据，失败信息是空间不足，权限拒绝通常会报 Permission denied。',
      ],
      ['数据盘没有可用的 inode', 'df -i 显示 inode 只用了 2%，还有超过 500 万个可用。'],
      ['系统根分区剩余空间不足', '根分区还剩 26 GiB，且出错路径位于另一块独立挂载的磁盘。'],
    ],
    actions: [
      [
        '关闭调试输出，转存已轮转的旧日志',
        '先控制增长，按保留策略将已关闭的旧日志转存到其他卷并校验，释放空间后再补跑。',
      ],
      ['在根分区清理软件包缓存', '缓存与订单文件位于不同文件系统，清理根分区不会增加 /data 的可用空间。'],
      ['把导出文件改到 /data/tmp 下', '更换同一挂载点内的目录仍会共用已经耗尽的磁盘空间。'],
    ],
    verify: '用 df -h /data 确认可用空间足够且不再快速下降。补跑一个批次，核对导出行数与订单数一致。',
  },
  {
    id: 'linux-02',
    level: 1,
    title: '结算服务发布后启动失败',
    report:
      '结算服务按约定应在本机监听 8080。发布后网关健康检查失败，同机还有一个刚启用的预览服务，按计划应使用 18080。',
    probes: [
      [
        '读取启动日志',
        'journalctl -u billing -n 2 -o cat',
        'config loaded: /etc/billing/app.conf\nlisten tcp 0.0.0.0:8080: bind: address already in use',
      ],
      [
        '查看监听进程',
        "ss -ltnp 'sport = :8080'",
        'State  Recv-Q Send-Q Local Address:Port Peer Address:Port\nLISTEN 0      128    0.0.0.0:8080       0.0.0.0:*\n    users:(("preview",pid=812,fd=5))',
      ],
      ['核对启动参数', 'ps -p 812 -o pid,args', '  PID COMMAND\n  812 /opt/preview --port 8080'],
    ],
    causes: [
      [
        '预览进程占用了结算服务的端口',
        '结算服务在 bind 阶段收到地址已占用错误。监听 8080 的 PID 812 正是配错端口的 preview。',
      ],
      ['结算服务未能读取配置文件', '日志已确认加载了 app.conf，失败发生在后续监听端口时。'],
      ['网关的健康检查路径填写错误', '路径错误可能导致探测失败，但无法解释服务在本地绑定端口就报错。'],
      ['结算进程又启动了一个副本', '现有监听进程的命令行是 /opt/preview，进程身份与结算服务不符。'],
    ],
    actions: [
      [
        '纠正预览服务端口，再启动结算服务',
        '确认 18080 可用，修正预览服务配置并重启该服务，待 8080 释放后再启动 billing。',
      ],
      ['把结算服务临时改到 18080', '网关仍然访问 8080，客户端请求将继续落到错误的进程。'],
      ['延长探测超时并重试原发布', '等待无法消除两个服务对同一监听地址的争用。'],
    ],
    verify:
      '用 ss -ltnp 查看 billing 和 preview 分别监听 8080、18080，再从网关请求结算健康接口，确认响应来自 billing。',
  },
  {
    id: 'linux-03',
    level: 2,
    title: '缓存盘还有空间却建不了文件',
    report:
      '缩略图服务能读取旧图片，每次创建临时文件却立即失败。缓存位于独立的 ext4 分区，每张图都会生成一个小索引文件。',
    probes: [
      [
        '读取服务日志',
        'journalctl -u thumb -n 2 -o cat',
        'open /cache/tmp/8429.part: No space left on device\nthumbnail generation aborted',
      ],
      [
        '查看数据块使用量',
        'df -h /cache',
        'Filesystem  Size  Used Avail Use% Mounted on\n/dev/vdc1    64G   18G   43G  30% /cache',
      ],
      [
        '查看 inode 余量',
        'df -i /cache',
        'Filesystem  Inodes   IUsed IFree IUse% Mounted on\n/dev/vdc1  4194304 4194304     0  100% /cache',
      ],
      [
        '按目录统计 inode',
        'du -x --inodes -d1 /cache | sort -rn',
        '4194295  /cache\n4194200  /cache/index\n93       /cache/tmp\n1        /cache/lost+found',
      ],
    ],
    causes: [
      [
        '大量小索引文件用尽了 inode',
        '创建新文件需要 inode。IFree 已降到 0，且 /cache/index 占用了几乎所有 inode。',
      ],
      ['临时图片耗尽可用数据块', 'df -h 仍显示 43 GiB 可用，数据块数量足够。'],
      ['服务没有临时目录写权限', '创建时报告空间不足，且有明确的 inode 耗尽证据，未见权限拒绝。'],
      [
        '缓存分区被重新挂成只读',
        '只读挂载导致的写入失败通常会报告 Read-only file system，这次报错与 IFree 为 0 相符。',
      ],
    ],
    actions: [
      [
        '限制新建索引，分批淘汰过期索引',
        '确认缓存可重建后，按过期策略小批量回收索引文件，并给索引数量设置上限。',
      ],
      ['压缩图片内容，保留全部原有文件', '即便每张图片都变小，原有文件仍各自占用 inode。'],
      ['将临时目录迁到 /cache/work', '同一文件系统下的目录共用 inode，创建新目录本身也需要 inode。'],
    ],
    verify: '复查 df -i /cache，确认 IFree 持续大于 0。发起一次全新缩略图请求，检查图片和索引都能生成。',
  },
  {
    id: 'linux-04',
    level: 2,
    title: '部署后静态文件统一返回 403',
    report:
      '新版本已经部署，管理员能在主机上读到首页，浏览器访问却返回 403。运维约定仅允许 web 组读取发布内容，站点路径没有变更。',
    probes: [
      [
        '查看站点错误',
        'tail -n 2 /var/log/site/error.log',
        'GET /index.html 403\nopen /srv/site/index.html: permission denied',
      ],
      [
        '查看工作进程身份',
        'ps -C site -o user,group,comm',
        'USER     GROUP    COMMAND\nwww      web      site',
      ],
      [
        '逐级检查路径',
        'namei -l /srv/site/index.html',
        'f: /srv/site/index.html\ndrwxr-xr-x root   root /\ndrwxr-xr-x root   root srv\ndrwxr----- deploy web  site\n-rw-r----- deploy web  index.html',
      ],
    ],
    causes: [
      [
        '站点目录缺少 web 组的搜索权限',
        '目录组权限为 r--。即使已知文件名，工作进程也需要上级目录的 x 权限才能访问文件。',
      ],
      ['首页文件缺少 web 组的读权限', 'index.html 属于 web 组且组权限是 r--，文件本身允许该组读取。'],
      ['站点进程的运行组设置有误', 'ps 显示工作进程的有效组为 web，与站点目录的属组一致。'],
      ['发布包中没有包含首页文件', 'namei 已经显示完整的 index.html 条目，文件存在。'],
    ],
    actions: [
      [
        '只给 /srv/site 的组权限补上 x',
        '确认属组为 web 后执行 chmod g+x /srv/site，并把目录权限写入部署规则。',
      ],
      ['只给首页文件补上组执行权限', '服务读取静态 HTML 无需执行该文件，父目录的路径访问限制仍会生效。'],
      ['只给站点目录补上组写权限', '写权限用于变更目录项，无法代替路径搜索权限，还会额外放开修改能力。'],
    ],
    verify:
      '以 www 身份执行 head -n 1 /srv/site/index.html 并检查能读到内容，再请求首页，确认返回 200 和正确版本。',
  },
  {
    id: 'linux-05',
    level: 2,
    title: '批处理在导入高峰突然退出',
    report:
      '主机使用 cgroup v2。导入服务昨天把并发从 2 调到 8，今天首个大批次中途退出。其他服务正常，同一批数据此前用并发 2 跑通过。',
    probes: [
      [
        '检查服务退出状态',
        'journalctl -u ingest -n 2 -o cat',
        "ingest.service: Main process exited, code=killed, status=9/KILL\ningest.service: Failed with result 'oom-kill'.",
      ],
      [
        '查看服务限制',
        'systemctl show ingest -p MemoryMax -p CPUQuotaPerSecUSec',
        'MemoryMax=536870912\nCPUQuotaPerSecUSec=infinity',
      ],
      [
        '查找内核事件',
        "journalctl -k -o cat | grep -E 'oom_memcg|Killed process' | tail -2 | tr ',' '\\n'",
        'oom-kill:constraint=CONSTRAINT_MEMCG\noom_memcg=/system.slice/ingest.service\ntask=ingest\npid=7192\nMemory cgroup out of memory: Killed process 7192 (ingest)',
      ],
      [
        '查看主机内存',
        "grep -E 'MemTotal|MemAvailable' /proc/meminfo",
        'MemTotal:       16384000 kB\nMemAvailable:    9304000 kB',
      ],
    ],
    causes: [
      [
        '导入服务触发自身内存组的上限',
        '内核记录的限制范围是 ingest.service，MemoryMax 为 512 MiB。即便整机有空闲内存，服务仍受此限制。',
      ],
      [
        '整台机器发生了全局内存耗尽',
        '当前可用内存不能反推事发时状态，关键证据是内核明确标出了 CONSTRAINT_MEMCG 和对应的服务路径。',
      ],
      ['服务用完了 CPU 配额而被终止', 'CPU 配额没有设上限，CPU 限流本身也不会产生内存组的 OOM 日志。'],
      ['有人手动向进程发出了 KILL', '仅看信号 9 无法区分来源，但内核已记录 OOM 处理程序终止了 ingest 进程。'],
    ],
    actions: [
      [
        '回退并发，核对已导入进度后续跑',
        '先恢复已验证的并发 2，检查断点避免重复导入，再测量峰值内存并评估是否需要调整限额。',
      ],
      ['维持并发，仅增加 CPU 配额', '调整 CPU 无法改变 512 MiB 的内存上限。'],
      ['维持并发，缩短失败后的重启间隔', '每次重启仍会重复相同的高峰负载，可能造成反复退出和重复写入。'],
    ],
    verify:
      '在下一批次运行期间查看 systemctl show ingest -p MemoryCurrent 和该组的 memory.events。确认 oom_kill 未新增、批次完整且无重复记录。',
  },
  {
    id: 'linux-06',
    level: 3,
    title: '归档时段查询延迟陡增',
    report:
      '八核主机的平均负载从 2 升到 20。查询服务与可暂停的夜间归档任务共用 vdb，平时该盘读延迟约 3 毫秒。当前查询请求大量超时。',
    probes: [
      ['检查平均负载', 'cat /proc/loadavg', '20.41 16.21 7.42 2/621 13871'],
      [
        '抽样 CPU 和换页',
        "vmstat 1 3 | awk 'NR>1 {print $1,$2,$7,$8,$13,$14,$15,$16}'",
        'r b si so us sy id wa\n1 1 0 0 11 5 82 2\n1 20 0 0 6 3 30 61\n2 19 0 0 7 3 31 59',
      ],
      [
        '统计阻塞进程',
        'ps -eo state,comm | awk \'$1=="D"\' | sort | uniq -c',
        '     12 D archive\n      8 D query',
      ],
      [
        '采样设备读延迟',
        "iostat -dx -y vdb 1 1 | awk '/^Device|^vdb/ {print $1,$2,$6}'",
        'Device r/s r_await\nvdb 102.00 182.20',
      ],
    ],
    causes: [
      [
        '共享磁盘读延迟升高，进程在等 I/O',
        '读请求平均耗时从约 3 ms 升到 182 ms，多数阻塞进程处于 D 状态。Linux 平均负载也会计入这类等待。',
      ],
      [
        '计算任务把八个 CPU 核心全部占满',
        '最近两次采样的 us 与 sy 合计只有约 10%，运行队列 r 只有 1 到 2，阻塞队列 b 却接近 20。',
      ],
      ['系统持续大量换页拖慢两项业务', '两个采样区间的 si 和 so 均为 0，没有持续换入换出的证据。'],
      ['归档任务留下大量僵尸进程', '统计命令只选了 D 状态，表示不可中断睡眠。僵尸进程的状态码是 Z。'],
    ],
    actions: [
      [
        '给归档任务限速，观察共享盘与查询',
        '先降低非关键任务的读并发，比较前后延迟。如果仍然异常，继续检查存储端和其他读负载。',
      ],
      ['增加查询并发以缩短业务排队时间', '更多并行读请求可能让已经变慢的共享盘排队更严重。'],
      ['增加计算核心并保持原归档速率', '当前有计算余量，增加核心没有直接缓解共享盘的等待。'],
    ],
    verify:
      '连续运行 iostat -dx vdb 1，观察 r_await 是否回落至基线附近，同时确认 vmstat 的 b 下降、查询超时率恢复。',
  },
  {
    id: 'shell-01',
    level: 1,
    title: '日报手动能跑，定时却失败',
    report:
      '同一账号在终端执行 /opt/jobs/daily.sh 可以正常生成日报。迁移到新主机后，每天早上 7 点都收不到报表，任务输出写在 daily.log。',
    probes: [
      [
        '检查定时配置',
        'crontab -l',
        'PATH=/usr/bin:/bin\n0 7 * * * /opt/jobs/daily.sh >> /var/log/daily.log 2>&1',
      ],
      [
        '查看任务输出',
        'tail -n 2 /var/log/daily.log',
        '07:00 starting report\n/opt/jobs/daily.sh: line 3: reportctl: command not found',
      ],
      [
        '阅读日报脚本',
        'head -n 3 /opt/jobs/daily.sh',
        '#!/bin/bash\necho "$(date +%H:%M) starting report"\nreportctl export --daily',
      ],
      ['定位交互终端中的命令', 'command -v reportctl', '/opt/reports/bin/reportctl'],
    ],
    causes: [
      [
        '定时环境的 PATH 缺少工具目录',
        'cron 显式设置了 PATH，只有 /usr/bin 与 /bin。交互终端找到的工具位于 /opt/reports/bin。',
      ],
      ['定时表达式把任务设在了晚上', '0 7 * * * 表示每天 07:00，日志也记录了 07:00 的启动信息。'],
      ['脚本本身没有执行权限', '定时任务已执行到脚本第 3 行，说明脚本成功启动了。'],
      ['报表程序不支持 --daily 参数', 'Shell 尚未找到 reportctl，可执行程序还没有机会校验参数。'],
    ],
    actions: [
      [
        '用绝对路径调用报表工具',
        '改用 /opt/reports/bin/reportctl，也可以在任务中显式设置包含该目录的 PATH。',
      ],
      ['把报表工具路径仅写进交互式别名', '非交互脚本通常不会加载这些别名，且 cron 明确指定了查找路径。'],
      ['把任务时间往后推迟十分钟', '工具路径不会随时间改变，错峰运行无法解决命令查找失败。'],
    ],
    verify:
      '以任务账号执行 test -x /opt/reports/bin/reportctl 并检查退出码为 0。确认下一次定时运行生成当天日报。',
  },
  {
    id: 'shell-02',
    level: 1,
    title: '部分新报表无法生成校验值',
    report:
      '发布流程逐个计算报表的 SHA-256。上传程序确认文件已写入，同目录的 Daily.csv 每次都成功，North Zone.csv 却总是失败。',
    probes: [
      ['查看脚本调用', 'tail -n 3 /opt/jobs/check.sh', '#!/bin/bash\nfile="$1"\nsha256sum $file'],
      [
        '查看失败跟踪',
        'tail -n 4 /var/log/check.trace',
        "+ file='/reports/North Zone.csv'\n+ sha256sum /reports/North Zone.csv\nsha256sum: /reports/North: No such file or directory\nsha256sum: Zone.csv: No such file or directory",
      ],
      ['核实实际文件名', 'ls -1 /reports', 'Daily.csv\nNorth Zone.csv'],
    ],
    causes: [
      [
        '未加引号的变量被拆成了两个参数',
        '赋值时路径完整，调用 sha256sum 时却分别对 /reports/North 和 Zone.csv 报错。空格在未引用的变量展开后触发了分词。',
      ],
      ['上游没有传入完整的绝对路径', '跟踪第一行显示 file 已经包含整个路径，上游传参是完整的。'],
      ['校验工具没有安装到这台主机', '错误信息由 sha256sum 自己打印，同一工具也能处理 Daily.csv。'],
      ['上传程序把文件名中的空格移除了', '目录清单中仍能看到带空格的完整名称 North Zone.csv。'],
    ],
    actions: [
      ['调用时写成 sha256sum -- "$file"', '双引号将展开结果保留为一个参数，-- 用于标记选项结束。'],
      ["调用时写成 sha256sum -- '$file'", '单引号会保留字面量 $file，工具将查找一个叫 $file 的文件。'],
      ['仅保留赋值处的双引号，原样调用', '赋值已经正确，问题发生在后面使用变量的时候。'],
    ],
    verify:
      '用带空格和普通文件名各跑一次。比对 sha256sum -- "/reports/North Zone.csv" 的结果，确认每个文件只输出一条校验值。',
  },
  {
    id: 'shell-03',
    level: 2,
    title: '迁移服务后同步脚本找不到配置',
    report:
      '同步任务改由 systemd 启动后，每次都在请求上游前退出。管理员在 /opt/sync 里手动运行脚本正常。服务必须在指定的工作目录中保留同步断点。',
    probes: [
      [
        '查看启动设置',
        'systemctl cat sync-job | grep -E "^(User|WorkingDirectory|ExecStart)="',
        'User=syncer\nWorkingDirectory=/var/lib/sync\nExecStart=/opt/sync/run.sh',
      ],
      [
        '查看失败信息',
        'journalctl -u sync-job -n 2 -o cat',
        'cwd=/var/lib/sync\nsyncctl: open ./conf/job.yml: No such file or directory',
      ],
      [
        '检查脚本的路径用法',
        'cat /opt/sync/run.sh',
        '#!/bin/bash\necho "cwd=$PWD"\n/usr/bin/syncctl --config ./conf/job.yml --state ./cursor',
      ],
      [
        '核对配置位置',
        'ls -l /opt/sync/conf/job.yml /var/lib/sync/conf/job.yml',
        "ls: cannot access '/var/lib/sync/conf/job.yml': No such file or directory\n-rw-r----- 1 root syncer 392 May 02 09:40 /opt/sync/conf/job.yml",
      ],
    ],
    causes: [
      [
        '相对配置路径基于服务工作目录解析',
        '运行脚本不会自动切换到脚本所在目录。此处 ./conf 指向 /var/lib/sync/conf，配置却部署在 /opt/sync/conf。',
      ],
      [
        '同步工具缺失，启动程序找不到命令',
        'syncctl 已经运行并报告配置文件打不开，脚本也写明了工具的绝对路径。',
      ],
      ['配置文件存在 YAML 语法错误', '错误发生在打开文件时，工具还没有读到可供解析的内容。'],
      ['服务进程没有权限读取脚本', '脚本已经打印了 cwd 并执行同步工具，可见脚本成功读取。'],
    ],
    actions: [
      [
        '配置改用绝对路径，保留原断点位置',
        '把 --config 指向 /opt/sync/conf/job.yml，保留 --state ./cursor 和原工作目录，让任务接着已有断点运行。',
      ],
      [
        '改在脚本目录启动，所有参数保持原样',
        '配置能找到了，但 ./cursor 也会移到 /opt/sync，可能造成丢失断点或重复同步。',
      ],
      [
        '把配置目录放进命令搜索路径 PATH',
        'PATH 用于查找命令，syncctl 不会因此改变 ./conf/job.yml 的解析位置。',
      ],
    ],
    verify:
      '从原服务入口触发一次受控同步。用 journalctl -u sync-job 确认配置加载成功，并核对 /var/lib/sync/cursor 从原断点继续前进。',
  },
  {
    id: 'shell-04',
    level: 2,
    title: '发布包中的巡检脚本无法启动',
    report:
      'Linux 主机刚收到一个跨平台打包的新版本。任务执行器直接启动巡检脚本时提示找不到文件，但部署清单中有该文件，旧版仍能正常启动。',
    probes: [
      [
        '读取执行器日志',
        'tail -n 2 /var/log/runner.log',
        'execve("/opt/health.sh", ...) failed: ENOENT\njob terminated before producing output',
      ],
      [
        '查看文件属性',
        'ls -l /opt/health.sh /bin/bash',
        '-rwxr-xr-x 1 root root 1265648 Apr 15 12:12 /bin/bash\n-rwxr-xr-x 1 root root     286 May 02 10:00 /opt/health.sh',
      ],
      [
        '检查不可见字符',
        'head -n 3 /opt/health.sh | cat -A',
        '#!/bin/bash^M$\nset -eu^M$\ncd /opt/health^M$',
      ],
      [
        '检查文件格式',
        "file -b /opt/health.sh | tr ',' '\\n'",
        'Bourne-Again shell script\n ASCII text executable\n with CRLF line terminators',
      ],
    ],
    causes: [
      [
        '首行的回车被当成了解释器路径的一部分',
        'cat -A 显示 ^M。Linux 按首行定位解释器时，路径末尾带有额外的回车，无法匹配实际的 /bin/bash。',
      ],
      [
        '任务执行器找不到已部署的脚本',
        '执行器使用的绝对路径与 ls、file 检查到的脚本一致。ENOENT 也可能来自解释器查找失败。',
      ],
      ['巡检脚本丢失了执行权限', '脚本权限为 755，各类用户均有执行位。缺少执行权限也通常会报 EACCES。'],
      ['脚本运行到 cd 时目标目录不存在', '执行器在 execve 阶段已经失败，脚本中的 cd 尚未执行。'],
    ],
    actions: [
      [
        '将脚本统一转为 LF 后重新打包',
        '转换整个脚本，并在仓库中为 *.sh 规定 text eol=lf，避免下次发布再引入回车。',
      ],
      ['只把第一行末尾的回车去掉', '首行修复可能让解释器启动，但后续参数和路径仍带回车，脚本依旧可能失败。'],
      ['把 /bin 目录加入执行器的 PATH', '第一行指定了绝对路径，调节 PATH 无法消除路径里的额外字符。'],
    ],
    verify:
      '运行 head -n 3 /opt/health.sh | cat -A，确认行末不再有 ^M。通过原执行器直接运行，检查退出码为 0 且巡检结果完整。',
  },
  {
    id: 'shell-05',
    level: 2,
    title: '备份任务成功却产出残缺文件',
    report:
      '备份流水线报告成功，恢复演练却发现压缩包只有一半记录。监控捕获了数据库连接中断。要解释的是为什么这次故障没能阻止残缺备份上线。',
    probes: [
      [
        '阅读备份步骤',
        'cat /opt/jobs/backup.sh',
        '#!/bin/bash\nset -e\ndbexport | gzip > /backup/today.tmp\nmv /backup/today.tmp /backup/today.gz\necho "published"',
      ],
      [
        '查看运行日志',
        'tail -n 3 /var/log/backup.log',
        'dbexport: connection lost after 52000 rows\npublished\nrunner: exit=0',
      ],
      [
        '核对演练跟踪',
        'cat /var/log/backup-replay.trace',
        'shell=bash  pipefail=off\ndbexport: exit=2  gzip: exit=0\npipeline: exit=0',
      ],
      ['检查压缩数据', 'gzip -t /backup/today.gz && echo "gzip OK"', 'gzip OK'],
    ],
    causes: [
      [
        '管道末端成功掩盖了上游失败',
        'pipefail 关闭时，管道返回最后一个命令的退出码。gzip 把收到的部分数据成功压缩，整个管道返回 0，set -e 没有阻止发布。',
      ],
      [
        '使用 mv 破坏了压缩文件的尾部',
        'gzip 完整性检查通过。上游在 52000 行时就中断了，数据在压缩前已不完整。',
      ],
      ['脚本缺少遇错即停的 set -e', '脚本第 2 行已经启用了 set -e，但它看到的整条管道状态为成功。'],
      ['数据库导出工具遇到断连仍返回成功', '演练显示 dbexport 的退出码是 2，工具已经明确报告错误。'],
    ],
    actions: [
      [
        '开启 pipefail，整条管道成功后再发布',
        'Bash 中可用 set -eo pipefail，保留临时文件和成功后的替换步骤。先隔离残缺备份，检查上游连接后补跑。',
      ],
      ['仅在移动文件前增加 gzip -t 检查', '压缩格式完整不能证明导出记录齐全，这个残缺样本就通过了 gzip -t。'],
      ['只在脚本最末尾记录上一条退出码', '到脚本末尾时管道状态已被覆盖，残缺备份也早已发布。'],
    ],
    verify:
      '在演练环境让导出程序中途以非零状态结束，确认脚本失败且旧备份未被覆盖。正常补跑后做一次恢复并核对记录数。',
  },
  {
    id: 'shell-06',
    level: 3,
    title: '巡检脚本读到异常却上报零条',
    report:
      'Bash 脚本逐行读取失败节点名单，循环日志可以看到每台异常主机。汇总却始终为零，导致通知没有发出。现场已保留一次演练的进程跟踪。',
    probes: [
      [
        '阅读计数逻辑',
        'cat /opt/jobs/count.sh',
        '#!/bin/bash\ncount=0\ncat /run/failed | while IFS= read -r host; do\n  count=$((count + 1)); echo "$host $count"\ndone\necho "total=$count"',
      ],
      ['查看待处理名单', 'cat -A /run/failed', 'web-01$\nweb-02$\nweb-04$'],
      ['查看本次输出', 'tail -n 4 /var/log/count.log', 'web-01 1\nweb-02 2\nweb-04 3\ntotal=0'],
      [
        '比对执行进程',
        'cat /var/log/count-replay.trace',
        'lastpipe off\nbefore loop: BASHPID=4210 count=0\ninside loop: BASHPID=4212 count=3\nafter loop:  BASHPID=4210 count=0',
      ],
    ],
    causes: [
      [
        '管道里的循环在子 Shell 中修改了计数',
        'lastpipe 关闭，循环进程为 4212，汇总进程为 4210。子进程内的修改不会回写父 Shell，因此循环外仍为初值。',
      ],
      ['名单最后一行缺少换行导致整个循环跳过', 'cat -A 显示每行都有结束符，运行日志也确实打印了三个主机名。'],
      ['Bash 把计数表达式当成字符串拼接', '循环内依次得到 1、2、3，说明算术运算已经生效。'],
      ['汇总时错误地打印了固定字符串', '汇总行用双引号展开 $count，跟踪也证实该进程此时变量值确实为 0。'],
    ],
    actions: [
      [
        '移除管道，用 done < /run/failed 读入名单',
        '让 while 直接通过输入重定向读文件，循环和后续汇总就在同一个 Shell 内执行。',
      ],
      ['在循环开始前执行 export count', '导出变量只能让后代进程继承初始值，无法把子进程改动同步回父进程。'],
      ['启用 pipefail，保持现有循环结构', 'pipefail 影响管道的返回状态，并不改变变量的作用范围。'],
    ],
    verify:
      '分别用三行、单行和空名单运行脚本，确认 total 依次为 3、1、0，并在演练环境核实有异常时会触发通知。',
  },
]
