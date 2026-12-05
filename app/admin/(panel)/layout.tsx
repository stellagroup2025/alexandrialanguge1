import { requireAdmin } from '@/lib/admin/context'
import { AdminShell } from '@/components/admin/admin-shell'

// Datos personales y financieros: nunca se cachean ni se prerenderizan.
export const dynamic = 'force-dynamic'

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAdmin()
  return <AdminShell workspaceName={ctx.settings.business_name || ctx.workspaceName}>{children}</AdminShell>
}
