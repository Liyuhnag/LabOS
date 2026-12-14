import { file, goal, incident, type Scenario } from './course'
import { runFileTool } from './fileTools'
import { makeFS } from './fs'

function cleanLog(seed: number) {
  const names = ['api', 'billing', 'worker']
  const index = seed % names.length
  const stale = '/var/log/' + names[index] + '/batch-' + (100 + (seed % 91)) + '.log'
  const recent = '/var/log/' + names[(index + 1) % 3] + '/batch-' + (120 + (seed % 83)) + '.log'
  const small = '/var/log/' + names[(index + 2) % 3] + '/batch-' + (130 + (seed % 79)) + '.log'
  const keep = { [recent]: 'INFO recent batch\n', [small]: 'INFO previous batch\n' }
  const fs = makeFS({ ...keep, [stale]: 'DEBUG old batch\n' })
  // The large file occupies a few bytes of browser memory. Only its apparent
  // size is inflated for the simulated df, du and find commands.
  const old = Date.UTC(2020, 0, 1)
  fs.meta = {
    [stale]: { size: 24 * 1024 ** 3, mtime: old },
    [recent]: { size: 512 * 1024 ** 2 },
    [small]: { size: 8 * 1024 ** 2, mtime: old },
  }
  return incident(
    '根分区空间告急',
    '监控提示根分区使用率超过 95%。系统本身占用 6 GiB，业务文件应控制在 1 GiB 以内。请核对磁盘和挂载点，检查 /var/log 下的批处理日志。仅清理超过 100 MiB 且至少 8 整天没有修改的日志，保留其余文件。',
    fs,
    [
      goal('核对块设备和挂载点', 'read', '@lsblk'),
      goal('检查文件系统的空间使用情况', 'read', '@df'),
      goal('移除同时符合大小和时间要求的过期日志', 'missing', stale),
      { text: '将根分区的业务文件总量降到 1 GiB 以内', rule: { kind: 'space', path: '/', bytes: 1024 ** 3 } },
    ],
    stale +
      ' 占用了 24 GiB。另一份大日志仍在使用，较小的历史日志也不符合清理条件。将文件移到同一个分区内的其他位置不会释放空间。',
    [
      'lsblk -f',
      'df -h',
      'du -sh /var/log/*',
      'find /var/log -type f -name "*.log" -size +100M -mtime +7',
      'rm ' + stale,
    ],
    keep,
  )
}

function restoreTar(seed: number) {
  const service = ['gateway', 'orders', 'billing'][seed % 3]
  const dir = '/srv/' + service + '/config'
  const backup = '/var/backups/' + service + '-' + (10 + (seed % 89)) + '.tar.gz'
  const main = 'app=' + service + '\nport=' + (8100 + (seed % 99)) + '\n'
  const routes = '/api  ' + service + '\n'
  // Build a source image separate from the incident so the originals and the
  // writer's current timestamps cannot leak into the randomized snapshot.
  const image = makeFS({ 'app.conf': main, 'routes.conf': routes }, ['/var/backups'])
  runFileTool(image, 'tar', ['-czf', backup, 'app.conf', 'routes.conf'])
  const keep = { [backup]: image.files[backup], [dir + '/local.conf']: 'region=west\n' }
  return incident(
    '配置回滚不完整',
    '回滚时丢失了两份配置。请先核对 /var/backups 中归档的内容，再将缺失的文件还原到 ' +
      dir +
      '。保留原始归档和本机的 local.conf。',
    makeFS(keep),
    [
      goal('检查备份归档的成员列表', 'read', '@archive:' + backup),
      file('恢复 ' + dir + '/app.conf', dir + '/app.conf', main),
      file('恢复 ' + dir + '/routes.conf', dir + '/routes.conf', routes),
    ],
    '归档直接包含两个配置文件，解包位置决定了服务能否找到它们。先检查名称，再指定目标目录可避免还原到错误的位置。',
    ['ls /var/backups', 'tar -tzf ' + backup, 'tar -xzf ' + backup + ' -C ' + dir],
    keep,
  )
}

function restoreZip(seed: number) {
  const region = ['north', 'east', 'west'][seed % 3]
  const dir = '/srv/reports/' + region
  const backup = '/var/drop/' + region + '-' + (100 + (seed % 337)) + '.zip'
  const csv = 'region,count\n' + region + ',' + (10 + (seed % 97)) + '\n'
  const note = 'region=' + region + '\nformat=csv\n'
  const image = makeFS({ 'report.csv': csv, 'manifest.txt': note }, ['/var/drop'])
  runFileTool(image, 'gzip', ['report.csv'])
  // ZIP metadata should be reproducible too.
  delete image.meta
  runFileTool(image, 'zip', [backup, 'manifest.txt', 'report.csv.gz'])
  const keep = { [backup]: image.files[backup], [dir + '/previous.csv']: 'region,count\n' + region + ',7\n' }
  return incident(
    '报表导入失败',
    '导入任务只能读取普通 CSV 文件。交付包位于 /var/drop，目标目录是 ' +
      dir +
      '。请确认交付内容，还原清单和可直接读取的报表，保留原始交付包和 previous.csv。',
    makeFS(keep),
    [
      goal('检查交付包中的文件', 'read', '@archive:' + backup),
      file('将 manifest.txt 还原到目标目录', dir + '/manifest.txt', note),
      file('将完整报表还原为 ' + dir + '/report.csv', dir + '/report.csv', csv),
    ],
    'ZIP 中的报表又经过了一次 gzip 压缩。只解开外层归档时，导入程序仍找不到可读的 report.csv。',
    [
      'ls /var/drop',
      'unzip -l ' + backup,
      'unzip ' + backup + ' -d ' + dir,
      'gunzip ' + dir + '/report.csv.gz',
    ],
    keep,
  )
}

export function archiveScenario(id: number, seed: number): Scenario {
  if (id === 16) return cleanLog(seed)
  if (id === 17) return restoreTar(seed)
  if (id === 18) return restoreZip(seed)
  throw new RangeError('未知的空间与归档关卡')
}
