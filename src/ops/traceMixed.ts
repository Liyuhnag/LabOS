import type { TraceSample } from './trace'

function order(time: string, requestId: string, wait: number): TraceSample {
  return {
    time,
    requestId,
    spans: [
      {
        service: 'order-api',
        name: 'GET /orders',
        start: 0,
        ms: wait + 68,
        status: 200,
        attrs: { 'host.name': 'api-02', 'process.pid': 1930 },
        log: 'host=api-02 pid=1930 route=/orders',
      },
      { service: 'order-api', name: 'worker queue', start: 2, ms: wait, parent: 0 },
      {
        service: 'order-api',
        name: 'list orders',
        start: wait + 2,
        ms: 63,
        parent: 0,
        log: `worker=7 wait_ms=${wait}`,
      },
      { service: 'orders-db', name: 'SELECT orders', start: wait + 7, ms: 38, parent: 2 },
    ],
  }
}

function photo(time: string, requestId: string, read: number): TraceSample {
  return {
    time,
    requestId,
    spans: [
      { service: 'edge', name: 'GET /photos/17.jpg', start: 0, ms: read + 29, status: 200 },
      {
        service: 'image-api',
        name: 'GET /photos/17.jpg',
        start: 2,
        ms: read + 23,
        parent: 0,
        status: 200,
        attrs: { 'host.name': 'img-02' },
        log: 'host=img-02 file=/srv/photos/17.jpg',
      },
      {
        service: 'image-api',
        name: 'read file',
        start: 4,
        ms: read,
        parent: 1,
        attrs: { bytes: 1048576 },
      },
      { service: 'image-api', name: 'send response', start: read + 5, ms: 18, parent: 1 },
    ],
  }
}

function rank(time: string, requestId: string, wait: number, batch: number): TraceSample {
  return {
    time,
    requestId,
    spans: [
      {
        service: 'rank-api',
        name: 'GET /rank',
        start: 0,
        ms: wait + 38,
        status: 200,
        attrs: { 'host.name': 'rank-03' },
        log: 'host=rank-03 route=/rank',
      },
      { service: 'rank-api', name: 'worker queue', start: 2, ms: wait, parent: 0 },
      {
        service: 'redis',
        name: 'ZRANGE leaderboard',
        start: wait + 4,
        ms: 5,
        parent: 0,
        attrs: { batch },
        log: `published_batch=${batch} limit=100`,
      },
      { service: 'rank-api', name: 'encode response', start: wait + 11, ms: 19, parent: 0 },
    ],
  }
}

function render(time: string, requestId: string, level: 'INFO' | 'DEBUG'): TraceSample {
  const write = level === 'DEBUG' ? 12 : 1
  return {
    time,
    requestId,
    spans: [
      {
        service: 'renderer',
        name: 'render job',
        start: 0,
        ms: write + 149,
        attrs: { 'host.name': 'worker-07', 'container.name': 'renderer' },
        log: `host=worker-07 format=png level=${level}`,
      },
      { service: 'renderer', name: 'render frame', start: 3, ms: 95, parent: 0 },
      {
        service: 'renderer',
        name: 'write stdout',
        start: 99,
        ms: write,
        parent: 0,
        attrs: { level, bytes: level === 'DEBUG' ? 1310720 : 182 },
      },
      {
        service: 'object-store',
        name: 'PUT /renders',
        start: write + 103,
        ms: 41,
        parent: 0,
        status: 200,
        log: 'bucket=renders content_type=image/png',
      },
    ],
  }
}

function dialFailure(time: string, requestId: string, peer: string): TraceSample {
  return {
    time,
    requestId,
    spans: [
      {
        service: 'edge',
        name: 'GET /orders',
        start: 0,
        ms: 4,
        status: 502,
        attrs: { 'host.name': 'edge-02', 'process.pid': 5830 },
      },
      {
        service: 'edge',
        name: 'dial tcp',
        start: 1,
        ms: 1,
        parent: 0,
        error: 'EMFILE',
        attrs: { peer },
        log: `edge[5830]: http: proxy error: dial tcp ${peer}: socket: too many open files`,
      },
    ],
  }
}

function quote(time: string, requestId: string, pod: string, wait: number): TraceSample {
  return {
    time,
    requestId,
    spans: [
      {
        service: 'quote',
        name: 'POST /quote',
        start: 0,
        ms: wait + 75,
        status: 200,
        attrs: { 'k8s.pod.name': pod, 'k8s.node.name': 'node-4', 'k8s.namespace.name': 'shop' },
        log: `pod=${pod} node=node-4 items=3`,
      },
      { service: 'quote', name: 'worker queue', start: 2, ms: wait, parent: 0 },
      {
        service: 'price-api',
        name: 'GET /prices',
        start: wait + 4,
        ms: 51,
        parent: 0,
        status: 200,
        log: `caller=${pod} items=3`,
      },
      { service: 'quote', name: 'apply rules', start: wait + 58, ms: 12, parent: 0 },
    ],
  }
}

function search(time: string, requestId: string, host: string, score: number): TraceSample {
  const timeout = score + 40 >= 500
  return {
    time,
    requestId,
    spans: [
      {
        service: 'search',
        name: 'GET /search',
        start: 0,
        ms: score + 40,
        ...(timeout ? { error: 'deadline exceeded' } : { status: 200 }),
        attrs: { 'host.name': host, 'deadline.ms': 500 },
        log: `host=${host} deadline_ms=500`,
      },
      { service: 'index', name: 'lookup', start: 3, ms: 28, parent: 0, attrs: { hits: 200 } },
      {
        service: 'search',
        name: 'score hits',
        start: 34,
        ms: score,
        parent: 0,
        log: `host=${host} hits=200`,
      },
    ],
  }
}

export const mixedTraces: Record<string, TraceSample[]> = {
  'mixed-01': [
    order('10:14:58.330', 'ord15', 611),
    order('10:05:01.578', 'ord05', 478),
    order('10:00:00.260', 'ord00', 9),
  ],
  'mixed-02': [photo('03:14:59.401', 'pic15', 3), photo('03:00:00.142', 'pic00', 11)],
  'mixed-03': [
    rank('12:15:29.631', 'rank15', 292, 121),
    rank('12:14:29.940', 'rank14', 5, 121),
    rank('12:10:29.654', 'rank10', 281, 120),
  ],
  'mixed-04': [render('14:14:59.145', 'job15', 'DEBUG'), render('14:04:58.573', 'job05', 'INFO')],
  'mixed-05': [
    dialFailure('10:14:59.176', 'edge59', '10.2.1.9:8080'),
    dialFailure('10:14:56.230', 'edge56', '10.2.1.8:8080'),
    {
      time: '10:09:59.360',
      requestId: 'edge10',
      spans: [
        {
          service: 'edge',
          name: 'GET /orders',
          start: 0,
          ms: 54,
          status: 200,
          attrs: { 'host.name': 'edge-02', 'process.pid': 5830 },
          log: 'edge[5830]: upstream=10.2.1.9:8080',
        },
        { service: 'edge', name: 'dial tcp', start: 1, ms: 2, parent: 0, attrs: { peer: '10.2.1.9:8080' } },
        { service: 'order-api', name: 'GET /orders', start: 4, ms: 46, parent: 0, status: 200 },
      ],
    },
  ],
  'mixed-06': [
    quote('16:14:59.544', 'gray15', 'quote-gray-0', 341),
    quote('16:14:59.545', 'blue15', 'quote-blue-0', 7),
    quote('16:04:59.319', 'gray05', 'quote-gray-0', 9),
  ],
  'mixed-07': [
    search('16:14:59.410', 'vm15a', 'search-a', 492),
    search('16:14:59.414', 'vm15b', 'search-b', 23),
    search('16:04:59.391', 'vm05a', 'search-a', 27),
  ],
  'mixed-08': [
    {
      time: '16:44:49.128',
      requestId: 'ac17',
      spans: [
        {
          service: 'stock-proxy',
          name: 'GET /detail',
          start: 0,
          ms: 912,
          status: 503,
          attrs: { 'host.name': 'stock-01', 'process.pid': 4201, 'service.version': 'r18' },
          log: 'host=stock-01 pid=4201 route=/detail release=r18',
        },
        { service: 'stock-proxy', name: 'worker queue', start: 2, ms: 876, parent: 0 },
        // The offsets match the four outbound.log timestamps for rid=ac17.
        ...[1, 2, 3, 4].map((attempt) => ({
          service: 'stock-api',
          name: 'GET /stock',
          start: 882 + (attempt - 1) * 8,
          ms: 5,
          parent: 0,
          status: 429,
          attrs: { attempt, 'Retry-After': 2 },
          log: `client.pid=4201 attempt=${attempt} status=429 Retry-After=2`,
        })),
      ],
    },
    {
      time: '16:44:50.041',
      requestId: 'bb38',
      spans: [
        {
          service: 'stock-proxy',
          name: 'GET /list',
          start: 0,
          ms: 43,
          status: 200,
          attrs: { 'host.name': 'stock-01', 'process.pid': 4202, 'service.version': 'r18' },
          log: 'host=stock-01 pid=4202 route=/list release=r18',
        },
        {
          service: 'stock-api',
          name: 'GET /stock',
          start: 6,
          ms: 31,
          parent: 0,
          status: 200,
          attrs: { attempt: 1 },
          log: 'client.pid=4202 attempt=1 status=200',
        },
      ],
    },
    {
      time: '16:30:00.365',
      requestId: 'ac01',
      spans: [
        {
          service: 'stock-proxy',
          name: 'GET /detail',
          start: 0,
          ms: 52,
          status: 200,
          attrs: { 'host.name': 'stock-01' },
          log: 'host=stock-01 route=/detail',
        },
        { service: 'stock-proxy', name: 'worker queue', start: 2, ms: 5, parent: 0 },
        {
          service: 'stock-api',
          name: 'GET /stock',
          start: 9,
          ms: 38,
          parent: 0,
          status: 200,
          attrs: { attempt: 1 },
        },
      ],
    },
  ],
}
