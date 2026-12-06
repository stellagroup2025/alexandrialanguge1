'use client'

import { useState } from 'react'
import { Loader2, Pencil, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addTeamMemberAction, setMemberAccessAction, updateTeamMemberAction } from '@/app/admin/actions/team'
import { canToggleAccess, ROLE_LABEL, type Role } from '@/lib/admin/roles'
import type { TeamMember } from '@/lib/admin/queries'
import { Field, NativeSelect, StatusPill } from './ui'
import { useServerAction } from './use-server-action'
import { useI18n } from './i18n'

type StaffRole = 'manager' | 'teacher'

/**
 * Ajustes → Equipo. La cuenta maestra añade perfiles y cambia roles; la
 * gerencia ve el equipo y puede quitar o devolver el acceso a los profesores.
 */
export function TeamSettings({ members, me }: { members: TeamMember[]; me: Role }) {
  const { t } = useI18n()
  const [adding, setAdding] = useState(false)

  return (
    <div className='space-y-2'>
      <ul className='divide-y rounded-xl border bg-white'>
        {members.map((m) => (
          <MemberRow key={m.user_id} member={m} me={me} />
        ))}
      </ul>
      {me === 'owner' &&
        (adding ? (
          <AddMemberForm onDone={() => setAdding(false)} />
        ) : (
          <Button variant='outline' className='h-10 rounded-full' onClick={() => setAdding(true)}>
            <UserPlus aria-hidden /> {t('Añadir persona')}
          </Button>
        ))}
    </div>
  )
}

function MemberRow({ member: m, me }: { member: TeamMember; me: Role }) {
  const { run, pending } = useServerAction()
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const name = m.display_name || m.email
  const canToggle = canToggleAccess(me, m.role, m.is_me)
  const canEdit = me === 'owner' && m.role !== 'owner' && !m.is_me

  async function toggle() {
    const enabled = !!m.disabled_at
    if (!enabled && !window.confirm(t('¿Quitar el acceso al panel a {name}? No se borra nada y se lo puedes devolver.', { name }))) return
    await run(() => setMemberAccessAction({ userId: m.user_id, enabled }), {
      success: enabled ? t('{name} vuelve a tener acceso.', { name }) : t('{name} ya no puede entrar al panel.', { name }),
    })
  }

  return (
    <li className='p-3 text-sm space-y-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <div className='min-w-0 flex-1'>
          <p className='font-medium truncate'>
            {name}
            {m.is_me && <span className='text-muted-foreground font-normal'> {t('(tú)')}</span>}
          </p>
          {m.display_name && <p className='text-xs text-muted-foreground truncate'>{m.email}</p>}
        </div>
        <StatusPill tone='info'>{t(ROLE_LABEL[m.role])}</StatusPill>
        {m.disabled_at ? <StatusPill tone='neutral'>Sin acceso</StatusPill> : <StatusPill tone='success'>Con acceso</StatusPill>}
      </div>
      {(canEdit || canToggle) && !editing && (
        <div className='flex flex-wrap gap-2'>
          {canEdit && (
            <Button variant='outline' size='sm' className='h-9 rounded-full' onClick={() => setEditing(true)}>
              <Pencil aria-hidden /> {t('Cambiar nombre o rol')}
            </Button>
          )}
          {canToggle && (
            <Button variant='outline' size='sm' className='h-9 rounded-full' disabled={pending} onClick={toggle}>
              {pending && <Loader2 className='animate-spin' />}
              {m.disabled_at ? t('Devolver acceso') : t('Quitar acceso')}
            </Button>
          )}
        </div>
      )}
      {editing && (
        <MemberForm
          initial={{ displayName: m.display_name ?? '', role: m.role === 'manager' ? 'manager' : 'teacher' }}
          submitLabel={t('Guardar')}
          onCancel={() => setEditing(false)}
          onSubmit={async (v) => {
            const r = await run(() => updateTeamMemberAction({ userId: m.user_id, ...v }), { success: 'Cambios guardados.' })
            if (r?.ok) setEditing(false)
          }}
        />
      )}
    </li>
  )
}

function AddMemberForm({ onDone }: { onDone: () => void }) {
  const { run } = useServerAction()
  const { t } = useI18n()
  const [email, setEmail] = useState('')

  return (
    <div className='rounded-xl border bg-white p-4 space-y-3 text-sm'>
      <p className='text-muted-foreground'>
        {t('Primero crea su cuenta de acceso en Supabase → Authentication → Users →')} <strong>Add user → Create new user</strong>
        {t(', con su email, una contraseña provisional y «Auto confirm user» marcado. Después añádela aquí.')}
      </p>
      <Field label='Email de su cuenta' htmlFor='team-email'>
        <Input id='team-email' type='email' value={email} onChange={(e) => setEmail(e.target.value)} className='h-11' />
      </Field>
      <MemberForm
        initial={{ displayName: '', role: 'teacher' }}
        submitLabel={t('Añadir')}
        onCancel={onDone}
        onSubmit={async (v) => {
          const r = await run(() => addTeamMemberAction({ email, ...v }), { success: t('{name} ya puede entrar al panel.', { name: v.displayName }) })
          if (r?.ok) onDone()
        }}
      />
    </div>
  )
}

function MemberForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: { displayName: string; role: StaffRole }
  submitLabel: string
  onSubmit: (v: { displayName: string; role: StaffRole }) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useI18n()
  const [v, setV] = useState(initial)
  const [busy, setBusy] = useState(false)

  return (
    <form
      className='space-y-3'
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await onSubmit(v)
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Nombre' htmlFor='team-name'>
          <Input id='team-name' value={v.displayName} onChange={(e) => setV({ ...v, displayName: e.target.value })} className='h-11' />
        </Field>
        <Field label='Rol' htmlFor='team-role' hint={v.role === 'manager' ? t('Ve las clases de todos y gestiona los ajustes.') : t('Sólo ve sus alumnos, clases y cobros.')}>
          <NativeSelect id='team-role' value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as StaffRole })}>
            <option value='teacher'>{t(ROLE_LABEL.teacher)}</option>
            <option value='manager'>{t(ROLE_LABEL.manager)}</option>
          </NativeSelect>
        </Field>
      </div>
      <div className='flex gap-2'>
        <Button type='submit' className='h-10 rounded-full' disabled={busy}>
          {busy && <Loader2 className='animate-spin' />} {submitLabel}
        </Button>
        <Button type='button' variant='ghost' className='h-10 rounded-full' onClick={onCancel}>
          {t('Cancelar')}
        </Button>
      </div>
    </form>
  )
}
