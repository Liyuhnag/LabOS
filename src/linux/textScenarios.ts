import { incident, file, goal, type Scenario } from './course'
import { makeFS } from './fs'

const lines = (rows: string[]) => rows.join('\n') + '\n'

function errors(seed: number) {
  const service = ['orders', 'delivery', 'billing'][seed % 3]
  const log = '/var/log/' + service + '.log'
  const total = 2 + (seed % 4)
  const failures = new Set(Array.from({ length: total }, (_, i) => 2 + i * 4 + (seed % 2)))
  const events = Array.from({ length: 24 }, (_, i) => {
    const message = failures.has(i) ? 'ERROR queue timeout' : i % 3 === 0 ? 'WARN retry' : 'INFO done'
    return '09:' + String(i).padStart(2, '0') + ':00 ' + message + ' job=' + (100 + i + (seed % 70))
  })
  const original = { [log]: lines(events) }
  return incident(
    '队列处理失败',
    service +
      ' 队列出现超时，值班记录把正常请求、重试和失败混在了一起。保留原始日志 ' +
      log +
      '，把失败记录和总数分别交给值班同事。',
    makeFS(original),
    [
      file(
        '将所有 ERROR 行原样写入 ~/errors.log，保持原顺序',
        '/home/student/errors.log',
        lines(events.filter((_, i) => failures.has(i))),
      ),
      file('将 ERROR 行数写入 ~/count.txt，只保留一个整数和换行', '/home/student/count.txt', total + '\n'),
    ],
    '队列有 ' + total + ' 次超时。WARN 表示发生重试，只有 ERROR 算入本次失败报告。',
    [
      'head -n 5 ' + log,
      'tail -n 5 ' + log,
      'grep ERROR ' + log + ' > ~/errors.log',
      'wc -l ~/errors.log',
      'grep -c ERROR ' + log + ' > ~/count.txt',
    ],
    original,
  )
}

function duplicates(seed: number) {
  const team = ['blue', 'green', 'orange'][seed % 3]
  const source = '/srv/roster/' + team + '.csv'
  const members = ['Lin', 'Mira', 'Tao', 'Jin', 'Alex', 'Sam']
  const names = Array.from({ length: 3 + (seed % 3) }, (_, i) => members[(i + seed) % members.length])
  const entries = [names[1], ...names, names[0].toUpperCase(), names[1].toLowerCase()]
  const original = { [source]: lines(entries.map((name, i) => name + ',' + team + '-' + ((i % 2) + 1))) }
  const normalized = names.map((n) => n.toLowerCase()).sort()
  return incident(
    '同一成员收到多份通知',
    '两个班次的名单合并到了 ' +
      source +
      '。每行依次是姓名、班次，以逗号分隔，没有表头。姓名大小写不区分，通知名单只需保留一份姓名。请保留原文件。',
    makeFS(original),
    [
      goal('查看原始名单，确认姓名所在列', 'read', source),
      file(
        '在 ~/members.txt 中每行放一个小写姓名，去重后按字母升序排列',
        '/home/student/members.txt',
        lines(normalized),
      ),
    ],
    '源文件中同一姓名可能来自两个班次，大小写也不统一。先统一大小写，再排序，能让重复姓名排在一起。最终应有 ' +
      names.length +
      ' 人。',
    ['cat ' + source, 'cut -d, -f1 ' + source + ' | tr A-Z a-z | sort | uniq > ~/members.txt'],
    original,
  )
}

function routes(seed: number) {
  const name = ['search', 'catalog', 'invoice'][seed % 3]
  const root = '/srv/' + name
  const port = 8100 + (seed % 57)
  const old = 9000 + (seed % 57)
  const manifest = root + '/release.csv'
  const live = root + '/routes.csv'
  const current = 'health,8080\n' + name + ',' + port + '\nmetrics,9090\n'
  const original = { [manifest]: current }
  return incident(
    '路由表仍指向旧端口',
    '服务 ' +
      name +
      ' 切换端口后，路由表没有同步。' +
      root +
      ' 下 release.csv 是可信发布清单，routes.csv 是当前路由表。两份文件每行均为服务名、端口，以逗号分隔。保留发布清单。',
    makeFS({ ...original, [live]: current.replace(',' + port, ',' + old) }),
    [
      file('修正 routes.csv，让它与发布清单完全一致', live, current),
      file(
        '将 ' + name + ' 的正确端口写入 ~/port.txt，只保留端口号和换行',
        '/home/student/port.txt',
        port + '\n',
      ),
    ],
    name +
      ' 的路由仍使用 ' +
      old +
      ' 端口，发布清单要求 ' +
      port +
      '。修改后可单独导出该服务的端口，避免把健康检查和监控端口混入结果。',
    [
      'cd ' + root,
      'diff release.csv routes.csv',
      "sed -i 's/," + old + '/,' + port + "/' routes.csv",
      'awk -F, \'$1 == "' + name + '" {print $2}\' routes.csv | tee ~/port.txt',
    ],
    original,
  )
}

function settings(seed: number) {
  const app = ['reports', 'billing', 'photos'][seed % 3]
  const root = '/opt/' + app
  const port = 7100 + (seed % 201)
  const mode = ['staging', 'production', 'preview'][Math.floor(seed / 3) % 3]
  const log = root + '/boot.log'
  const config = root + '/app.env'
  const original = {
    [log]:
      'INFO previous deployment port=6000 mode=debug\nINFO current deployment port=' +
      port +
      ' mode=' +
      mode +
      '\nERROR app.env is incomplete\n',
  }
  return incident(
    '启动配置被截断',
    app +
      ' 无法启动。' +
      log +
      ' 记录了上次和当前部署的参数。请依据当前部署恢复 ' +
      config +
      '，保留原始日志。配置区分大小写。',
    makeFS({ ...original, [config]: 'PORT=\n' }),
    [
      goal('查看启动日志，确认当前部署参数', 'read', log),
      file(
        'app.env 只保留两行，第一行为 PORT=端口号，第二行为 MODE=运行模式。每行末尾换行，等号两侧无空格',
        config,
        'PORT=' + port + '\nMODE=' + mode + '\n',
      ),
    ],
    'app.env 在写入时中断。current deployment 对应本次发布，端口为 ' +
      port +
      '，运行模式为 ' +
      mode +
      '。也可以用编辑器直接保存这两行。',
    [
      'cd ' + root,
      'cat boot.log',
      'cat app.env',
      'echo PORT=' + port + ' > app.env',
      'echo MODE=' + mode + ' >> app.env',
    ],
    original,
  )
}

function requests(seed: number) {
  const paths = ['/api/orders', '/api/search', '/api/payments', '/api/cart', '/api/users']
  const ranked = Array.from({ length: 3 }, (_, i) => ({
    path: paths[(seed + i) % paths.length],
    count: 5 - i * 2 + (seed % 2),
  }))
  const status = ['503', '502', '504'][seed % 3]
  const log = '/var/log/access.log'
  const events: string[] = []
  for (let i = 0; i < ranked[0].count; i++) {
    for (const item of ranked) {
      if (i < item.count) events.push(status + ' ' + item.path)
    }
    events.push('200 ' + ranked[2].path, '404 /old')
  }
  const original = {
    [log]: lines(events.map((entry, i) => '11:' + String(i).padStart(2, '0') + ':00 ' + entry)),
  }
  return incident(
    '接口故障告警集中爆发',
    '告警系统只报出了 HTTP ' +
      status +
      '。' +
      log +
      ' 的三列依次为时间、状态码和请求路径，列间用空格分隔。保留访问日志，找出最需要优先恢复的接口。',
    makeFS(original),
    [
      file(
        '仅统计 ' +
          status +
          '，将各路径和次数按次数降序写入 ~/report.txt。每行按「路径 次数」排列，中间一个空格，不加表头',
        '/home/student/report.txt',
        lines(ranked.map((item) => item.path + ' ' + item.count)),
      ),
      file(
        '将出现次数最多的故障路径单独写入 ~/priority.txt，末尾换行',
        '/home/student/priority.txt',
        ranked[0].path + '\n',
      ),
    ],
    ranked[0].path +
      ' 返回 ' +
      status +
      ' 共 ' +
      ranked[0].count +
      ' 次。统计所有状态码会混入成功请求，改变处理优先级。',
    [
      'head ' + log,
      "grep ' " +
        status +
        " ' " +
        log +
        " | awk '{print $3}' | sort | uniq -c | sort -nr | awk '{print $2, $1}' > ~/report.txt",
      'cat ~/report.txt',
      "head -n 1 ~/report.txt | cut -d ' ' -f1 > ~/priority.txt",
    ],
    original,
  )
}

export function textScenario(id: number, seed: number): Scenario {
  const build = [errors, duplicates, routes, settings, requests][id - 6]
  if (!build) throw new RangeError('未知的文本处理关卡')
  return build(seed)
}
