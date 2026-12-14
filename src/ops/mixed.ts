import type { MixedIncident } from './model'
import { mixedHosts } from './mixedHosts'
import { mixedServices } from './mixedServices'

export const mixed: MixedIncident[] = [
  {
    id: 'mixed-01',
    level: 1,
    title: '订单节点 CPU 激增，接口响应变慢',
    report:
      '10:15，八核主机 api-02 的订单接口 P95 延迟持续超过 500 毫秒。它还承担两项后台任务，都支持暂停和断点续跑。你要先查清谁在消耗 CPU。',
    probes: [
      [
        '资源与延迟',
        'metrics api-02 cpu 15m',
        'time   usr%  sys%  iowait%  idle%   qps  p95_ms\n10:00    16     4        1     79   418      82\n10:05    91     4        1      4   423     553\n10:10    93     4        1      2   419     640\n10:15    94     4        1      1   421     687',
        '监控',
      ],
      [
        '进程采样',
        'pidstat -u -C "job-runner|order-api" 1 1',
        '10:15:00  UID   PID  %usr  %system  %guest  %wait    %CPU  CPU  Command\n10:15:01 1001  1930 48.00    12.00    0.00   4.00   60.00    5  order-api\n10:15:01 1002  7312  2.00     1.00    0.00   0.00    3.00    2  job-runner\n10:15:01 1002  7342 700.00   11.00    0.00   0.00  711.00    3  job-runner',
        'Linux',
      ],
      [
        '任务运行时间',
        'ps -eo pid,etime,pcpu,nlwp,comm --sort=-pcpu | head -n 4',
        '  PID     ELAPSED %CPU NLWP COMMAND\n 7342       10:30 698.7    9 job-runner\n 1930    02:19:00  58.3   14 order-api\n 7312       15:40   3.2    2 job-runner',
        'Linux',
      ],
      [
        '任务日志',
        'tail -n 4 /var/log/jobs.log',
        '09:59:20 pid=7312 job=receipts mode=incremental start\n10:04:30 pid=7342 job=search-index mode=full workers=8 start\n10:14:55 pid=7312 job=receipts waiting_for_input\n10:14:59 pid=7342 job=search-index checkpoint=57%',
        '日志',
      ],
    ],
    signal: {
      question: '从 10:00 到 10:15，哪项变化和接口变慢最吻合？',
      choices: [
        [
          '用户态 CPU 升高，流量基本不变',
          'usr 从 16% 升到 94%，idle 降至 1%。同期每秒请求数始终在 418 到 423 之间。',
        ],
        ['请求量翻倍，CPU 随流量增长', '增长到 687 的是 P95 延迟，单位为毫秒。QPS 只从 418 变到 421。'],
        ['磁盘等待占了大部分 CPU 时间', 'iowait 一直是 1%，没有出现与延迟同步的高峰。'],
      ],
    },
    causes: [
      [
        '全量搜索索引任务占用了大部分 CPU',
        '在 10:05 的异常采样前，10:04:30 启动的 PID 7342 正在做全量索引。pidstat 的 711% 约等于 7.1 个核，足以挤占这台八核主机上的在线服务。',
      ],
      [
        '增量票据任务一直在做密集计算',
        '两个任务都叫 job-runner，需要按 PID 核对日志。票据任务是 7312，采样仅占 3%，也就是约 0.03 个核。',
      ],
      [
        '订单进程自身耗尽八个核',
        'order-api 占用约 0.6 个核。主机级百分比与按单核计的进程百分比不能直接比较。',
      ],
      [
        '订单流量暴涨挤占了后台任务',
        '入口 QPS 没有明显抬升，主要 CPU 消耗来自后台进程，时间也与新任务启动一致。',
      ],
    ],
    actions: [
      [
        '在检查点暂停全量索引，降低并发后续跑',
        '通过作业调度器暂停 search-index，先观察接口恢复情况，再将并发从 8 降至 2 试跑，后续可错峰或隔离计算资源。',
      ],
      ['优先停掉增量票据任务', '暂停 7312 释放的 CPU 不到一个核的十分之一，会延误票据处理。'],
      ['在同一台主机上增加订单进程数', '可用 CPU 已很少，新增进程仍会和全量任务争用同一批核。'],
    ],
    verify:
      '再查 metrics api-02 cpu 15m，确认同等流量下 P95 连续 5 分钟低于 150 毫秒、idle 回升到 20% 以上。低并发续跑后再查一次，并确认索引进度超过 57%。',
  },
  ...mixedHosts,
  ...mixedServices,
  {
    id: 'mixed-08',
    level: 3,
    title: '库存代理 CPU 突增，下游请求暴涨',
    report:
      '16:45，四核主机 stock-01 的库存代理告警。每个用户请求正常只查一次库存。平台刚对两个只读接口做了灰度，允许在下游限流时短暂返回缓存。',
    probes: [
      [
        '请求与负载',
        'metrics stock-01 requests 15m',
        'time   in_qps  out_qps  http429/s  cpu%  p95_ms\n16:30     302      303          0    29      54\n16:35     300      305          2    31      57\n16:40     298     1490       1210    92     821\n16:45     301     1505       1228    97     912',
        '监控',
      ],
      [
        '进程负载',
        'ps -C stock-proxy -o pid,etime,pcpu,args',
        '  PID     ELAPSED %CPU COMMAND\n 4201       06:10 320.2 stock-proxy --route=/detail --release=r18\n 4202       06:10  28.9 stock-proxy --route=/list --release=r18',
        'Linux',
      ],
      [
        '进程采样',
        'pidstat -u -l -C stock-proxy 1 1',
        '16:45:00  UID   PID   %usr %system %guest %wait   %CPU CPU Command\n16:45:01 1001  4201 310.00   32.00   0.00  3.00 342.00   3 stock-proxy --route=/detail --release=r18\n16:45:01 1001  4202  22.00    5.00   0.00  0.00  27.00   1 stock-proxy --route=/list --release=r18',
        'Linux',
      ],
      [
        '请求追踪',
        'tail -n 5 /var/log/stock/outbound.log',
        '16:44:50.010 pid=4201 rid=ac17 attempt=1 status=429 Retry-After=2\n16:44:50.018 pid=4201 rid=ac17 attempt=2 status=429 Retry-After=2\n16:44:50.026 pid=4201 rid=ac17 attempt=3 status=429 Retry-After=2\n16:44:50.034 pid=4201 rid=ac17 attempt=4 status=429 Retry-After=2\n16:44:50.047 pid=4202 rid=bb38 attempt=1 status=200',
        '日志',
      ],
    ],
    signal: {
      question: '16:45 平均每个入口请求触发了多少次下游调用？',
      choices: [
        ['约 5 次，入口流量基本稳定', '用同一时间的 out_qps 除以 in_qps，1505 ÷ 301 = 5，正常窗口约为 1。'],
        ['约 4 次，调用量与 429 次数相等', '1228 只统计收到 429 的调用，还要计入其他响应。'],
        [
          '约 0.2 次，大部分请求在本地命中',
          '301 ÷ 1505 算的是反向比例。这里要按每个入口请求计算下游调用数。',
        ],
      ],
    },
    causes: [
      [
        '详情路由收到 429 后立即重复调用',
        '监控显示出口调用放大了 5 倍。高耗进程 4201 负责详情路由，同一请求 ac17 每隔约 8 毫秒就再次尝试，远短于下游建议的 2 秒。',
      ],
      [
        '列表路由每次都并行查询五个分区',
        '列表路由对应 PID 4202。样本显示它首次调用成功，高耗进程的同一请求却在持续增加 attempt。',
      ],
      [
        '用户访问突然增多，两个接口一起过载',
        '入口一直约 300 QPS，增长的是出口调用，两个代理进程消耗的 CPU 也相差很大。',
      ],
      [
        '详情接口的单次计算变慢，出口调用量没变',
        '详情路由的 CPU 确实高，但仅凭单次计算变慢解释不了同一个请求反复调用和成倍增加的出口流量。',
      ],
    ],
    actions: [
      [
        '限制详情路由重试，限流时短暂读缓存',
        '先关闭密集重试并按约定降级。后续重试要遵守 Retry-After，设置次数和总时限，超出请求预算时直接返回允许的缓存。',
      ],
      ['给两个代理增加 CPU，保留重试策略', '提高本地吞吐可能把更多重复调用送往已限流的下游。'],
      [
        '增加每个请求的重试次数来争取成功',
        '在限流窗口内密集重试会延长拥堵，还会占用本来可以服务新请求的资源。',
      ],
    ],
    verify:
      '保持入口约 300 QPS，连续 5 分钟检查出口与入口之比回落到 1.1 以下、CPU 低于 50%、P95 低于 100 毫秒。核对取消降级后 429 仍处于低位，缓存时效符合约定。',
  },
]
