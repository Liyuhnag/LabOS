import type { MixedIncident } from './model'

export const mixedHosts: MixedIncident[] = [
  {
    id: 'mixed-02',
    level: 1,
    title: '图片站内存告急，访问却很流畅',
    report:
      '凌晨图片站 img-02 连续收到主机内存告警。值班同事建议立即扩容，请结合最近一轮预热和告警记录，判断主机是否真的缺内存。',
    probes: [
      [
        '内存与延迟',
        'metrics img-02 memory 15m',
        'time   free_MiB  available_MiB  p95_ms\n03:00      9216          10112      42\n03:05      4096          10096      40\n03:10       640          10064      41\n03:15       320          10048      39',
        '监控',
      ],
      [
        '核对内存',
        "grep -E '^(MemTotal|MemFree|MemAvailable|Cached|Shmem):' /proc/meminfo",
        'MemTotal:       16777216 kB\nMemFree:          327680 kB\nMemAvailable:   10289152 kB\nCached:         10354688 kB\nShmem:             32768 kB',
        'Linux',
      ],
      [
        '检查预热',
        'tail -n 3 /var/log/image-warm.log',
        '03:00:05 start mode=read-only root=/srv/photos\n03:09:59 files_read=8576 MiB_read=8576\n03:14:59 done MiB_read=8896 errors=0',
        '日志',
      ],
      [
        '核对告警',
        'tail -n 3 /var/log/alert-eval.log',
        '03:10:00 img-02 HostLowMemory threshold=free/total<0.05\n03:10:00 img-02 value=0.0391 state=firing\n03:15:00 img-02 value=0.0195 state=firing',
        '日志',
      ],
    ],
    signal: {
      question: '15 分钟内，哪种变化最明显？',
      choices: [
        [
          '空闲内存骤降，可用内存基本稳定',
          'free 减少了 8896 MiB，available 只减少 64 MiB，P95 仍在 40 毫秒上下。',
        ],
        [
          '可用内存和空闲内存一起降到 1 GiB 以下',
          '最后一行的 320 MiB 属于 free 列，available 仍有 10048 MiB。',
        ],
        ['空闲内存逐渐减少，访问延迟持续升高', '四个采样点的 P95 在 39 到 42 毫秒之间波动，没有持续升高。'],
      ],
    },
    causes: [
      [
        '预热增加文件缓存，告警只看空闲内存',
        '预热读取约 8.7 GiB 文件，时间与 free 下降吻合。Cached 约 9.9 GiB，Shmem 仅 32 MiB。告警按 free 计算只剩 1.95%，而内核估计无需换页仍可分配约 61% 的总内存。',
      ],
      ['应用内存泄漏已耗尽可分配空间', 'MemAvailable 仍有 10048 MiB，本轮告警不能证明主机已耗尽可分配内存。'],
      ['共享内存突然占用了近 9 GiB', 'Shmem 仅为 32768 kB，无法解释这么大的变化。'],
      [
        '采集器把可用内存错误换算成了 MiB',
        '内核的 MemAvailable 除以 1024 正好是 10048 MiB，与监控末行一致。',
      ],
    ],
    actions: [
      [
        '用可用内存占比评估压力，回放告警规则',
        '保留 free 供观察。将容量告警改为 MemAvailable / MemTotal 持续低于业务阈值，再用正常预热和真实低内存样本检验。',
      ],
      [
        '每次预热结束都主动清掉文件缓存',
        '这样会丢掉刚预热的热点数据，后续请求需要重新读盘，告警口径也没有改变。',
      ],
      ['把原告警的触发时间延长到半小时', '文件缓存可以长期保留，只延长时间仍会把低 free 当成内存压力。'],
    ],
    verify:
      '回放本次采样，末点 available 占比约 61.3%，预热不应告警。再回放占比连续低于所设阈值的样本，确认持续时间满足后仍会通知。',
  },
  {
    id: 'mixed-03',
    level: 2,
    title: '排行榜接口每隔五分钟 CPU 飙升',
    report:
      '四核主机 rank-03 同时负责查询和生成全量榜单。最近查询间歇性变慢。业务允许跳过重复刷新，但相邻两次成功发布的间隔不得超过十五分钟。',
    probes: [
      [
        '峰值与流量',
        'metrics rank-03 cpu 15m',
        'time      cpu_pct  qps  p95_ms\n12:09:30       53  802      46\n12:10:30       97  797     322\n12:14:30       54  805      45\n12:15:30       98  801     337',
        '监控',
      ],
      [
        '进程采样',
        "LC_ALL=C S_TIME_FORMAT=ISO pidstat -u -C rankgen 1 1 | grep '^[0-9]'",
        '12:15:29 UID   PID   %usr %system %guest %wait   %CPU CPU Command\n12:15:30 998  8301 181.00    4.00   0.00  1.00 185.00   2 rankgen\n12:15:30 998  8420 184.00    3.00   0.00  1.00 187.00   1 rankgen',
        'Linux',
      ],
      [
        '核对调度',
        "grep 'CMD .*rankgen' /var/log/cron | tail -n 3",
        'Dec 13 12:05:00 rank-03 CRON[8188]: (rank) CMD (/opt/rankgen)\nDec 13 12:10:00 rank-03 CRON[8300]: (rank) CMD (/opt/rankgen)\nDec 13 12:15:00 rank-03 CRON[8419]: (rank) CMD (/opt/rankgen)',
        '日志',
      ],
      [
        '比对批次',
        'tail -n 5 /var/log/rankgen.log',
        '12:05:00 start batch=121 pid=8189 workers=2\n12:10:00 start batch=122 pid=8301 workers=2\n12:11:00 done  batch=121 duration=360s\n12:15:00 start batch=123 pid=8420 workers=2\n12:15:30 progress batch=122 completed=92%',
        '日志',
      ],
    ],
    signal: {
      question: '两次延迟峰值有什么共同点？',
      choices: [
        [
          'CPU 接近满载，查询量仍在每秒 800 次左右',
          '12:10:30 和 12:15:30 的 CPU 均超过 95%，两次 QPS 分别为 797 和 801。',
        ],
        ['查询量接近平时两倍，CPU 只略微升高', 'QPS 只在 797 到 805 之间变化，明显升高的是 CPU 和 P95。'],
        ['第一次升高后 CPU 始终没有恢复', '12:14:30 的 CPU 回落至 54%，P95 也恢复到 45 毫秒。'],
      ],
    },
    causes: [
      [
        '上一批尚未完成，下一批已开始计算',
        '调度间隔 300 秒，单次约 360 秒。12:15:30 的两个 PID 分属 122、123 批，合计使用约 3.72 个核。四核主机留给查询的算力很少，正好对应延迟峰值。',
      ],
      [
        '单个批次临时将线程数从二调到四',
        '两个不同批次的启动日志都记录了 workers=2。采样中的两个 PID 各占用接近两个核。',
      ],
      [
        '榜单生成失败后立即重试同一个批次',
        '两次启动分别是 122 和 123 批，间隔与 cron 触发时间一致，前一批仍在推进。',
      ],
      [
        '查询流量周期性翻倍，挤占后台任务',
        '峰值期间 QPS 基本稳定，两个 rankgen 进程已能解释主机大部分 CPU 用量。',
      ],
    ],
    actions: [
      [
        '让同机生成任务互斥，记录跳过的刷新',
        '给所有启动入口使用同一个可写的本地锁文件，例如 flock -n /run/rank/job.lock /opt/rankgen。上一轮运行时跳过本次，记录锁冲突并监控榜单时效。',
      ],
      ['把生成任务改成每三分钟启动一次', '单次仍需六分钟，更短的间隔会使两轮计算更长时间同时运行。'],
      [
        '用阻塞锁排队，保证每次触发都执行',
        '每五分钟到达一批，每六分钟才能完成一批。等待队列会持续增长，最终违背时效要求。',
      ],
    ],
    verify:
      '连续观察至少四次调度，确认同时最多一个 rankgen，峰值时查询 P95 回到 60 毫秒以内，榜单最近一次成功发布时间距今不超过 15 分钟。',
  },
  {
    id: 'mixed-07',
    level: 3,
    title: '单台搜索虚拟机延迟骤增',
    report:
      '搜索服务由两台同规格的虚拟机承载。只有 search-a 超时，search-b 的 P99 仍低于 80 毫秒。备用实例已通过全量压测，平台提供只读迁移记录。看板将 100% 减去 idle 记为非空闲占比。',
    probes: [
      [
        '延迟与占用',
        'metrics search-a cpu 15m',
        'time   qps  p99_ms  nonidle_pct  user_pct\n16:00  401      65           41        35\n16:05  398      69           42        36\n16:10  400     511           97        36\n16:15  402     538           98        37',
        '监控',
      ],
      [
        '拆分时间',
        `LC_ALL=C S_TIME_FORMAT=ISO mpstat 1 2 | awk '$1~/^[0-9]/{print $1,$2,$3,$5,$6,$9,$12}'`,
        '16:14:58 CPU %usr %sys %iowait %steal %idle\n16:14:59 all 36.00 4.00 1.00 56.00 3.00\n16:15:00 all 37.00 4.00 1.00 56.00 2.00',
        'Linux',
      ],
      [
        '核对配额',
        'cd /sys/fs/cgroup/system.slice/search.service && cat cpu.max && grep throttl cpu.stat',
        'max 100000\nnr_throttled 0\nthrottled_usec 0',
        'Linux',
      ],
      [
        '迁移记录',
        'tail -n 3 /var/log/platform/placement.log',
        '16:08:42 search-a migrate from=hv-04 to=hv-09\n16:09:07 search-a migrated host=hv-09 status=ok\n16:09:07 search-b unchanged host=hv-04',
        '日志',
      ],
    ],
    signal: {
      question: '16:05 到 16:15 的数据说明什么？',
      choices: [
        [
          '非空闲占比多出 56 个百分点，用户态仅多出 1 个百分点',
          '非空闲从 42% 到 98%，用户态从 36% 到 37%。要继续查其他 CPU 时间分项。',
        ],
        ['用户态计算增加了 56 个百分点', '98% 包括所有非 idle 时间，用户态只占 37%，两列不能互换。'],
        ['请求量接近翻倍，延迟随流量上升', 'QPS 从 398 到 402，仅增加约 1%，P99 却从 69 毫秒升至 538 毫秒。'],
      ],
    },
    causes: [
      [
        '迁移后虚拟 CPU 等待宿主机调度的时间增加',
        '迁到 hv-09 后只有 search-a 变慢。mpstat 的 %steal 达 56%，说明虚拟 CPU 被迫等待。它能解释非空闲占比与用户态的差距，具体争用来源还要查宿主机。',
      ],
      ['搜索代码在用户态持续占满所有核', '用户态占比保持在 35% 到 37%，新增的非空闲时间主要落在 %steal。'],
      [
        '搜索服务自身的 CPU 配额耗尽',
        '该服务的 cpu.max 为 max，限流次数和限流时长都为 0，缺少服务自身被配额限流的证据。',
      ],
      ['虚拟机的大部分 CPU 时间计入了磁盘等待', '两次采样中的 %iowait 都是 1%，远低于 %steal 的 56%。'],
    ],
    actions: [
      [
        '逐步把流量切向健康实例，并请平台核查迁移目标',
        '利用已验证的备用容量，分步降低 search-a 权重，观察 search-b 的 P99 和错误率。附迁移时间、实例名和 %steal 样本，请平台核查 hv-09 的调度争用并安排迁移。',
      ],
      ['增加 search-a 的应用工作线程', '更多可运行线程不能保证获得更多宿主机 CPU 时间，反而可能增加排队。'],
      [
        '只提高搜索服务的 cgroup CPU 上限',
        '服务本身没有设定 CPU 带宽上限，修改该参数无法解决虚拟 CPU 的调度等待。',
      ],
    ],
    verify:
      '先确认切流后全站 P99 低于 80 毫秒。平台处理后给 search-a 逐步恢复流量，连续 10 分钟观察 %steal 低于 2%，并在约 400 QPS 下复核 P99 低于 80 毫秒。',
  },
]
