/**
 * Who uses the logos, API, downloads and MCP, from Analytics Engine (kept for three months).
 * Usage: pnpm usage:report [--days 7]
 */
import {
  cloudflareApiAuthHeaders,
  resolveCloudflareApiCredentials,
} from '../lib/cloudflare-api-auth.ts'
import { USAGE_COLUMNS } from '../lib/usage-events.ts'

const DATASET = 'loguitos_usage'
const MAX_DAYS = 90

type Column = (typeof USAGE_COLUMNS)[number]

const REPORTS: { title: string; columns: Column[]; where?: string }[] = [
  { title: 'Totales', columns: ['kind', 'client_type'] },
  { title: 'Sitios que usan los logos', columns: ['source'], where: "kind = 'logo'" },
  { title: 'Logos más pedidos (sin bots)', columns: ['item', 'format'], where: "kind = 'logo' AND client_type != 'bot'" },
  { title: 'Caché de los logos', columns: ['cache'], where: "kind = 'logo'" },
  { title: 'Clientes de la API', columns: ['client_type', 'client', 'source'], where: "kind = 'api'" },
  { title: 'Descargas (sin bots)', columns: ['item', 'format'], where: "kind = 'download' AND client_type != 'bot'" },
  { title: 'Herramientas MCP', columns: ['via', 'item', 'client'], where: "kind = 'mcp'" },
]

export function reportSql(columns: Column[], days: number, where?: string): string {
  const blob = (column: Column) => `blob${USAGE_COLUMNS.indexOf(column) + 1}`
  const filter = where?.replace(/\b[a-z_]+(?= !?= )/g, (name) => blob(name as Column))
  return [
    `SELECT ${columns.map((c) => `${blob(c)} AS ${c}`).join(', ')}, SUM(_sample_interval) AS pedidos`,
    `FROM ${DATASET}`,
    `WHERE timestamp > NOW() - INTERVAL '${days}' DAY${filter ? ` AND ${filter}` : ''}`,
    `GROUP BY ${columns.join(', ')}`,
    'ORDER BY pedidos DESC',
    'LIMIT 20',
  ].join('\n')
}

function parseDays(args: string[]): number {
  const index = args.indexOf('--days')
  if (index === -1) return 7
  const days = Number(args[index + 1])
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw new Error(`--days tiene que ser un entero entre 1 y ${MAX_DAYS}`)
  }
  return days
}

async function main() {
  const days = parseDays(process.argv.slice(2))
  const auth = resolveCloudflareApiCredentials()
  if (!auth) {
    throw new Error('Faltan CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN (permiso Account Analytics Read)')
  }

  console.log(`Uso de Loguitos, últimos ${days} días`)
  for (const { title, columns, where } of REPORTS) {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${auth.accountId}/analytics_engine/sql`,
      { method: 'POST', headers: cloudflareApiAuthHeaders(auth), body: reportSql(columns, days, where) },
    )
    if (!res.ok) {
      throw new Error(`Analytics Engine respondió ${res.status}: ${(await res.text()).slice(0, 300)}`)
    }
    const { data } = (await res.json()) as { data: Record<string, string | number>[] }
    console.log(`\n${title}`)
    if (data.length === 0) console.log('  (sin datos)')
    for (const row of data) {
      const labels = columns.map((column) => row[column] || '-').join('  ')
      console.log(`  ${String(row.pedidos).padStart(7)}  ${labels}`)
    }
  }
}

if (process.argv[1]?.endsWith('usage-report.mts')) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
