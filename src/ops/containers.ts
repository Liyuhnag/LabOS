import type { Incident } from './model'

export const containers: Incident[] = [
  {
    id: 'docker-01',
    level: 1,
    title: '订单接口升级后网关返回 502',
    report:
      '订单容器用 Compose 更新后，同机网关连不上 127.0.0.1:19080。网关的上游地址由平台统一分配，需要保持不变。',
    probes: [
      ['查看端口映射', 'docker port orders', '8000/tcp -> 127.0.0.1:19080'],
      [
        '检查容器监听',
        'docker exec orders ss -lnt',
        'State   Recv-Q  Send-Q  Local Address:Port  Peer Address:Port\nLISTEN  0       511     0.0.0.0:8080        0.0.0.0:*',
      ],
      ['探测容器内接口', 'docker exec orders curl -sS http://127.0.0.1:8080/health', '{"status":"ok"}'],
    ],
    causes: [
      ['映射目标与应用监听端口不一致', '宿主机的 19080 被转发到容器的 8000，实际应用只监听 8080。'],
      ['订单进程启动失败，端口无人监听', '容器内有监听套接字，访问 8080 的健康接口也有正常响应。'],
      ['应用只监听了容器的回环地址', '0.0.0.0:8080 表示监听所有 IPv4 接口，包含容器网卡。'],
      ['网关使用了错误的宿主机端口', '映射右侧明确给出了 127.0.0.1:19080，与网关使用的地址一致。'],
    ],
    actions: [
      [
        '改为 127.0.0.1:19080:8080 后重建容器',
        '保留宿主机入口，将 Compose 的 ports 最后一段改成应用实际监听的端口，再更新订单服务。',
      ],
      [
        '在镜像内增加 EXPOSE 8080 后重新构建',
        'EXPOSE 只声明容器提供的端口，现有的显式转发规则仍会指向 8000。',
      ],
      ['在网关上增加连接超时和重试次数', '目标端口没有进程监听，多次重试仍会连到同一个空端口。'],
    ],
    verify:
      '在宿主机执行 curl -i http://127.0.0.1:19080/health，确认返回 200，再通过网关查询一笔测试订单并观察 502 比例。',
  },
  {
    id: 'docker-02',
    level: 1,
    title: '夜间备份生成不了归档文件',
    report:
      '备份容器每晚从 /data 读取源文件，在 /out 生成归档。迁移到新主机后，任务能完成扫描，却连续两次没有产出备份。',
    probes: [
      [
        '查看备份日志',
        'docker logs --tail 3 backup',
        '01:00:12 scanned 864 files\n01:00:13 open /out/daily.tar: read-only file system',
      ],
      [
        '对照挂载目录',
        "docker inspect -f '{{range .Mounts}}{{println .Source .Destination .RW}}{{end}}' backup",
        '/srv/input /data false\n/srv/backup /out false',
      ],
      ['核对主机挂载属性', 'findmnt -no TARGET,OPTIONS -T /srv/backup', '/srv/backup rw,relatime'],
      [
        '检查剩余空间',
        'df -h /srv/backup',
        'Filesystem  Size  Used  Avail  Use%  Mounted on\n/dev/vdb1   200G   40G   160G   20%  /srv/backup',
      ],
    ],
    causes: [
      [
        '目标目录在容器内以只读方式挂载',
        '日志提示只读文件系统，/out 的 RW 值为 false。主机挂载为 rw，限制发生在容器挂载层。',
      ],
      [
        '源目录不可写导致扫描提前中止',
        '日志已完成 864 个文件的扫描，抛错路径是 /out/daily.tar。读取源文件无需写入 /data。',
      ],
      ['备份分区已被旧归档填满', '主机备份盘还剩 160G，报错为只读文件系统，并未报告空间不足。'],
      ['宿主机磁盘故障后重新挂载为只读', 'findmnt 查询的正是 /srv/backup 所在挂载点，选项仍为 rw。'],
    ],
    actions: [
      [
        '仅将 /out 改为可写并重新运行任务',
        '更新任务的挂载配置，允许写入 /srv/backup 对应的 /out，同时保留源目录 /data 的只读属性。',
      ],
      ['调整归档文件的默认权限掩码', 'umask 影响新文件的权限位，无法让只读挂载允许创建文件。'],
      ['先给备份盘扩容再重新调度任务', '增加容量不会改变容器的挂载属性，/out 仍然无法写入。'],
    ],
    verify:
      '重跑一次备份，用 docker logs backup 确认归档完成，在主机上用 tar -tf /srv/backup/daily.tar 检查目录并抽样恢复。',
  },
  {
    id: 'docker-03',
    level: 2,
    title: '图片转码任务在高峰突然退出',
    report:
      '为了缩短队列，值班人员将单容器并发从 2 提到 8。新任务运行几分钟后突然退出，日志中没有应用异常栈。',
    probes: [
      [
        '确认退出状态',
        "docker inspect -f '{{.State.ExitCode}} oom={{.State.OOMKilled}}' convert",
        '137 oom=true',
      ],
      ['读取内存上限', "docker inspect -f '{{.HostConfig.Memory}}' convert", '536870912'],
      [
        '查看退出前负载',
        'docker logs --tail 3 convert',
        '12:01:00 workers=8 active=2 rss=142MiB\n12:01:30 workers=8 active=6 rss=384MiB\n12:02:00 workers=8 active=8 rss=507MiB',
      ],
      [
        '检查内核记录',
        "journalctl -k -o cat --since '12:00' | grep '(convert)' | cut -c1-58",
        'Memory cgroup out of memory: Killed process 7912 (convert)',
      ],
    ],
    causes: [
      [
        '并发增加使转码进程触发内存组上限',
        '536870912 字节即 512 MiB。峰值 RSS 已接近上限，OOMKilled 和内核的 Memory cgroup 记录证实进程被内存回收机制终止。',
      ],
      [
        '应用捕获了转码异常并主动退出',
        '退出码 137 通常对应 SIGKILL，结合 oom=true 和内核记录可以确认进程遭到强制终止。',
      ],
      ['值班脚本超时后主动强杀了进程', '单看 137 无法区分信号来源。容器状态和内核记录共同指向内存不足。'],
      ['CPU 配额耗尽使内核杀掉转码进程', 'CPU 配额耗尽通常触发限速，内核记录明确写的是内存组耗尽。'],
    ],
    actions: [
      [
        '先恢复并发 2，再按峰值评估容量',
        '回到已验证的负载范围，核对未完成任务后重试。测量单任务内存开销、容器基线和主机余量后再调整并发与配额。',
      ],
      ['保持并发 8，增加异常退出重启次数', '负载与内存上限不变时仍会复现，还可能重复处理未确认的任务。'],
      [
        '保持当前内存上限，只提高 CPU 配额',
        'CPU 配额不会扩大内存组可用空间，多个任务同时解码仍可能越过 512 MiB。',
      ],
    ],
    verify:
      '用一批同等尺寸图片复测，执行 docker stats --no-stream convert 多次观察内存余量，再核对处理完成数和内核新增的 OOM 记录。',
  },
  {
    id: 'docker-04',
    level: 2,
    title: '新站点首页可用但样式全部丢失',
    report:
      '同一镜像在预发和生产都能返回首页，只有生产的 /assets/main.css 返回 404。发布清单确认样式文件已打进镜像的 /site/assets。',
    probes: [
      [
        '查询静态服务日志',
        'docker logs --tail 3 portal',
        'GET /index.html 200\nopen() "/site/assets/main.css" failed (2: No such file or directory)\nGET /assets/main.css 404',
      ],
      ['检查容器文件', 'docker exec portal ls -A /site/assets', '.keep'],
      [
        '查看挂载来源',
        "docker inspect -f '{{range .Mounts}}{{println .Type .Source .Destination}}{{end}}' portal",
        'bind /srv/legacy-assets /site/assets',
      ],
      ['对照主机目录', 'ls -A /srv/legacy-assets', '.keep'],
    ],
    causes: [
      [
        '旧主机目录覆盖了镜像中的资源目录',
        '绑定挂载把 /srv/legacy-assets 显示在 /site/assets 上。两边都只有 .keep，镜像原有内容被挂载遮挡。',
      ],
      [
        '浏览器缓存引用了已下线的资源名',
        '请求的 main.css 与本次发布清单一致，容器视图中整个资源目录都缺少构建产物。',
      ],
      [
        '反向代理将资源转发到了错误的站点',
        'portal 日志记录了相同的请求，并按正确路径读取了 /site/assets/main.css。',
      ],
      ['静态服务进程缺少样式文件读取权限', '错误码 2 表示路径不存在，且容器目录清单中没有这个文件。'],
    ],
    actions: [
      [
        '移除遗留的资源挂载后重建站点容器',
        '站点应使用镜像自带的静态资源。在发布配置中移除该绑定挂载，先验证新实例再切换流量。',
      ],
      ['将旧资源目录改为只读后重启站点', '只读挂载仍会遮挡目录原有内容，资源文件依然不可见。'],
      ['清理前端缓存并缩短样式缓存时间', '源站本身读取文件失败，绕过缓存仍会返回 404。'],
    ],
    verify:
      '用 docker exec portal ls /site/assets 查到 main.css，再从站点入口请求该文件，确认状态为 200、类型为 text/css，页面样式恢复。',
  },
  {
    id: 'docker-05',
    level: 2,
    title: '支付服务切换后无法查询账单',
    report:
      '同一台主机上的 pay 与 billing 原本通过自定义桥接网络按容器名通信。重新部署 pay 后，对账单接口的每次调用都立即失败。',
    probes: [
      [
        '在调用方复现',
        'docker exec pay curl -sS http://billing:8080/health',
        'curl: (6) Could not resolve host: billing',
      ],
      [
        '对比网络归属',
        "docker inspect -f '{{.Name}} {{range $n, $v := .NetworkSettings.Networks}}{{$n}} {{end}}' pay billing",
        '/pay pay_net\n/billing billing_net',
      ],
      ['检查账单服务', 'docker exec billing curl -sS http://127.0.0.1:8080/health', '{"status":"ok"}'],
      ['核对监听地址', 'docker exec billing ss -lntH', 'LISTEN 0 511 0.0.0.0:8080 0.0.0.0:*'],
    ],
    causes: [
      [
        '支付容器缺少与账单容器共享的网络',
        'pay 只连接 pay_net，billing 只连接 billing_net。自定义桥接网络中的容器名解析有网络范围，调用方得不到目标地址。',
      ],
      ['账单接口进程崩溃而无人响应', '账单容器内访问健康接口成功，调用方在解析名称时已报错，尚未建立连接。'],
      ['账单服务仅允许本机回环访问', '监听地址为 0.0.0.0:8080，覆盖容器网卡，调用方报的是域名解析错误。'],
      ['账单服务未将 8080 发布到宿主机', '同一自定义网络内的容器可直连容器端口，无需经过宿主机发布端口。'],
    ],
    actions: [
      [
        '恢复两个服务共用的业务网络配置',
        '核对原有通信范围，在部署配置中把 pay 接回获准访问的 billing_net，保留它已有的网络并更新实例。',
      ],
      ['增加账单容器的宿主机端口映射', '端口映射不会把 billing 的容器名注册到 pay_net 中。'],
      ['给支付容器配置一组公共 DNS 服务器', '公共 DNS 不掌握 Docker 本机网络内的临时容器名和地址。'],
    ],
    verify:
      '执行 docker exec pay getent hosts billing 确认解析成功，再从 pay 请求 http://billing:8080/health 并检查一笔测试对账结果。',
  },
  {
    id: 'docker-06',
    level: 3,
    title: '消费服务仍在运行却停止接单',
    report:
      'Linux 主机上，worker 更新后在高负载下逐步停止接单，队列持续积压。容器状态仍为 Up，重启只能短暂缓解。',
    probes: [
      [
        '检查应用异常',
        'docker logs --tail 3 worker',
        'pool: active=127 max=256\npthread_create failed: Resource temporarily unavailable\npool: cannot start worker thread',
      ],
      [
        '对比资源用量',
        "docker stats --no-stream --format '{{.CPUPerc}} {{.MemUsage}} pids={{.PIDs}}' worker",
        '18.32% 246MiB / 2GiB pids=128',
      ],
      ['核对进程限制', "docker inspect -f '{{.HostConfig.PidsLimit}}' worker", '128'],
      ['清点进程及线程', 'docker top worker -eo pid,nlwp,comm', 'PID    NLWP  COMMAND\n12840  128   worker'],
    ],
    causes: [
      [
        '线程已占满容器允许的任务数',
        'docker top 只有一个进程，但 NLWP 为 128。Linux 的任务数限制也计算线程，PIDS 正好达到 128，应用还想创建新线程。',
      ],
      ['内存达到容器上限导致进程被杀', '容器仍在运行，进程可见，内存使用约 246 MiB，远低于 2 GiB 的限制。'],
      ['大量子进程退出后未被父进程回收', '进程列表中只有 worker 本身，128 对应同一进程中的线程数量。'],
      ['应用线程池已到自身配置的上限', '应用的池上限是 256，活跃数只有 127，失败发生在向系统申请新线程时。'],
    ],
    actions: [
      [
        '降低线程池上限，为其他线程留出余量',
        '将并发调回已验证的范围，预留主线程和辅助线程的配额。跟踪线程是否随任务结束而释放，再按压测结果调整容器限制。',
      ],
      [
        '仅提高文件描述符上限后重新启动',
        '打开文件数与任务数是不同的限制，提高 nofile 不会给新线程腾出名额。',
      ],
      ['把线程池上限从 256 提高到 512', '容器在 128 个任务处就无法创建线程，放大应用的目标并发会加重争用。'],
    ],
    verify:
      '在相同负载下反复执行 docker stats --no-stream worker，确认 PIDS 保有余量、线程创建错误消失，并跟踪队列积压持续下降。',
  },
  {
    id: 'k8s-01',
    level: 1,
    title: '库存服务新版本迟迟无法上线',
    report:
      '库存服务本次获批的镜像标签为 v1.8.2，构建流水线显示推送成功。上线十分钟后，新 Pod 仍然没有接到流量，旧副本正常。',
    probes: [
      [
        '查看副本状态',
        'kubectl get pods -l app=stock',
        'NAME                    READY   STATUS             RESTARTS   AGE\nstock-6c4958bf9-h2j5z   1/1     Running            0          3d\nstock-7898d65cc-xmn9p   0/1     ImagePullBackOff   0          10m',
      ],
      [
        '核对发布镜像',
        "kubectl get deploy stock -o jsonpath='{.spec.template.spec.containers[0].image}'",
        'registry.example.com/stock:v1.82',
      ],
      [
        '检查新副本事件',
        "kubectl describe pod stock-7898d65cc-xmn9p | grep 'Failed to pull' | head -1 | fold -s -w 60",
        '  Warning  Failed  9m  kubelet  Failed to pull image\n"registry.example.com/stock:v1.82": manifest unknown:\nmanifest tagged by "v1.82" is not found',
      ],
    ],
    causes: [
      [
        '部署清单中的版本标签少了一个点',
        '实际请求的是 v1.82，本次发布的是 v1.8.2。仓库明确告知找不到前一个标签对应的镜像清单。',
      ],
      ['节点无法解析镜像仓库的域名', '仓库返回了具体的镜像清单错误，已经完成域名解析并收到仓库响应。'],
      ['应用启动后因环境变量缺失退出', '新副本还在重试拉取镜像，容器没有启动过，重启次数为 0。'],
      ['集群资源不足，新副本尚未调度', '镜像拉取发生在 Pod 已分配节点之后，当前失败点是获取指定版本。'],
    ],
    actions: [
      [
        '核实 v1.8.2 的摘要并更新发布清单',
        '确认获批制品存在且摘要正确，再通过发布流程把 Deployment 的镜像引用改回对应版本。',
      ],
      ['删除异常副本让控制器自动重建', 'ReplicaSet 按同一份错误的模板重建，仍然会请求 v1.82。'],
      ['在仓库中重新推送同一个 v1.8.2', '即使重复推送成功，当前部署清单请求的仍然是另一个标签。'],
    ],
    verify:
      '执行 kubectl rollout status deployment/stock，确认更新完成，再用 kubectl get pods -l app=stock 检查新副本全部就绪并试查库存。',
  },
  {
    id: 'k8s-02',
    level: 1,
    title: '消息消费者反复重启且队列积压',
    report:
      '发布系统刚更新了消费者的并发参数。新 Pod 偶尔短暂显示 Running，随后又退出。队列积压持续增加，其他消费者正常。',
    probes: [
      [
        '检查当前状态',
        'kubectl get pod inbox-0',
        'NAME      READY   STATUS             RESTARTS      AGE\ninbox-0   0/1     CrashLoopBackOff   6 (40s ago)   8m',
      ],
      [
        '读取上次启动日志',
        'kubectl logs inbox-0 --previous --tail=3',
        'loading runtime configuration\nfatal: WORKERS must be a positive integer, got "0"',
      ],
      ['核对环境变量', 'kubectl describe statefulset inbox | grep WORKERS', '      WORKERS:  0'],
      [
        '查看上次退出原因',
        "kubectl get pod inbox-0 -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
        'Error',
      ],
    ],
    causes: [
      [
        '并发数为零，启动参数校验失败',
        '上次实例的 fatal 日志直指 WORKERS 必须为正整数，StatefulSet 的实际配置却为 0。CrashLoopBackOff 描述的是重启退避状态。',
      ],
      [
        '容器内存超限导致进程被杀',
        '上次退出原因为 Error，日志记录了明确的启动校验失败，没有 OOMKilled 证据。',
      ],
      ['队列积压太多，消费者处理超时', '应用在加载配置时就退出了，还没有进入消息处理阶段。'],
      ['镜像拉取失败导致启动退避', '已经有上次运行的应用日志和多次容器重启记录，镜像已可用。'],
    ],
    actions: [
      [
        '将 WORKERS 恢复为已验证的正整数',
        '修正 StatefulSet 的配置源，按原有容量恢复并发，逐个更新副本并观察消费速率。',
      ],
      ['先增加消费者副本数以消化积压', '新副本继承相同的非法参数，也会在启动阶段退出。'],
      ['延长启动探针首次检查的等待时间', '应用因参数校验失败主动退出，延迟探测不会改变校验结果。'],
    ],
    verify:
      '用 kubectl get pods -w 观察 inbox-0 进入 1/1 Running 且重启次数稳定。通过 kubectl logs inbox-0 确认消费恢复，再观察积压下降。',
  },
  {
    id: 'k8s-03',
    level: 2,
    title: '购物车副本正常但服务访问失败',
    report:
      '迁移后，集群内客户端仍能把 cart 解析到原有的 ClusterIP，访问却失败。目标命名空间内应由两个购物车副本共同接收请求。',
    probes: [
      [
        '查看服务配置',
        "kubectl describe svc cart | grep -E 'Selector:|TargetPort:|Endpoints:'",
        'Selector:    app=cart-v1\nTargetPort:  8080/TCP\nEndpoints:   <none>',
      ],
      [
        '核对副本标签',
        "kubectl get pods -L app -o wide | awk '{print $1,$2,$3,$6,$NF}'",
        'NAME READY STATUS IP APP\ncart-0 1/1 Running 10.4.1.7 cart\ncart-1 1/1 Running 10.4.2.9 cart\nclient 1/1 Running 10.4.1.8 client',
      ],
      [
        '从客户端直连副本',
        'kubectl exec client -- curl -sS http://10.4.1.7:8080/health',
        '{"service":"cart","status":"ok"}',
      ],
      [
        '核查后端地址',
        'kubectl get endpointslice -l kubernetes.io/service-name=cart',
        'NAME         ADDRESSTYPE   PORTS     ENDPOINTS   AGE\ncart-x7g5n   IPv4          <unset>   <none>      32m',
      ],
    ],
    causes: [
      [
        'Service 选择器与现有副本标签不匹配',
        'Service 仍选择 app=cart-v1，两个就绪副本的标签均为 app=cart，EndpointSlice 因此没有可供转发的地址。',
      ],
      ['客户端不能解析购物车的服务名称', '告警中已确认解析地址正常，且域名解析异常不能解释缺少后端地址。'],
      ['两个副本都未通过就绪检查', '两个副本的 READY 均为 1/1，直连其中一个副本的健康接口也成功。'],
      [
        'Service 的目标端口与应用监听不符',
        'targetPort 为 8080，客户端直连该端口成功。当前缺少的是可用地址。',
      ],
    ],
    actions: [
      [
        '核对目标副本后更新 Service 选择器',
        '先用 kubectl get pods -l app=cart 确认只选中预期副本，再将 Service 的选择器同步为 app=cart。',
      ],
      ['给现有的购物车工作负载增加副本', '新副本沿用 app=cart 标签，仍不符合原有选择器。'],
      [
        '手工向现有 EndpointSlice 填入 Pod IP',
        '选择器管理的后端由控制器持续同步，手工写入可能被覆盖，也无法随副本地址变化。',
      ],
    ],
    verify:
      '执行 kubectl get endpointslice -l kubernetes.io/service-name=cart，核对两个副本地址均出现，再从 client 通过原服务名查询购物车。',
  },
  {
    id: 'k8s-04',
    level: 2,
    title: '节点负载很低，新任务却一直等待',
    report:
      '两节点集群中，报表 Pod 已经 Pending 十分钟。新任务申请的 CPU 经过压测确认，不能下调。监控显示两台机器当前都很空闲。',
    probes: [
      [
        '查看调度事件',
        "kubectl describe pod report-0 | grep -o '0/2 nodes.*' | head -1",
        '0/2 nodes are available: 2 Insufficient cpu.',
      ],
      [
        '读取任务请求',
        "kubectl get pod report-0 -o jsonpath='{.spec.containers[*].resources.requests.cpu}'",
        '1500m',
      ],
      [
        '对照节点已分配请求',
        "kubectl describe nodes | grep -E '^Name:|^  cpu +[0-9]+m +\\('",
        'Name:   node-a\n  cpu   2800m (70%)  4500m (112%)\nName:   node-b\n  cpu   3200m (80%)  4500m (112%)',
      ],
      [
        '对比实时用量',
        'kubectl top nodes',
        'NAME     CPU(cores)   CPU%   MEMORY(bytes)   MEMORY%\nnode-a   320m         8%     3042Mi          38%\nnode-b   480m         12%    2662Mi          33%',
      ],
    ],
    causes: [
      [
        '任一节点可再分配的 CPU 请求都不足',
        '两台节点各有约 4000m 可分配 CPU，扣除已承诺的请求后只剩 1200m 和 800m。单个 Pod 需要在同一节点满足 1500m。',
      ],
      [
        '实时 CPU 用量太高导致调度暂停',
        'top 显示实际使用率只有 8% 和 12%。调度器按资源请求预留容量，空闲算力与未承诺容量是两个指标。',
      ],
      [
        'CPU 上限合计超过百分之百禁止调度',
        '节点第二列资源值是 limits，可以超过可分配总量。决定当前能否放下 Pod 的是 requests。',
      ],
      ['节点内存不足触发了调度失败', '调度器对两台节点均报告 Insufficient cpu，本次没有内存不足的事件。'],
    ],
    actions: [
      [
        '增加一台能满足该请求的可调度节点',
        '在匹配现有调度条件的节点池扩容，扣除系统和常驻 Pod 的请求后，应至少还能容纳 1500m。',
      ],
      ['仅降低其他服务的 CPU limits', '在原有 requests 不变时，只调整 limits 无法释放已预留的请求容量。'],
      ['将任务的 CPU limit 提高到两个核', '提高上限不会腾出待调度节点的请求容量，任务仍然要求 1500m。'],
    ],
    verify:
      '用 kubectl get pod report-0 -o wide 确认 NODE 已分配，Pod 进入 Running，再观察报表任务进度和新节点的资源请求余量。',
  },
  {
    id: 'k8s-05',
    level: 2,
    title: '新版本进程在线却始终接不到请求',
    report:
      '搜索服务升级后，旧版本一直没有缩容，新副本已运行十分钟，日志显示启动完成。新版约定在 8080 的 /readyz 检查依赖是否就绪。',
    probes: [
      [
        '查看副本状态',
        'kubectl get pod search-6fc8dddf47-zsv6q',
        'NAME                      READY   STATUS    RESTARTS   AGE\nsearch-6fc8dddf47-zsv6q   0/1     Running   0          10m',
      ],
      [
        '查看探针事件',
        "kubectl describe pod search-6fc8dddf47-zsv6q | grep -o 'Readiness probe failed.*' | tail -1",
        'Readiness probe failed: HTTP probe failed with statuscode: 404',
      ],
      [
        '读取就绪检查配置',
        "kubectl get pod search-6fc8dddf47-zsv6q -o jsonpath='{.spec.containers[0].readinessProbe.httpGet}'",
        '{"path":"/ready","port":8080,"scheme":"HTTP"}',
      ],
      [
        '探测新版就绪接口',
        "kubectl exec search-6fc8dddf47-zsv6q -- curl -sS -w ' %{http_code}' http://127.0.0.1:8080/readyz",
        '{"dependencies":"ok"} 200',
      ],
    ],
    causes: [
      [
        '就绪检查仍在请求旧路径',
        '探针访问 /ready 收到 404，应用在同一端口的 /readyz 返回 200。就绪检查失败会让运行中的副本无法正常接收 Service 流量。',
      ],
      ['应用还在预热，探针请求一直超时', '探针收到了具体的 HTTP 状态码 404，新就绪接口还报告依赖检查通过。'],
      ['存活探针失败导致进程持续重启', '事件来自 Readiness，Pod 已经运行十分钟且重启次数为 0。'],
      ['就绪探针访问了未监听的目标端口', '配置的端口是 8080，该端口已返回 HTTP 响应，同端口的新路径也正常。'],
    ],
    actions: [
      [
        '将就绪检查路径更新到 /readyz',
        '确认新接口覆盖必要依赖后，在工作负载模板中更新 readinessProbe.httpGet.path，先验证新副本就绪再完成更新。',
      ],
      ['将就绪检查超时时间增加到十秒', '路径错误会继续返回 404，增加等待时间不会改变响应状态码。'],
      [
        '改用仅检查进程存活的接口作为就绪探针',
        '进程能响应不代表依赖已可用，这样会放过尚未准备好提供搜索服务的副本。',
      ],
    ],
    verify:
      '执行 kubectl get pods -l app=search，确认新副本达到 1/1，检查 EndpointSlice 的就绪地址，再验证实际搜索请求成功且旧副本逐步退出。',
  },
  {
    id: 'k8s-06',
    level: 3,
    title: '高峰期结算服务不再自动扩容',
    report:
      '结算服务给所有 Pod 加入了日志转发容器。此后流量持续上涨，两个副本一直繁忙。HPA 仅按整个 Pod 的 CPU 利用率伸缩。',
    probes: [
      [
        '核对伸缩目标',
        'kubectl get hpa checkout',
        'NAME       REFERENCE             TARGETS              MINPODS   MAXPODS   REPLICAS   AGE\ncheckout   Deployment/checkout   cpu: <unknown>/65%   2         10        2          21d',
      ],
      [
        '查看控制器报错',
        'kubectl describe hpa checkout | grep ScalingActive | fold -s -w 60',
        '  ScalingActive  False  FailedGetResourceMetric\nthe HPA was unable to compute the replica count: failed to\nget cpu utilization: missing request for cpu in container\nshipper of Pod checkout-7bf7df756b-l8z2f',
      ],
      [
        '核实各容器的请求',
        'kubectl get deploy checkout -o jsonpath=\'{range .spec.template.spec.containers[*]}{.name}={.resources.requests.cpu}{"\\n"}{end}\'',
        'api=500m\nshipper=',
      ],
      [
        '检查指标采集',
        'kubectl top pod -l app=checkout --containers',
        'POD                        NAME      CPU(cores)   MEMORY(bytes)\ncheckout-7bf7df756b-l8z2f   api       465m         310Mi\ncheckout-7bf7df756b-l8z2f   shipper   21m          42Mi\ncheckout-7bf7df756b-mhf5c   api       481m         302Mi\ncheckout-7bf7df756b-mhf5c   shipper   24m          44Mi',
      ],
    ],
    causes: [
      [
        '新增容器缺少 CPU 请求，利用率无法计算',
        '按整个 Pod 的 CPU 利用率伸缩时，各容器都需要 CPU request。shipper 的用量可读，所需的请求值却缺失，HPA 因此显示 unknown。',
      ],
      [
        '集群指标服务中断，无法获取 CPU 用量',
        'kubectl top 能读到两个 Pod 中每个容器的 CPU 用量，控制器也明确指出缺少的是资源请求。',
      ],
      ['自动伸缩已达到配置允许的最大副本数', '当前只有 2 个副本，最大允许 10 个，还有扩容空间。'],
      [
        '业务 CPU 利用率尚未达到伸缩阈值',
        'HPA 显示的是 unknown，根本没有得到可与 65% 比较的值。两个 api 容器的实际用量也都已超过各自请求的九成。',
      ],
    ],
    actions: [
      [
        '为日志容器补齐合理的 CPU 请求',
        '按日志容器的代表性负载设定 resources.requests.cpu，核对节点容量后滚动更新，确保所有目标 Pod 都能计算 CPU 利用率。',
      ],
      ['把 CPU 目标利用率从 65% 降到 45%', '目标阈值只在当前利用率可计算时生效，unknown 仍然不能触发扩容。'],
      ['提高 HPA 的最大副本数到二十个', '最大副本数只限制伸缩决策的上界，无法补全利用率计算缺少的输入。'],
    ],
    verify:
      '执行 kubectl get hpa checkout -w 等待指标刷新，确认 TARGETS 显示数值。若持续高于目标，应看到期望副本数上升，再核对新副本就绪和结算延迟恢复。',
  },
]
