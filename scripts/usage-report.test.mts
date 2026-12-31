import assert from 'node:assert/strict'
import test from 'node:test'
import { reportSql } from './usage-report.mts'

test('reportSql maps column names to blobs, also inside the filter', () => {
  assert.equal(
    reportSql(['item', 'format'], 30, "kind = 'logo' AND client_type != 'bot'"),
    `SELECT blob2 AS item, blob3 AS format, SUM(_sample_interval) AS pedidos
FROM loguitos_usage
WHERE timestamp > NOW() - INTERVAL '30' DAY AND blob1 = 'logo' AND blob5 != 'bot'
GROUP BY item, format
ORDER BY pedidos DESC
LIMIT 20`,
  )
})
