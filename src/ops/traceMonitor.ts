import type { TraceSample } from './trace'

function evaluation(time: string, requestId: string, depth: number): TraceSample {
  return {
    time,
    requestId,
    spans: [
      {
        service: 'prometheus',
        name: 'evaluate QueueHigh',
        start: 0,
        ms: 6,
        attrs: { 'rule.for': '5m' },
        log: 'group=queue rule=QueueHigh',
      },
      {
        service: 'prometheus',
        name: 'query queue_depth > 1000',
        start: 1,
        ms: 4,
        parent: 0,
        attrs: { queue_depth: depth, 'result.series': depth > 1000 ? 1 : 0 },
        log: `series=queue_depth value=${depth}`,
      },
    ],
  }
}

function shop(time: string, requestId: string, pool: 'stable' | 'canary', status: 200 | 503): TraceSample {
  const ms = status === 503 ? 14 : 38
  return {
    time,
    requestId,
    spans: [
      {
        service: 'gateway',
        name: 'GET /items',
        start: 0,
        ms,
        status,
        attrs: { 'upstream.pool': pool },
        log: `route=/items upstream=shop pool=${pool}`,
      },
      {
        service: 'shop',
        name: 'GET /items',
        start: 2,
        ms: ms - 4,
        parent: 0,
        status,
        attrs: { pool },
        error: status === 503 ? 'Service Unavailable' : undefined,
      },
    ],
  }
}

export const monitorTraces: Record<string, TraceSample[]> = {
  'monitor-01': [
    {
      time: '09:05:00.000',
      requestId: 'pay01a',
      spans: [
        {
          service: 'prometheus',
          name: 'scrape pay',
          start: 0,
          ms: 9,
          attrs: { job: 'pay' },
          error: 'HTTP 404',
          log: 'target=http://pay:8080/metrics',
        },
        {
          service: 'pay',
          name: 'GET /metrics',
          start: 2,
          ms: 3,
          parent: 0,
          status: 404,
          attrs: { 'server.port': 8080 },
          log: 'GET /metrics route=unmatched',
        },
      ],
    },
    {
      time: '09:05:00.230',
      requestId: 'pay01b',
      spans: [
        {
          service: 'pay',
          name: 'POST /orders',
          start: 0,
          ms: 46,
          status: 201,
          attrs: { 'server.port': 8080 },
          log: 'POST /orders handler=createOrder',
        },
        { service: 'pay', name: 'INSERT orders', start: 6, ms: 31, parent: 0 },
      ],
    },
    {
      time: '09:05:06.405',
      requestId: 'pay01c',
      spans: [
        {
          service: 'pay',
          name: 'GET /internal/metrics',
          start: 0,
          ms: 8,
          status: 200,
          attrs: { 'server.port': 8080 },
          log: 'GET /internal/metrics client=curl',
        },
        {
          service: 'pay',
          name: 'collect metrics',
          start: 1,
          ms: 5,
          parent: 0,
          attrs: { pay_orders_total: 8291 },
        },
      ],
    },
  ],
  'monitor-02': [
    {
      time: '12:00:02.045',
      requestId: 'search02a',
      spans: [
        { service: 'gateway', name: 'GET /search', start: 0, ms: 38, status: 200, log: 'upstream=search' },
        {
          service: 'search',
          name: 'GET /search',
          start: 3,
          ms: 33,
          parent: 0,
          status: 200,
          attrs: { 'service.instance.id': 'search-01' },
          log: 'http_requests_total increment=1',
        },
        { service: 'search', name: 'index lookup', start: 7, ms: 23, parent: 1 },
      ],
    },
    {
      time: '12:01:58.732',
      requestId: 'search02b',
      spans: [
        { service: 'gateway', name: 'GET /search', start: 0, ms: 36, status: 200, log: 'upstream=search' },
        {
          service: 'search',
          name: 'GET /search',
          start: 2,
          ms: 31,
          parent: 0,
          status: 200,
          attrs: { 'service.instance.id': 'search-01' },
          log: 'http_requests_total increment=1',
        },
        { service: 'search', name: 'index lookup', start: 5, ms: 24, parent: 1 },
      ],
    },
  ],
  'monitor-03': [
    evaluation('10:02:00.000', 'queue03a', 1500),
    evaluation('10:03:00.000', 'queue03b', 900),
    evaluation('10:04:00.000', 'queue03c', 1420),
  ],
  'monitor-04': [
    {
      time: '11:08:46.312',
      requestId: 'order04a',
      spans: [
        { service: 'gateway', name: 'GET /orders', start: 0, ms: 72, status: 200, log: 'upstream=orders' },
        { service: 'orders', name: 'GET /orders', start: 3, ms: 67, parent: 0, status: 200 },
      ],
    },
    {
      time: '11:24:58.150',
      requestId: 'order04b',
      spans: [
        { service: 'gateway', name: 'GET /orders', start: 0, ms: 1356, status: 200, log: 'upstream=orders' },
        { service: 'orders', name: 'GET /orders', start: 3, ms: 1351, parent: 0, status: 200 },
      ],
    },
    {
      time: '11:25:00.000',
      requestId: 'alert04c',
      spans: [
        {
          service: 'prometheus',
          name: 'send alerts',
          start: 0,
          ms: 12,
          attrs: { alertname: 'OrderSlow', service: 'orders' },
          log: 'OrderSlow state=firing receiver=am:9093',
        },
        {
          service: 'alertmanager',
          name: 'POST /api/v2/alerts',
          start: 2,
          ms: 8,
          parent: 0,
          status: 200,
          log: 'ingest alertname=OrderSlow service=orders',
        },
      ],
    },
  ],
  'monitor-05': [
    {
      time: '08:10:03.769',
      requestId: 'backup05a',
      spans: [
        {
          service: 'prometheus',
          name: 'GET /api/v1/query',
          start: 0,
          ms: 6,
          status: 200,
          log: 'query=up{job="backup"}',
        },
        {
          service: 'prometheus',
          name: 'instant query',
          start: 1,
          ms: 3,
          parent: 0,
          attrs: { 'result.type': 'vector', 'result.series': 0 },
        },
      ],
    },
    {
      time: '08:10:13.021',
      requestId: 'backup05b',
      spans: [
        {
          service: 'backup',
          name: 'GET /metrics',
          start: 0,
          ms: 16,
          status: 200,
          attrs: { 'server.port': 9100 },
          log: 'GET /metrics client=curl',
        },
        { service: 'backup', name: 'collect metrics', start: 2, ms: 12, parent: 0 },
      ],
    },
  ],
  'monitor-06': [
    shop('09:58:00.042', 'shop06a', 'stable', 200),
    shop('09:58:00.048', 'shop06b', 'canary', 503),
    shop('09:59:38.701', 'shop06c', 'canary', 200),
  ],
}
