# LabOS · 实验工作台

[打开工作台](https://liyuhnag.github.io/LabOS/) · [LinuxLab](https://liyuhnag.github.io/LabOS/#linux) · [KubeLab](https://liyuhnag.github.io/LabOS/#workbench) · [运维题库](https://liyuhnag.github.io/LabOS/#ops) · [学习记录](https://liyuhnag.github.io/LabOS/#records)

在 LabOS 里可以练习 Linux 命令、搭建模拟 Kubernetes 集群，也能在运维题库中排查线上故障。两个实验室和题库均在浏览器内运行，无需虚拟机、Docker、真实集群或后台服务。

![统一工作台](docs/workbench.png)

## 直接使用

在线学习可直接打开[工作台](https://liyuhnag.github.io/LabOS/)。离线学习可将 [LabOS.html](https://liyuhnag.github.io/LabOS/LabOS.html) 链接另存为 HTML 文件，或在本地构建后打开 `dist/LabOS.html`。点击每个实验室左上角的名称返回工作台。三个 HTML 文件均可单独打开，区别在于首次打开时显示的页面。

| 文件 | 默认入口 | 本地开发路由 |
| --- | --- | --- |
| `dist/LabOS.html` | 工作台、运维题库和学习记录 | `/#home`、`/#ops`、`/#records` |
| `dist/LinuxLab.html` | LinuxLab 上次学习的关卡 | `/#linux`、`/#linux-1` 至 `/#linux-25`，自由终端为 `/#linux-terminal` |
| `dist/KubeLab.html` | KubeLab 集群终端 | `/#workbench`、`/#challenges`、`/#mission-1` 至 `/#mission-5` |

进度使用浏览器 IndexedDB 保存。建议固定使用同一浏览器和入口，在工作台内切换实验室。在线站点、离线文件与本地开发地址的存档相互独立，浏览器也可能按文件路径隔离离线数据。KubeLab 仍使用原来的集群和挑战数据库。LinuxLab 的实验数据另存，两个实验室的成绩互不影响。

禁用存储时，当前页面内切换实验室仍可继续，刷新或关闭页面后会丢失本次进度。清除浏览器数据会删除存档。建议一次只打开一个标签页，避免同时修改同一份存档。

## 运维题库 · 7 个专题 44 道故障题

从[订单导出失败](https://liyuhnag.github.io/LabOS/#ops/linux-01)开始。先看值班报告，再点击终端顶部的快捷命令直接运行。也可以点击初始命令示例，将命令填入输入栏后按回车。所有输出都是预设的故障现场快照，命令不会访问实际服务器。

点击终端右上角的放大按钮可以暂时收起答题区，按 Esc 或点击还原按钮回到原来的答题步骤。输入 `help` 查看本题命令，按 Tab 补全唯一匹配的命令，用上下键调出历史。Ctrl + L 清屏会保留已查记录。

![根据磁盘和目录用量定位导出故障](docs/ops.png)

普通题查看至少一条现场输出后，先选故障原因，再选处置措施。综合题多一步指标研判。提交后可核对关键证据、逐项解析和恢复验证方法。任一项答错会进入[错题本](https://liyuhnag.github.io/LabOS/#ops?status=wrong)，重练时全部答对才会移出。浏览器会保存已查看的证据、当前选项和最近一次判分。题库成绩单独统计。

| 专题 | 典型故障 |
| --- | --- |
| [Linux](https://liyuhnag.github.io/LabOS/#ops?topic=linux) | 容量和 inode 耗尽、端口冲突、权限异常、内存限制、I/O 等待 |
| [Shell](https://liyuhnag.github.io/LabOS/#ops?topic=shell) | 定时任务环境、变量分词、脚本路径、换行格式、管道退出状态、子 Shell |
| [Docker](https://liyuhnag.github.io/LabOS/#ops?topic=docker) | 端口映射、挂载、转码任务退出、容器间通信、线程数限制 |
| [Kubernetes](https://liyuhnag.github.io/LabOS/#ops?topic=k8s) | 镜像拉取、反复重启、Service 无后端、调度、就绪检查、HPA |
| [监控告警](https://liyuhnag.github.io/LabOS/#ops?topic=monitor) | 采集断点、计数器误读、告警持续时间、静默、目标丢失、错误率汇总 |
| [网络与 Web](https://liyuhnag.github.io/LabOS/#ops?topic=web) | 上游端口、上传限制、DNS 缓存、超时、重定向循环、路径转发 |
| [综合排障](https://liyuhnag.github.io/LabOS/#ops?topic=mixed) | CPU 激增、内存告警、周期性峰值、磁盘耗尽、网关 502、灰度延迟、虚拟机调度、下游请求放大 |

可按专题、难度和作答状态组合筛选，也可搜索故障描述或命令。「随机一题」只从筛选结果中抽取。点击已提交的题目可以查看解析，点击「重新作答」可以重练。

### 综合排障 · 从监控告警追到具体进程

第一题是[订单节点 CPU 激增，接口响应变慢](https://liyuhnag.github.io/LabOS/#ops/mixed-01?topic=mixed)。先问自己，接口变慢时，每秒请求数也增加了吗？

1. 运行 `metrics api-02 cpu 15m`，对照最近 15 分钟的 CPU 分项、每秒请求数和 P95 延迟。`metrics` 是题库内置的模拟监控查询命令。
2. 用 Linux 命令核对进程的资源用量，再把进程号与日志中的任务和时间对应起来。每道综合题都要查看监控、Linux 和第三种来源的证据，第三种来源可能是日志、Docker 或 K8s。每种来源至少查看一次，顺序不限。
3. 选择处置措施。提交后查看解析，核对怎样判断业务已恢复。可以再做[周期性 CPU 峰值](https://liyuhnag.github.io/LabOS/#ops/mixed-03?topic=mixed)和[灰度实例延迟激增](https://liyuhnag.github.io/LabOS/#ops/mixed-06?topic=mixed)，比较不同故障留下的证据。

![在同一个终端中对照 CPU 指标、进程和任务日志](docs/ops-mixed.png)

### 在终端里查看 Trace

在题库搜索 [trace](https://liyuhnag.github.io/LabOS/#ops?q=trace)，可以找到监控告警、综合排障、网络与 Web 的 20 道题。点击终端右上角的「Trace 调用链」，或运行 `trace list`。每个 Trace 记录一次请求，每个 Span 记录其中的一次操作。选中请求可查看调用树，再选中一行查看起止时间、父级、错误和属性。日志中带下划线的请求 ID 也可以直接打开。

在[库存代理 CPU 突增](https://liyuhnag.github.io/LabOS/#ops/mixed-08?topic=mixed)中，试着回答两个问题。入口流量有没有变？同一条请求为什么发起多次下游调用？

| 命令 | 可以核对什么 |
| --- | --- |
| `metrics stock-01 requests 15m` | 对照入口和出口的每秒请求数、429 数量和延迟 |
| `trace list --service stock-api --min-ms 500 --error` | 经过 stock-api、入口耗时至少 500 毫秒且有环节报错的请求 |
| `trace show ac17` | 查看排队耗时、每次调用的时间和返回码 |
| `trace span ac17 3` | 看第 3 个 Span 的重试建议和尝试次数 |
| `trace logs ac17` | 用进程号、时间和请求 ID 对照现场日志 |
| `trace diff ac01 ac17` | 对照同一接口的两次请求，找出变慢和新增的操作 |

可以用请求 ID、完整 Trace ID 或能唯一匹配的 Trace ID 前缀（至少 4 位）查找请求。对比按父级、服务、操作和出现顺序匹配，父子耗时可能重叠。在[日报接口 504](https://liyuhnag.github.io/LabOS/#ops/web-04?topic=web)中运行 `trace show r81`，比较网关返回错误和数据库查询结束的时间，再用 `trace diff r80 r81` 查看新旧版本的耗时差异。

这 50 条样本均为本地模拟。单条请求适合检查调用顺序和耗时，判断整体错误率或 P95 仍要看监控指标。普通题查看具体请求即可作为现场取证，综合题仍需核对三类证据。重新进入题目会恢复上次查看的调用链。

![从日报应用日志打开请求 r81 的调用链，核对网关超时与数据库执行时间](docs/ops-trace.png)

## LinuxLab · 5 章 25 关

![LinuxLab 第一关](docs/linuxlab.png)

每关依次提供命令学习、自由练习和排障挑战。命令学习解释用法、参数及练习示例，点「填入终端」再按回车执行。练习允许重置，和本关的命令学习共用文件。进入挑战后，系统分配独立的随机故障环境，隐藏示例和速查，按实际文件、进程、服务状态以及必要的操作记录验收。通关后可查看原因、参考解法和自己的操作记录。重试会更换现场，保留已取得的成绩。

| 章节 | 关卡 | 内容 |
| --- | --- | --- |
| 文件与目录 | 01–05 | 找回隐藏配置、搭建目录、恢复首页、核对日志和配置、接管服务器 |
| 文本与管道 | 06–10 | 提取错误日志、清理名单、修复路由表、重建配置、统计失败请求 |
| 用户与权限 | 11–15 | 核对账号、修复脚本权限、移交文件、恢复环境变量、配置协作目录 |
| 存储与进程 | 16–20 | 清理过期日志、从归档恢复配置、还原交付文件、评估负载、处理异常进程 |
| 网络与服务 | 21–25 | 检查网关、核对域名解析、采集站点响应、恢复服务、综合排障 |

### 命令速查

自由终端单独保存，所有 104 个命令无需解锁。可以用名称或中文用途搜索，或按下面的八个类别浏览。输入 `help` 查看列表，`help find` 查看参数和示例，`man find` 分页阅读。

![LinuxLab 自由终端与 find 手册](docs/linux-commands.png)

| 分类 | 命令 |
| --- | --- |
| 文件与目录 | `pwd` `ls` `cd` `find` `tree` `file` `mkdir` `rmdir` `touch` `cp` `mv` `rm` `basename` `dirname` `realpath` `ln` `readlink` |
| 阅读与编辑 | `cat` `less` `more` `head` `tail` `nl` `nano` `vi` `vim` `echo` `printf` |
| 文本与管道 | `grep` `wc` `sort` `uniq` `cut` `paste` `tr` `sed` `awk` `tee` `diff` `xargs` |
| 用户与权限 | `whoami` `id` `groups` `who` `w` `sudo` `useradd` `groupadd` `usermod` `chmod` `chown` `chgrp` `umask` `stat` |
| 终端与环境 | `man` `help` `history` `clear` `env` `printenv` `export` `unset` `alias` `unalias` `type` `which` `whereis` |
| 空间与归档 | `du` `df` `lsblk` `tar` `gzip` `gunzip` `zip` `unzip` |
| 系统与进程 | `hostname` `uname` `date` `uptime` `lscpu` `nproc` `free` `vmstat` `dmesg` `ps` `top` `pgrep` `kill` `pkill` |
| 网络与服务 | `ip` `ifconfig` `route` `ping` `ss` `netstat` `lsof` `getent` `dig` `nslookup` `curl` `wget` `systemctl` `service` `journalctl` |

### 可以直接试的练习

在自由终端中，用双引号保护通配符，让 `find` 逐层匹配文件名。最后一条命令用空字符分隔路径，能保留文件名中的空格。

```sh
find /etc -type f -name "*.conf"
find . -type d
find /var/log -size +100M
find . -type f -mtime -7
find . -empty
find ~/notes -type f -name "*.txt" -print0 | xargs -0 wc -l
```

也可以练习筛选和统计日志，或者从服务状态、端口和响应三个角度检查模拟站点。

```sh
grep 503 ~/notes/access.log | awk '{print $2}' | sort | uniq -c
systemctl status nginx
ss -lntp
curl http://localhost/health
```

- 终端支持 Tab 补全、上下键查历史、Ctrl + L 清屏、`|`、`<`、`>`、`>>`、`&&`、引号和路径通配符。分页阅读时用空格翻页、q 退出。每个环境保留最近 120 条命令记录。
- 编辑器提供简化的交互。使用 `nano` 可以直接输入，Ctrl + O 保存，Ctrl + X 退出。使用 `vi` 或 `vim` 时按 i 输入，Esc 返回普通模式，输入 `:wq` 保存退出或 `:q!` 放弃修改。
- 旧存档继续使用原数据库和关卡编号。首次打开时，系统为练习环境补充新增示例，保留已有文件、挑战现场和成绩。
- 模拟器实现手册列出的常用选项。Shell 语法、权限模型、正则表达式、编辑器和文本处理工具都有简化。归档使用内部格式，大文件使用模拟大小。进程与服务只存在于当前实验，网络命令只处理模拟地址，所有操作均在本地完成。

## KubeLab · Kubernetes 集群实验

首次进入会看到示例集群 `lab-cluster`，包含一个控制平面、两个工作节点和示例应用 `web`。从空白环境开始时，点击「新建集群」，选择「空白环境」，按「实验手册」的步骤操作。

### 关卡挑战

在顶部打开「关卡挑战」，或访问开发地址的 `/#challenges`。第一章「集群诞生」包含 5 关，按顺序解锁。第二至第六章目前是预告。

![第一章集群诞生关卡地图](docs/chapter-01.png)

| 关卡 | 验收目标 | 考核时限 |
| --- | --- | --- |
| 01 新员工入职 | 在三台空白服务器上搭建一个就绪的集群 | 20 分钟 |
| 02 扩充服务器 | 为原有集群添加两个就绪的工作节点 | 12 分钟 |
| 03 离线的节点 | 修复单节点异常，恢复 web 的三个副本和服务 | 8 分钟 |
| 04 失联的集群 | 排查网络故障，恢复所有节点与 web 服务 | 10 分钟 |
| 05 集群健康检查 | 从零搭建集群，交付两个可通过 Service 访问的 Nginx 副本 | 25 分钟 |

- 教学模式提供讲解和可直接运行的示例命令，通关获得一星和 50 XP。
- 练习模式需要手动输入命令，独立通关获得两星和 100 XP。可查看三级提示，使用后本次最高一星，XP 不变。
- 考核模式只显示验收要求，按实际时间倒计时，离开页面不会暂停。按时完成可得三星和 200 XP。
- 模拟器根据当前状态自动验收，允许不同操作顺序。每关按最高 XP 计分，重玩只补差额，保留最高星级和最快用时。
- 每关保存一个当前挑战环境，回到地图后可以继续。重试或切换模式会重建该关环境，保留历史成绩。挑战使用单独的 IndexedDB 和模拟器线程，不会覆盖自由工作台。

## 本地开发

建议使用 Node.js 22 和 npm。在项目目录下执行以下命令。

```sh
npm ci
npm run dev
```

- `npm test` 运行虚拟文件系统、场景、进度、集群安装和任务判定测试。
- `npm run build` 进行类型检查，生成可静态托管的 `dist/` 和上表中的三个离线文件。
- `npm run preview` 预览生产构建。

## GitHub Pages 发布

推送到 `main` 后，[发布工作流](.github/workflows/pages.yml) 会安装锁定版本的依赖、运行测试并构建。全部通过后，GitHub Pages 只发布 `dist/` 的内容。可在 [Actions](https://github.com/Liyuhnag/LabOS/actions/workflows/pages.yml) 查看部署记录，也可以手动触发发布。

## KubeLab 第一个实验

在示例集群的 master 终端中依次执行以下命令。

```sh
kubectl get nodes
kubectl create deployment nginx --image=nginx --replicas=2
kubectl scale deployment nginx --replicas=3
kubectl get pods -l app=nginx -o wide -w
```

当 3 个副本都进入 Running 后按 Ctrl + C 结束动态观察。使用上表中的实际名称替换 POD_NAME，也可通过 Tab 补全。

```sh
kubectl delete pod POD_NAME
kubectl get pods -l app=nginx -o wide -w
```

注意新 Pod 的名称和调度节点，观察集群事件。等副本恢复，再用 Ctrl + C 停止观察并运行以下命令。

```sh
kubectl expose deployment nginx --port=80
curl nginx
```

可尝试在 worker-01 停止 kubelet，切回 master 查看节点及 Pod 的变化。最后回到 worker-01 重启 kubelet。

## KubeLab 模拟范围

- 首版支持单控制平面、多个工作节点。Ubuntu 环境内置软件源、Calico 教学清单和简化的 kubeconfig 配置。输入 `help`、`kubectl help` 查看命令子集。
- 使用虚拟时钟、按就绪工作节点上的 Pod 数量调度、加速驱逐。未实现真实资源竞争与网络栈。暂停会冻结虚拟时间，仍可运行查询或修改期望状态。切换集群后未激活的集群会暂停。
- `-w` 用最新的资源表刷新屏幕。新命令也会结束观察。终端记录和集群事件各保留最近 150 条。
- 镜像拉取、日志、服务响应均由本地代码模拟。使用 `invalid-image` 等故障名称可练习 ImagePullBackOff。不会运行镜像、访问宿主机或向输入的 URL 发送请求。
- KubeLab 没有通用 Shell、任意 YAML 执行或生产级权限模型，不能用于验证实际部署。

## 代码入口

- `src/main.tsx` 负责入口路由，`src/Workbench.tsx` 展示两个实验室和学习记录。`src/shared/` 提供通用的导航、对话框、存储与时间格式化。
- `src/ops/` 提供题库。`system.ts`、`containers.ts`、`observability.ts` 定义普通题，`mixed.ts` 汇总综合题，`bank.ts` 汇总全部题目，`model.ts` 管理取证要求、筛选和判分。新增题目时保留已有题号，每组选项的第一项为正确答案，展示时会打乱顺序。
- `src/ops/trace.ts` 处理 Trace 查询和耗时对比，`TraceOutput.tsx` 在终端显示结果。`traceMonitor.ts`、`traceMixed.ts`、`traceWeb.ts` 按题号提供样本。每条调用链按树的深度优先顺序排列，`parent` 引用从 0 开始的父级下标，`start` 是相对入口的毫秒数。
- `src/linux/LinuxLab.tsx` 和 `src/linux/Console.tsx` 提供 LinuxLab 的学习界面与终端。`catalog.ts` 提供速查和命令索引。`fs.ts`、`shell.ts` 实现文件系统、解析和管道，`fileTools.ts`、`text.ts`、`local.ts` 和 `system.ts` 实现各类命令。`course.ts` 和各场景模块定义课程、随机场景和验收规则，`state.ts`、`useLinux.ts` 管理进度及存档。
- `src/KubeLab.tsx`、`Terminal.tsx`、`Guide.tsx`、`Topology.tsx` 实现 KubeLab 终端、实验手册和拓扑。
- `src/store.ts` 管理 IndexedDB 和 Worker，`src/simulator.worker.ts` 维护虚拟时钟。
- `src/session.ts` 处理终端输入、集群模板和实验判定，`src/machines.ts` 实现 Linux 与 kubeadm 命令。
- `src/engine/` 负责 kubectl、资源输出、调度和副本协调。
- `src/missions.ts` 定义场景、验收条件和提示。`src/campaign.ts` 与 `src/score.ts` 管理挑战状态和计分。`src/useCampaign.ts` 管理关卡路由、独立存档和计时。
