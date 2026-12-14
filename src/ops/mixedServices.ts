import type { MixedIncident } from './model'

export const mixedServices: MixedIncident[] = [
  {
    id: 'mixed-04',
    level: 2,
    title: '渲染节点的可用空间持续下降',
    report:
      '14:15，worker-07 发出磁盘告警。这台机器同时运行 renderer 和镜像构建任务。渲染结果直接上传到对象存储，其他节点有足够余量接单。',
    probes: [
      [
        '空间趋势',
        'metrics worker-07 storage 15m',
        'TIME   JOBS/s  CPU   DOCKER_FREE  ROOT_FREE\n14:00      41   32%       37 GiB     58 GiB\n14:05      40   33%       37 GiB     58 GiB\n14:10      41   35%       22 GiB     58 GiB\n14:15      40   34%        7 GiB     58 GiB',
        '监控',
      ],
      [
        '核对挂载点',
        'df -h / /var/lib/docker',
        'Filesystem  Size  Used  Avail Use% Mounted on\n/dev/vda1    80G   22G    58G  28% /\n/dev/vdb1   100G   93G     7G  93% /var/lib/docker',
        'Linux',
      ],
      [
        '查日志配置',
        "docker inspect -f '{{json .HostConfig.LogConfig}}' renderer",
        '{"Type":"json-file","Config":{}}',
        'Docker',
      ],
      [
        '取两次大小',
        `p=$(docker inspect -f '{{.LogPath}}' renderer) && stat -c '%s' "$p" && sleep 10 && stat -c '%s' "$p"`,
        '32749125632\n33285996544',
        'Linux',
      ],
    ],
    signal: {
      question: '按最近十分钟的平均速度，哪块盘最先面临写满风险？',
      choices: [
        [
          'Docker 盘，约两分多钟',
          '十分钟可用空间减少 30 GiB，平均每分钟消耗 3 GiB。剩余 7 GiB 大约能用 2 分 20 秒。',
        ],
        ['Docker 盘，约七分多钟', '七分钟的估算采用了每分钟 1 GiB，低估了最近两个采样间隔的消耗速度。'],
        ['根分区，约十九分钟', '连续四次采样中根分区都剩余 58 GiB。每分钟 3 GiB 的消耗发生在 Docker 盘。'],
      ],
    },
    causes: [
      [
        '渲染容器的日志高速增长，且未限制大小',
        '两次文件大小相差 536870912 字节，十秒增长 512 MiB，折合每分钟 3 GiB，吻合独立盘的下降速度。json-file 没有设置 max-size。',
      ],
      [
        '渲染请求翻倍导致临时素材大量积压',
        '监控显示每秒接单量稳定在 40 左右，仅日志增长就足以解释空间消耗。',
      ],
      [
        '镜像构建缓存是当前新增占用的主要来源',
        '构建缓存可能占据部分历史空间，但 renderer 的日志实测增速已经与当前整盘净增速一致。',
      ],
      [
        '根分区的系统日志占用了 Docker 的空间',
        'df 显示根分区和 Docker 目录分别挂载在 vda1 与 vdb1 上，根分区余量稳定。',
      ],
    ],
    actions: [
      [
        '转移新任务，降低日志量并配置轮转后重建容器',
        '先让其他节点接单，调低输出量并确认在途任务已完成。按保留策略导出所需日志，在服务定义中为 json-file 设置 max-size 和 max-file，替换旧容器并核对空间回收。',
      ],
      [
        '只修改守护进程默认日志配置并重启原容器',
        '新默认值不会自动写入已有容器，重启原容器仍会沿用原日志配置。',
      ],
      [
        '先清理根分区的软件包缓存再继续接单',
        '这只能增加根分区余量，Docker 盘仍按每分钟约 3 GiB 的速度消耗。',
      ],
    ],
    verify:
      '用 docker inspect 核对新容器的轮转参数，确认 df -h /var/lib/docker 可用空间回升。逐步恢复每秒约 40 个任务，观察十分钟，空间不再持续下降且渲染任务成功。',
  },
  {
    id: 'mixed-05',
    level: 2,
    title: '网关流量平稳却间歇返回 502',
    report:
      '10:15，只有 edge-02 的订单查询出现 502。网关使用 Go 标准库反向代理，其他实例能接管流量。请先判断故障发生在哪一层，再选择止损方式。',
    probes: [
      [
        '网关趋势',
        'metrics edge-02 proxy 15m',
        'TIME    REQ/s   HTTP_502   PROXY_FDS   CPU\n10:00     605      0.0%         514   25%\n10:05     610      0.0%         756   24%\n10:10     603      0.0%        1002   26%\n10:15     606      8.7%        1024   24%',
        '监控',
      ],
      [
        '查代理报错',
        'journalctl -u edge -n 2 --no-pager',
        'May 12 10:14:56 edge-02 edge[5830]: http: proxy error: dial tcp 10.2.1.8:8080: socket: too many open files\nMay 12 10:14:59 edge-02 edge[5830]: http: proxy error: dial tcp 10.2.1.9:8080: socket: too many open files',
        '日志',
      ],
      [
        '查进程额度',
        "grep 'Max open files' /proc/5830/limits && ls -1 /proc/5830/fd | wc -l",
        'Max open files            1024       1024       files\n1024',
        'Linux',
      ],
      ['查全机额度', 'cat /proc/sys/fs/file-nr', '16384   0   1048576', 'Linux'],
    ],
    signal: {
      question: '在首次采到 502 之前，哪个指标持续偏离起点？',
      choices: [
        [
          '代理进程打开的描述符数接近翻倍',
          '10:00 至 10:10，描述符从 514 增到 1002，期间三个采样点的 502 比例均为零。',
        ],
        ['代理每秒接收的请求数接近翻倍', '接收速率一直在每秒 603 到 610 个请求之间，波动不到 2%。'],
        ['节点 CPU 使用率持续升至饱和', 'CPU 在 24% 到 26% 之间波动，最后一次采样仍为 24%。'],
      ],
    },
    causes: [
      [
        '网关进程触及描述符上限，无法新建上游套接字',
        '日志中 PID 5830 在创建 socket 时失败，进程已用 1024 个描述符，正好达到软上限。监控也显示出错时用量触顶。仅凭这些证据还不能断定存在连接泄漏。',
      ],
      [
        '整台主机的文件句柄总量达到内核上限',
        'file-nr 第一列为已分配句柄数 16384，第三列上限为 1048576。全机仍有余量，进程却已到上限。',
      ],
      [
        '两个上游同时主动拒绝了网关连接',
        '两条日志都指向本地 socket 创建失败，尚未向上游发起连接，无法归因于远端拒绝。',
      ],
      ['上游处理过慢，网关等待响应超时', '本次错误发生在请求发送之前。日志中没有等待响应头超时的证据。'],
    ],
    actions: [
      [
        '摘流并保留描述符样本，检查持有者后恢复实例',
        '先把新流量切到健康实例。记录 /proc/5830/fd 的目标与连接状态，区分异常持有和合理并发。待在途请求结束后恢复进程，按排查结果修复连接回收或调整服务额度。',
      ],
      ['只提高主机全局的文件句柄上限', '主机额度充足。增加全局上限不会改变 PID 5830 的进程级上限。'],
      [
        '扩大网关对上游的并发连接池',
        '新建连接需要额外的描述符。在已有用量触顶时扩大连接池无法解决套接字创建失败。',
      ],
    ],
    verify:
      '逐步将 edge-02 恢复到每秒约 600 个请求，持续观察至少 15 分钟。502 比例应回落到 0.1% 以下，描述符数停止单调增长并留有余量，日志不再出现相同报错。',
  },
  {
    id: 'mixed-06',
    level: 3,
    title: '同节点灰度实例的报价延迟激增',
    report:
      '报价服务在 16:05 调整灰度资源配置。两个单容器 Pod 使用相同镜像，接收等量同类请求。K8s 命令查询 shop 命名空间，Linux 命令在灰度容器内运行，环境使用 cgroup v2。',
    probes: [
      [
        '对比延迟',
        'metrics quote latency 15m',
        'TIME   QPS/Pod  BLUE_P99  GRAY_P99  NODE_IDLE  GRAY_CPU\n16:00      180     82 ms     84 ms        73%     420m\n16:05      180     81 ms     86 ms        72%     425m\n16:10      180     83 ms    391 ms        75%     249m\n16:15      180     84 ms    426 ms        74%     250m',
        '监控',
      ],
      [
        '查资源上限',
        "kubectl -n shop get pod quote-blue-0 quote-gray-0 -o custom-columns='NAME:.metadata.name,NODE:.spec.nodeName,CPU_LIMIT:.spec.containers[0].resources.limits.cpu'",
        'NAME           NODE     CPU_LIMIT\nquote-blue-0   node-4   1\nquote-gray-0   node-4   250m',
        'K8s',
      ],
      ['查内核配额', 'cat /sys/fs/cgroup/cpu.max', '25000 100000', 'Linux'],
      [
        '两次采样',
        `cd /sys/fs/cgroup && grep '^nr_' cpu.stat && sleep 10 && grep '^nr_' cpu.stat`,
        'nr_periods 5900\nnr_throttled 4625\nnr_bursts 0\nnr_periods 6000\nnr_throttled 4709\nnr_bursts 0',
        'Linux',
      ],
    ],
    signal: {
      question: '对比 16:00 与 16:15，哪项最能缩小排查范围？',
      choices: [
        [
          '灰度 P99 约增至五倍，CPU 用量却下降',
          '灰度 P99 从 84 ms 升到 426 ms，同时 CPU 从 420m 降到 250m。对照组 P99 仍在 80 ms 左右。',
        ],
        ['两个版本的 P99 都随请求量一起升高', '两组每秒都处理 180 个请求，对照组延迟仅从 82 ms 变为 84 ms。'],
        ['节点空闲率在灰度变慢时降至四分之一', 'NODE_IDLE 在 72% 到 75% 之间。末次采样的 74% 是空闲比例。'],
      ],
    },
    causes: [
      [
        '灰度容器的 CPU 配额不足，频繁受到内核限流',
        '灰度用量贴住 250m 上限。cpu.max 表示每 100 ms 只有 25 ms CPU 时间。十秒内新增 100 个周期，其中 84 个发生限流。84% 是受限周期占比，不能当作损失的 CPU 时间比例。',
      ],
      [
        '节点上的其他任务占满 CPU，两个 Pod 争抢算力',
        '同一节点持续有七成以上 CPU 空闲，对照实例表现稳定。容器自身的配额仍会在节点空闲时生效。',
      ],
      [
        '灰度容器实际拿到了每周期一整核的配额',
        '25000 与 100000 的比值为 0.25，与灰度 Pod 声明的 250m 一致。一核的上限属于对照组。',
      ],
      [
        '限流次数只是历史累计值，当前已经不再限流',
        '第二次采样的 nr_throttled 比第一次多 84，说明本次故障窗口仍在发生限流。',
      ],
    ],
    actions: [
      [
        '暂停灰度并回退限额，按同等流量重新验证',
        '先核对节点余量，通过发布系统把灰度 CPU 上限恢复到已验证的 1 核配置，待新副本就绪再逐步恢复流量，观察同负载下的延迟与限流增量。',
      ],
      [
        '保留原限额，只把灰度 Pod 迁到更空闲的节点',
        '当前节点已有充足空闲 CPU。新节点也会按容器配置执行 250m 的上限。',
      ],
      [
        '只提高 CPU 请求值，保留 250m 上限',
        '请求值影响调度和争用时的权重，无法突破既有上限。超过上限的请求值也无法正常提交。',
      ],
    ],
    verify:
      '确认新灰度容器的 cpu.max 比值为 1。在每秒 180 个请求下持续观察五分钟，灰度 P99 应回到 100 ms 内。重新取两次 cpu.stat，确认受限周期占比低于 5%。',
  },
]
