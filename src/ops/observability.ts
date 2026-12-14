import type { Incident } from './model'

export const observability: Incident[] = [
  {
    id: 'monitor-01',
    level: 1,
    title: '支付接口正常，监控曲线中断',
    report:
      '支付服务升级后，交易仍在成功，Prometheus 却连续五分钟报告采集失败。你在采集机上核对新版本的指标入口。',
    probes: [
      [
        '查看采集错误',
        `curl -s localhost:9090/api/v1/targets | jq -r '.data.activeTargets[] | select(.labels.job=="pay") | .scrapeUrl,.lastError'`,
        'http://pay:8080/metrics\nserver returned HTTP status 404 Not Found',
      ],
      ['查看服务路由', 'curl -s pay:8080/routes', 'GET /health\nGET /internal/metrics\nPOST /orders'],
      [
        '试读指标',
        'curl -s pay:8080/internal/metrics | head -3',
        '# HELP pay_orders_total Completed orders\n# TYPE pay_orders_total counter\npay_orders_total 8291',
      ],
    ],
    causes: [
      [
        '升级后指标路径改变，采集配置仍指向旧路径',
        '旧入口返回 404。同一主机和端口的 /internal/metrics 能返回指标。',
      ],
      ['采集机无法解析支付服务的主机名', '采集机已通过主机名 pay 获取路由和指标，服务也收到了旧路径请求。'],
      ['服务升级后不再输出任何监控指标', '新入口仍然输出 pay_orders_total 计数器。'],
      ['采集超时导致本轮数据没有写入', 'Prometheus 收到了明确的 HTTP 404 响应，没有报告超时。'],
    ],
    actions: [
      [
        '更新 pay 任务的 metrics_path 并校验重载',
        '将路径设为 /internal/metrics。先用 promtool check config 检查配置，再按既有流程重载。',
      ],
      ['延长 pay 任务的 scrape_timeout', '等待更久也不会使旧路由生效。'],
      ['在看板里把空数据统一显示为零', '零交易和缺少观测数据含义不同，填零会掩盖采集故障。'],
    ],
    verify:
      '在 Prometheus 查询 up{job="pay"}，确认连续几个采集周期为 1，再查 pay_orders_total 是否随成功交易增长。',
  },
  {
    id: 'monitor-02',
    level: 1,
    title: '新看板显示搜索流量持续攀升',
    report:
      '搜索服务只有一个实例。新版看板的每秒请求数一路涨到 72 万，网关却一直记录约 100 请求每秒。两边统计同一批请求。',
    probes: [
      [
        '查看看板查询',
        `jq -r '.panels[0].targets[0].expr' search.json`,
        'sum(http_requests_total{job="search"})',
      ],
      [
        '检查指标类型',
        `curl -s search:9100/metrics | grep http_requests_total`,
        '# TYPE http_requests_total counter\nhttp_requests_total 720000',
      ],
      [
        '对照每分钟采样',
        'tail -4 /var/log/search/samples.csv',
        'time,requests_total,gateway_rps\n12:00,708000,100\n12:01,714000,100\n12:02,720000,100',
      ],
    ],
    causes: [
      [
        '面板直接把累计请求数当成每秒速率',
        '计数器每分钟增加 6000，换算为每秒 100。面板直接显示最新的累计值 720000。',
      ],
      ['搜索实例正在经历每秒数十万次请求', '相邻采样值的增量和网关速率一致，真实流量稳定。'],
      ['网关显示分钟总数，面板显示每秒请求数', '网关记录的是 gateway_rps，单位已经是每秒。'],
      ['应用频繁重启导致请求计数反复归零', '这里的连续采样单调递增，没有计数器回落的迹象。'],
    ],
    actions: [
      [
        '先用 rate 求每秒速率，再按服务求和',
        '面板可改为 sum(rate(http_requests_total{job="search"}[5m]))，这样以后增加副本也能分别处理计数器重置。',
      ],
      ['把当前累积值除以固定的 60 秒', '累计值覆盖进程运行以来的全部时间，需要先求时间窗口内的增量。'],
      [
        '把查询改成最近五分钟的增量总和',
        'increase 返回整个窗口的增量。五分钟的总请求数不能直接标成每秒请求数。',
      ],
    ],
    verify:
      '在稳定流量下比较 sum(rate(http_requests_total{job="search"}[5m])) 和网关同期均值，两者应接近 100 次/秒。',
  },
  {
    id: 'monitor-03',
    level: 2,
    title: '队列两次积压却没有触发通知',
    report:
      '队列深度需连续超限 5 分钟才通知。10 点后深度两次超过 1000，累计已经 7 分钟。现在是 10:08 UTC，规则每分钟评估一次。',
    probes: [
      [
        '读取告警条件',
        'cat /etc/prometheus/rules/queue.yml',
        'groups:\n- name: queue\n  rules:\n  - alert: QueueHigh\n    expr: queue_depth > 1000\n    for: 5m',
      ],
      [
        '核对逐分钟样本',
        'tail -4 /var/log/queue/minutes.csv',
        'minute,+0m,+1m,+2m\n10:00,1230,1300,1500\n10:03,900,1420,1530\n10:06,1700,1820,1940',
      ],
      [
        '查询告警状态',
        `curl -s localhost:9090/api/v1/alerts | jq -r '.data.alerts[] | select(.labels.alertname=="QueueHigh") | .state,.activeAt'`,
        'pending\n2026-06-04T10:04:00Z',
      ],
    ],
    causes: [
      [
        '中途恢复过一次，连续超限时间重新计算',
        '10:03 的 900 让条件失效。10:04 重新开始，到 10:08 只持续了 4 分钟，状态为 pending。',
      ],
      ['超过阈值的总时长已经达到通知条件', 'for 要求连续成立，两段积压的时间不能相加。'],
      ['告警已进入 firing，但传递给值班组失败', '当前告警仍在等待阶段，尚未产生该轮 firing 通知。'],
      ['规则文件未加载，Prometheus 没有评估', '告警接口已返回 QueueHigh 的状态和本轮开始时间。'],
    ],
    actions: [
      [
        '保留连续五分钟的规则，同时检查消费进度',
        '规则符合约定。直接排查消费者是否变慢，观察 10:09 的评估结果。',
      ],
      ['立即把 for 设置为零并重载全部规则', '这会让短暂尖峰也触发通知，偏离约定。'],
      ['优先重新配置 Alertmanager 的接收人', '现有证据指向规则仍在等待，修改接收人无法改变评估状态。'],
    ],
    verify:
      '若深度继续高于 1000，10:09 查询 ALERTS{alertname="QueueHigh",alertstate="firing"} 应为 1。排空队列后再确认告警消退。',
  },
  {
    id: 'monitor-04',
    level: 2,
    title: '维护结束后订单组收不到告警',
    report:
      '维护已在 11:00 UTC 结束。11:25 订单组仍收不到持续十五分钟的高延迟告警，同一接收渠道的其他业务能正常收到消息。',
    probes: [
      [
        '核对规则状态',
        `curl -s prom:9090/api/v1/alerts | jq -r '.data.alerts[] | select(.labels.service=="orders") | .labels.alertname,.state'`,
        'OrderSlow\nfiring',
      ],
      [
        '查看投递状态',
        `curl -s am:9093/api/v2/alerts | jq '.[] | select(.labels.alertname=="OrderSlow") | .status.silencedBy,.status.inhibitedBy'`,
        '[\n  "c1967e6a-7c2a-4211-ab30-03d1212b6de4"\n]\n[]',
      ],
      [
        '核对维护窗口',
        `curl -s am:9093/api/v2/silence/c1967e6a-7c2a-4211-ab30-03d1212b6de4 | jq -r '.comment,.endsAt,.status.state'`,
        'orders maintenance\n2026-06-04T12:00:00Z\nactive',
      ],
    ],
    causes: [
      [
        '订单维护静默仍在有效期内',
        '告警的 silencedBy 指向同一个维护记录，计划结束时间比实际结束时间晚了一小时。',
      ],
      ['高延迟告警仍在等待规则生效', 'Prometheus 已将这条告警标为 firing。'],
      ['另一条上游故障告警触发了抑制', 'inhibitedBy 为空，没有关联的抑制源。'],
      ['Prometheus 未把告警传给 Alertmanager', '在 Alertmanager 的告警接口中能找到这条 OrderSlow 记录。'],
    ],
    actions: [
      [
        '确认维护结束后提前结束对应的静默',
        '核实维护单和影响范围，只结束这个 ID 的静默，并尽快跟进订单延迟。',
      ],
      ['一起关闭所有业务的维护静默规则', '其他业务可能还在维护中，全量取消会产生无关告警。'],
      ['重新启动 Prometheus 以刷新投递队列', 'Alertmanager 已经收到告警，重启上游不能移除静默。'],
    ],
    verify:
      '再查 /api/v2/alerts，确认 OrderSlow 的 silencedBy 已空。若告警仍持续，在分组通知周期后核实订单组收到消息。',
  },
  {
    id: 'monitor-05',
    level: 2,
    title: '备份监控整条消失却没报离线',
    report:
      '备份任务只有一台固定采集目标，服务发现列表由发布脚本生成。昨晚发布后该任务的所有曲线消失，离线告警始终没有触发。',
    probes: [
      [
        '对比发现列表',
        'diff -u targets.prev.json targets.json | tail -3',
        '@@ -1 +1 @@\n-[{"targets":["backup:9100"]}]\n+[]',
      ],
      [
        '查询存活序列',
        `curl -sG prom:9090/api/v1/query --data-urlencode 'query=up{job="backup"}' | jq '.data.result'`,
        '[]',
      ],
      [
        '读取离线规则',
        'grep -A2 BackupDown /etc/prometheus/rules/backup.yml',
        '  - alert: BackupDown\n    expr: up{job="backup"} == 0\n    for: 3m',
      ],
      ['核对采集端点', `curl -s -o /dev/null -w '%{http_code}' backup:9100/metrics`, '200'],
    ],
    causes: [
      [
        '发布脚本移除了唯一目标，离线规则漏判序列缺失',
        '发现列表变空，up 查询没有样本。空向量与 0 比较也没有结果，因此规则无法触发。',
      ],
      [
        '采集仍在执行，只是持续请求失败',
        '目标留在列表但抓取失败通常对应 up 为 0，这里列表和查询结果都是空的。',
      ],
      ['看板筛选条件隐藏了正常采集的序列', '直接访问 Prometheus 也查不到当前 up 序列，问题已超出面板范围。'],
      ['备份进程拒绝连接，导致指标端口完全关闭', '从采集侧请求指标端点可以得到 HTTP 200。'],
    ],
    actions: [
      [
        '恢复发现条目并为必备任务补充缺失告警',
        '修复生成逻辑并重新下发列表。保留 up == 0，再单独监控 absent(up{job="backup"})，设置合理等待时间。',
      ],
      ['把离线规则中的比较条件改成小于一', '空向量同样不会产生小于一的样本。'],
      ['只缩短发现列表的轮询周期', '提高读取频率无法修正发布脚本生成的空列表。'],
    ],
    verify:
      '确认目标列表重新出现 backup:9100，up{job="backup"} 为 1。用 promtool test rules 分别覆盖目标失联和序列缺失。',
  },
  {
    id: 'monitor-06',
    level: 3,
    title: '灰度后全站错误率突然超过一成',
    report:
      '灰度发布后，全站错误率面板为 10.05%，入口网关却只有约 0.12%。两边使用相同的五分钟窗口，统计同一批请求。请判断差异来源。',
    probes: [
      [
        '核对面板表达式',
        `jq -r '.panels[0].targets[0].expr' shop.json`,
        '100 * avg(shop:errors:rate5m / shop:requests:rate5m)',
      ],
      [
        '查看分组请求速率',
        'promtool query instant --time=1780567200 http://prom:9090 shop:requests:rate5m',
        'shop:requests:rate5m{pool="stable"} => 999 @[1780567200]\nshop:requests:rate5m{pool="canary"} => 1 @[1780567200]',
      ],
      [
        '查看分组错误速率',
        'promtool query instant --time=1780567200 http://prom:9090 shop:errors:rate5m',
        'shop:errors:rate5m{pool="stable"} => 0.999 @[1780567200]\nshop:errors:rate5m{pool="canary"} => 0.2 @[1780567200]',
      ],
    ],
    causes: [
      [
        '面板给流量悬殊的两个分组相同权重',
        '稳定组错误率 0.1%，灰度组 20%。按组平均得到 10.05%，按请求计算则为 1.199 ÷ 1000，约 0.12%。',
      ],
      [
        '网关完全忽略灰度组的失败请求',
        '若完全排除灰度组，结果约为 0.1%。网关数据与包含灰度组的加权结果吻合。',
      ],
      [
        '稳定组处理绝大部分流量且自身错误率超标至 10%',
        '稳定组每秒 999 个请求、0.999 个错误，自身错误率只有 0.1%。',
      ],
      ['面板将每秒速率误当作五分钟请求总量', '分子和分母都是相同时间窗口的速率，相除后时间单位抵消。'],
    ],
    actions: [
      [
        '暂停扩大灰度，全站按请求量加权统计',
        '灰度组确有高错误率，需要单独排障。全站用 100 * sum(shop:errors:rate5m) / sum(shop:requests:rate5m)，同时保留分组监控。',
      ],
      ['沿用分组平均值，把全站告警阈值调高到 15%', '提高阈值无法纠正统计偏差，也可能掩盖真实异常。'],
      ['从全站面板和告警里排除所有灰度请求', '灰度流量也影响用户，排除后会低估实际失败比例。'],
    ],
    verify:
      '同一窗口下核对修正后的全站错误率应接近网关的 0.12%。灰度组仍应显示 20%，待修复并确认分组指标恢复后再继续放量。',
  },
  {
    id: 'web-01',
    level: 1,
    title: '发布后商品列表全线返回 502',
    report:
      '商品服务和 Nginx 跑在同一台主机上。新版本启动后，商品列表统一返回 502。发布单中约定新版商品服务监听本机 9100 端口。',
    probes: [
      [
        '查看网关错误',
        'tail -1 /var/log/nginx/error.log',
        'connect() failed (111: Connection refused) while connecting to upstream, upstream: "http://127.0.0.1:9000/items"',
      ],
      [
        '检查服务监听',
        'ss -lntp | grep catalog',
        'LISTEN 0 511 127.0.0.1:9100 0.0.0.0:* users:(("catalog",pid=801,fd=6))',
      ],
      [
        '直连商品接口',
        'curl -si 127.0.0.1:9100/items | head -4',
        'HTTP/1.1 200 OK\nContent-Type: application/json\n\n[{"id":42}]',
      ],
    ],
    causes: [
      ['代理还在连接已停用的旧端口', '日志显示网关连接 9000 被拒绝，新版服务监听 9100 且接口响应正常。'],
      ['商品服务启动失败，没有监听任何端口', 'ss 显示 catalog 正在监听，直连也有业务数据。'],
      ['上游主机名解析失败，代理找不到地址', '这次连接已经明确指定回环地址 127.0.0.1。'],
      ['商品接口处理太慢，网关读响应超时', '失败发生在建立连接时，还没有进入读取响应阶段。'],
    ],
    actions: [
      [
        '更新商品上游端口，检查配置后平滑重载',
        '将对应 upstream 的端口改为发布单约定的 9100。先运行 nginx -t，再按发布流程重载。',
      ],
      ['把代理读取响应的超时时间延长至一分钟', '读取超时不影响连接到错误端口的结果。'],
      ['保持代理配置不变，重启新版商品服务', '服务按当前配置重启后仍会监听 9100，代理继续访问旧端口。'],
    ],
    verify:
      '通过原入口请求 /items，确认 HTTP 200 和预期商品数据。观察 Nginx 日志确认新请求都走 9100，502 恢复到基线。',
  },
  {
    id: 'web-02',
    level: 1,
    title: '上传小图片成功，大附件失败',
    report:
      '产品约定 /upload 接受最大 10 MiB 的原始请求体。迁移到新网关后，几百 KiB 的图片可以上传，2 MiB 的附件却立刻失败。',
    probes: [
      [
        '对比请求状态',
        `grep '/upload' /var/log/nginx/access.log | tail -2`,
        'POST /upload 201 upstream=201\nPOST /upload 413 upstream=-',
      ],
      [
        '查看错误细节',
        'tail -1 /var/log/nginx/error.log',
        'client intended to send too large body: 2097152 bytes',
      ],
      [
        '核对上传配置',
        `sed -n '/location = \\/upload {/,/}/p' /etc/nginx/conf.d/files.conf`,
        'location = /upload {\n    client_max_body_size 1m;\n    proxy_pass http://files;\n}',
      ],
    ],
    causes: [
      [
        '上传入口的请求体上限只有 1 MiB',
        '2097152 字节为 2 MiB，超过 location 的 1m。413 且 upstream=- 表明网关直接拒绝。',
      ],
      ['存储服务剩余容量不足以写入大附件', '失败请求并未转到后端，日志明确指出请求体过大。'],
      ['上传链路太慢，读取客户端数据超时', '错误是大小限制触发的 413，没有客户端读取超时的证据。'],
      ['文件服务主动拒绝了当前附件格式', '后端状态为短横线，说明没有收到后端拒绝响应。'],
    ],
    actions: [
      [
        '仅将上传入口的请求体上限调整为 10m',
        '遵守已约定的原始请求体上限。核对后端也支持该大小，校验配置并平滑重载。',
      ],
      ['在所有虚拟主机上取消请求体大小上限', '全局取消会影响其他接口，超出本次需求范围。'],
      [
        '增加 client_body_buffer_size 的容量',
        '该参数决定读取请求体时使用的缓冲大小，不能改变允许的最大请求体。',
      ],
    ],
    verify:
      '在测试环境通过同一入口分别上传 2 MiB、10 MiB 和 11 MiB 的原始请求体。前两次应成功，最后一次应返回 413。',
  },
  {
    id: 'web-03',
    level: 2,
    title: '域名切换后部分用户看到维护页',
    report:
      '10 分钟前，站点从 192.0.2.10 迁至 192.0.2.20，旧入口已开启维护页。两台权威服务器同步完成，只有部分用户仍看到维护页。',
    probes: [
      [
        '核对权威记录',
        'dig @ns1.example.test shop.example.test A +noall +answer',
        'shop.example.test. 3600 IN A 192.0.2.20',
      ],
      [
        '查看用户侧解析',
        'dig @192.0.2.53 shop.example.test A +noall +answer',
        'shop.example.test. 2950 IN A 192.0.2.10',
      ],
      [
        '对比递归缓存记录',
        `grep 'shop.example.test' /var/log/resolver/cache.log | tail -2`,
        '10:59:10 MISS shop.example.test A 192.0.2.10 ttl=3600\n11:10:00 HIT  shop.example.test A 192.0.2.10 ttl=2950',
      ],
      [
        '验证新入口',
        'curl -s --resolve shop.example.test:443:192.0.2.20 https://shop.example.test/',
        '<title>Shop</title>\nStore is open',
      ],
    ],
    causes: [
      [
        '部分递归解析器仍在使用有效期内的旧记录',
        '切换前 50 秒缓存的记录有效期为 3600 秒，到 11:10 仍剩 2950 秒。受影响用户因此访问旧地址。',
      ],
      ['权威服务器没有应用本次地址变更', '权威应答已指向新地址，旧值出现在递归解析器的缓存命中记录中。'],
      ['新入口本身也启用了维护页', '保留域名并指定新 IP 访问得到正常商店页面。'],
      [
        '用户只缓存了旧页面，域名已经解析到新地址',
        '用户侧解析结果仍为旧 IP，单独的页面缓存无法解释这个差异。',
      ],
    ],
    actions: [
      [
        '让旧入口暂时转发到新服务，覆盖缓存过渡期',
        '先核对转发路由和新服务容量。保留旧入口直至旧记录过期、旧流量回落，后续迁移提前降低 TTL。',
      ],
      [
        '把新记录 TTL 立即调成 30 秒，随即关闭旧入口',
        '新 TTL 无法缩短已经缓存的 3600 秒记录，存量用户仍会受影响。',
      ],
      ['再次把权威记录改回旧维护页地址', '旧入口仍是维护页，直接切回会扩大维护页影响范围。'],
    ],
    verify:
      '过渡期内两个地址都应能正常访问。待旧 TTL 到期后再用 dig @192.0.2.53 shop.example.test A 查询，确认返回新地址并核对旧入口流量。',
  },
  {
    id: 'web-04',
    level: 2,
    title: '日报接口总在三秒后返回 504',
    report:
      '新版本上线后，日报接口频繁在三秒时报错，其他接口延迟正常。该接口的响应预算为两秒，上一个稳定版本仍可回切。',
    probes: [
      [
        '查看网关耗时',
        `grep 'req=r81 ' /var/log/nginx/access.log`,
        'req=r81 GET /daily status=504 connect=0.002 total=3.003',
      ],
      [
        '查看代理日志',
        `grep '/daily' /var/log/nginx/error.log | tail -1`,
        'upstream timed out (110: Connection timed out) while reading response header from upstream, request: "GET /daily HTTP/1.1"',
      ],
      ['查看读取超时', 'grep proxy_read_timeout /etc/nginx/conf.d/daily.conf', '    proxy_read_timeout 3s;'],
      [
        '对比应用追踪',
        'tail -2 /var/log/report/daily.trace',
        'req=r80 version=v8 db=180ms first_byte=220ms\nreq=r81 version=v9 db=4520ms first_byte=4560ms',
      ],
    ],
    causes: [
      [
        '新版本数据库调用变慢，首字节晚于代理读取时限',
        'r81 建连只花 2 毫秒，但数据库调用占用 4520 毫秒。等待响应头期间超过连续 3 秒无数据的限制。',
      ],
      ['网关与上游建立连接就耗时三秒', 'connect=0.002 表明两毫秒已连接，错误位置也在读取响应头。'],
      ['日报返回体太大，传输中途卡住', '代理尚未读到响应头就超时，响应体还没有开始传输。'],
      ['用户浏览器三秒后主动取消了请求', '代理明确记录了上游读取超时，应用追踪也显示首字节延迟。'],
    ],
    actions: [
      [
        '回切稳定版本止损，保留慢查询追踪定位回归',
        '旧版耗时在预算内。回切后比较两版 SQL、执行计划和等待时间，进一步确认数据库耗时增加的原因。',
      ],
      ['把 proxy_connect_timeout 增加至十秒', '连接阶段已经成功，延长建连等待不会影响后续读超时。'],
      ['只把 proxy_read_timeout 增加至一分钟', '即使请求可以完成，4.56 秒的首字节延迟仍超过两秒业务预算。'],
    ],
    verify:
      '在同等负载下观察 /daily 的 504 比例回到基线，确认响应耗时满足两秒预算，并从追踪中核对数据库调用耗时。',
  },
  {
    id: 'web-05',
    level: 2,
    title: '用户登录时提示重定向次数过多',
    report:
      '站点在唯一的入口 Nginx 终止 HTTPS，随后经 HTTP 转发到应用。应用仅信任该入口传来的协议头。变更后浏览器打不开登录页。',
    probes: [
      [
        '检查跳转链',
        `curl -sIL --max-redirs 1 https://app.example.test/login | grep -Ei '^(HTTP|location:)'`,
        'HTTP/2 301\nlocation: https://app.example.test/login\nHTTP/2 301\nlocation: https://app.example.test/login',
      ],
      [
        '查看转发配置',
        `grep -E 'listen|proxy_pass|Forwarded-Proto' /etc/nginx/conf.d/app.conf`,
        'listen 443 ssl;\nproxy_pass http://app;\nproxy_set_header X-Forwarded-Proto http;',
      ],
      [
        '读取应用判断',
        `grep '/login' /var/log/app/requests.log | tail -2`,
        'HEAD /login proto=http decision=redirect_to_https status=301\nHEAD /login proto=http decision=redirect_to_https status=301',
      ],
    ],
    causes: [
      [
        '网关把外部 HTTPS 请求标记为 HTTP',
        '固定的 http 协议头让应用每次都要求升级 HTTPS，客户端跳回相同地址后又重复该过程。',
      ],
      ['登录凭证已过期，应用要求返回登录页', '应用明确记录了 redirect_to_https，且在登录页本身就循环。'],
      [
        '入口与应用对 URL 末尾斜杠约定不一致',
        '每一跳都是相同的 /login，没有在带斜杠和不带斜杠的地址之间切换。',
      ],
      ['域名被重定向到另一台旧站点', 'Location 中的域名和路径始终相同，应用日志还记录了每次协议判断。'],
    ],
    actions: [
      [
        '由终止 HTTPS 的入口按 $scheme 设置协议头',
        '在此单层入口使用 proxy_set_header X-Forwarded-Proto $scheme，覆盖外部传入值，校验后重载。',
      ],
      ['仅将应用重定向状态从 301 改为 302', '浏览器仍会跟随相同地址，协议误判继续发生。'],
      ['延长用户会话有效期并清理登录缓存', '应用根据请求协议触发跳转，调整会话期限无法改变该判断。'],
    ],
    verify:
      '用 curl -IL https://app.example.test/login 确认登录页返回 200 且不再循环，再核对应用日志中的 proto=https。',
  },
  {
    id: 'web-06',
    level: 3,
    title: '网关规则整理后订单查询全报 404',
    report:
      '约定外部路径与应用路径保持一致，均以 /api/ 开头。网关整理配置后订单请求全部失败，应用版本未变。请判断请求在哪一步发生了变化。',
    probes: [
      [
        '查看网关记录',
        `grep 'rid=q42 ' /var/log/nginx/access.log`,
        'rid=q42 GET /api/orders/42 status=404 upstream_status=404',
      ],
      [
        '对照上游记录',
        `grep 'rid=q42 ' /var/log/orders/access.log`,
        'rid=q42 GET /orders/42 status=404 reason=route_not_found',
      ],
      [
        '核对代理规则',
        'cat /etc/nginx/snippets/orders.conf',
        'location /api/ {\n    proxy_pass http://orders/;\n}',
      ],
      [
        '验证原始路径',
        'curl -si http://orders/api/orders/42 | head -4',
        'HTTP/1.1 200 OK\nContent-Type: application/json\n\n{"id":42,"state":"paid"}',
      ],
    ],
    causes: [
      [
        'proxy_pass 中的 URI 替换了命中的路径前缀',
        '此处为普通前缀 location。proxy_pass 的尾部 / 指定了替换 URI，/api/ 被替换为 /，上游只收到 /orders/42。',
      ],
      ['订单数据已被删除，查询不到该编号', '同一应用在约定路径能返回 42 号订单，错误日志提示未匹配路由。'],
      [
        'Nginx 在本地查找静态文件时返回 404',
        'upstream_status=404 以及相同请求 ID 的应用访问记录证明请求已发到上游。',
      ],
      ['应用只支持去掉 /api/ 的内部路径', '去掉前缀返回路由不存在，带前缀直接请求才得到 200。'],
    ],
    actions: [
      [
        '改用不带 URI 的 proxy_pass http://orders',
        '在该 location 中删除主机名后的斜杠，保留原请求 URI。先检查配置，再通过小范围流量验证后重载。',
      ],
      ['给当前 proxy_pass 再补一个尾部斜杠', '重复斜杠不会把被替换的 /api/ 恢复到上游路径。'],
      [
        '只把 location 从 /api/ 改成 /api',
        'proxy_pass 仍带替换 URI，路径前缀依旧会丢失，还可能误匹配其他路径。',
      ],
    ],
    verify:
      '从原网关请求 /api/orders/42，对照同一请求 ID 的两端日志，路径都应为 /api/orders/42 且状态为 200。再检查相邻的 API 路由。',
  },
]
