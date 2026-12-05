import Image from 'next/image'

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className='min-h-screen flex items-center justify-center px-4 py-10 bg-gradient-to-b from-white to-rose-light'>
      <div className='w-full max-w-sm rounded-2xl border bg-white p-6 sm:p-8 shadow-sm'>
        <div className='flex flex-col items-center text-center mb-6'>
          <Image src='/LogoAlexandria.png' alt='Alexandria Language' width={56} height={56} priority className='w-14 h-14 object-contain mb-3' />
          <h1 className='text-xl font-semibold'>{title}</h1>
          {subtitle && <p className='text-sm text-muted-foreground mt-1'>{subtitle}</p>}
        </div>
        {children}
      </div>
    </main>
  )
}
