import { incident, goal, file, type Scenario } from './course'
import { makeFS } from './fs'

export function identityScenario(id: number, seed: number): Scenario {
  const name = ['invoice', 'orders', 'gateway'][seed % 3]
  const base = '/srv/' + name
  const guide = base + '/handover.txt'
  if (id === 11) {
    const record = base + '/session.txt'
    const files = { [guide]: '接班记录每行一项，先填写当前有效用户名，再填写主机名。\n' }
    return incident(
      '交接记录缺失',
      '值班交接单中缺少环境信息。核对当前账号的组身份并按 ' + guide + ' 的要求补回记录。',
      makeFS(files),
      [
        goal('读取交接格式说明', 'read', guide),
        goal('确认当前账号和组身份', 'read', '@id:student'),
        file('按说明生成 ' + record, record, 'student\nlinuxlab\n'),
      ],
      '登录账号是 student，宿主名为 linuxlab。分两次写入时，第二次需要追加，才会保留第一行。',
      ['cat ' + guide, 'id', 'whoami > ' + record, 'hostname >> ' + record],
      files,
    )
  }
  if (id === 12) {
    const path = base + '/run.sh'
    const files = { [path]: '#!/bin/sh\necho ready\n' }
    const fs = makeFS(files)
    fs.meta = { [path]: { mode: 0o644 } }
    return incident(
      '启动脚本被拒绝',
      '同步后的脚本 ' + path + ' 无法执行。查看文件属性并按要求修复权限，保留脚本内容。',
      fs,
      [
        goal('检查该脚本的权限与属主信息', 'read', '@stat:' + path),
        {
          text: '属主可读、写、执行，同组可读、执行，其他用户无权限',
          rule: { kind: 'mode', path, mode: 0o750 },
        },
      ],
      '同步后权限变成了 644，属主和所属组都缺少执行权限。750 对应 rwxr-x---。',
      ['stat ' + path, 'chmod 750 ' + path],
      files,
    )
  }
  if (id === 13) {
    const path = base + '/site.conf'
    const files = { [path]: 'server=' + name + '\n' }
    const fs = makeFS(files)
    fs.meta = { [path]: { owner: 'root', group: 'root', mode: 0o600 } }
    return incident(
      '服务账号读不到配置',
      path + ' 仅允许 root 读取。由 root 继续负责维护，通过组权限让 www-data 读取。',
      fs,
      [
        goal('检查配置的属主与访问权限', 'read', '@stat:' + path),
        {
          text: '保留 root 属主，改属 www-data 组',
          rule: { kind: 'owner', path, user: 'root', group: 'www-data' },
        },
        { text: '属主可读写，组内只读，其他用户无权限', rule: { kind: 'mode', path, mode: 0o640 } },
      ],
      'root:root 和 600 只允许管理员访问。交给服务组并按 640 分配权限，可以保留维护权限并让服务读取。',
      ['stat ' + path, 'sudo chgrp www-data ' + path, 'sudo chmod 640 ' + path],
      files,
    )
  }
  if (id === 14) {
    const value = ['blue', 'green', 'canary'][seed % 3]
    const files = { [guide]: '本次运行环境 APP_ENV=' + value + '\n' }
    const fs = makeFS(files)
    fs.variables = { APP_ENV: 'test', DEBUG: '1' }
    return incident(
      '批任务连错环境',
      '检查当前会话的环境变量，按 ' + guide + ' 指定的环境重新设置，并清除调试变量。',
      fs,
      [
        goal('读取交接说明', 'read', guide),
        goal('核对当前环境变量', 'read', '@env'),
        { text: '将 APP_ENV 调整为本次指定值', rule: { kind: 'env', path: 'APP_ENV', value } },
        { text: '移除 DEBUG 变量', rule: { kind: 'env', path: 'DEBUG' } },
      ],
      '旧会话保留了测试环境和调试开关。将 APP_ENV 改为 ' +
        value +
        ' 后还要移除 DEBUG，空字符串仍表示变量已定义。',
      ['cat ' + guide, 'env', 'export APP_ENV=' + value, 'unset DEBUG'],
      files,
    )
  }
  const group = name + '-ops'
  const user = ['lin', 'mei', 'kai'][seed % 3]
  const dir = base + '/shared'
  const files = { [guide]: 'team=' + group + '\nmember=' + user + '\n' }
  const fs = makeFS(files, [dir])
  return incident(
    '新同事无法协作',
    '根据 ' + guide + ' 中的 team 和 member 创建新组和账号，将该组设为新用户的附加组。保留交接文件。',
    fs,
    [
      goal('读取交接单', 'read', guide),
      { text: '为交接单中的账号加入指定的附加组', rule: { kind: 'member', path: user, group } },
      { text: dir + ' 归 root 和该团队组所有', rule: { kind: 'owner', path: dir, user: 'root', group } },
      { text: '属主和组均有全部权限，其他用户无权限', rule: { kind: 'mode', path: dir, mode: 0o770 } },
    ],
    '账号要加入 ' + group + '，共享目录也要交给该组并授予读、写、进入权限。只修改其中一项仍不能协作。',
    [
      'cat ' + guide,
      'sudo groupadd ' + group,
      'sudo useradd -m ' + user,
      'sudo usermod -aG ' + group + ' ' + user,
      'id ' + user,
      'sudo chown root:' + group + ' ' + dir,
      'sudo chmod 770 ' + dir,
    ],
    files,
  )
}
