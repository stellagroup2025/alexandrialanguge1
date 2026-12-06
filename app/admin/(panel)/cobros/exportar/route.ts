import { NextResponse, type NextRequest } from 'next/server'
import { getActionContext } from '@/lib/admin/context'
import { addDays, isIsoDate, localRangeUtc, zonedParts } from '@/lib/admin/dates'
import { centsToCsv, toCsv } from '@/lib/admin/csv'
import { PAYMENT_METHOD_LABEL } from '@/lib/admin/labels'

/** Exportación CSV de cobros y devoluciones de un periodo (para la gestoría). */
export async function GET(request: NextRequest) {
  const ctx = await getActionContext()
  if (!ctx) return new NextResponse('No autorizado', { status: 401 })

  const from = request.nextUrl.searchParams.get('from')
  const to = request.nextUrl.searchParams.get('to')
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) {
    return new NextResponse('Rango de fechas no válido', { status: 400 })
  }
  const range = localRangeUtc(from, addDays(to, 1), ctx.timezone)

  const [payments, refunds] = await Promise.all([
    ctx.supabase
      .from('payments')
      .select('id, received_at, amount_cents, method, notes, voided_at, void_reason, students(first_name, last_name, payer_name)')
      .eq('workspace_id', ctx.workspaceId)
      .gte('received_at', range.from)
      .lt('received_at', range.to)
      .order('received_at'),
    ctx.supabase
      .from('charges')
      .select('id, created_at, amount_cents, description, voided_at, students(first_name, last_name, payer_name)')
      .eq('workspace_id', ctx.workspaceId)
      .eq('kind', 'refund')
      .gte('created_at', range.from)
      .lt('created_at', range.to)
      .order('created_at'),
  ])
  if (payments.error || refunds.error) return new NextResponse('Error al generar el CSV', { status: 500 })

  type Row = (string | number | null)[]
  const rows: Row[] = []
  for (const p of payments.data ?? []) {
    const local = zonedParts(p.received_at, ctx.timezone)
    const isMoney = p.method !== 'adjustment' && p.method !== 'opening_balance'
    rows.push([
      local.date,
      local.time,
      isMoney ? 'Cobro' : 'Ajuste (no es cobro)',
      [p.students?.first_name, p.students?.last_name].filter(Boolean).join(' '),
      p.students?.payer_name ?? '',
      PAYMENT_METHOD_LABEL[p.method],
      centsToCsv(p.amount_cents),
      p.voided_at ? `ANULADO: ${p.void_reason ?? ''}` : 'Vigente',
      p.notes ?? '',
      p.id,
    ])
  }
  for (const r of refunds.data ?? []) {
    const local = zonedParts(r.created_at, ctx.timezone)
    rows.push([
      local.date,
      local.time,
      'Devolución',
      [r.students?.first_name, r.students?.last_name].filter(Boolean).join(' '),
      r.students?.payer_name ?? '',
      '',
      centsToCsv(-r.amount_cents),
      r.voided_at ? 'ANULADO' : 'Vigente',
      r.description,
      r.id,
    ])
  }
  rows.sort((a, b) => `${a[0]} ${a[1]}`.localeCompare(`${b[0]} ${b[1]}`))

  const csv = toCsv(
    ['Fecha', 'Hora', 'Tipo', 'Alumno', 'Responsable de pago', 'Método', 'Importe (EUR)', 'Estado', 'Concepto / nota', 'Referencia'],
    rows,
  )
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="cobros_${from}_${to}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
