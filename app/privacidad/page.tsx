import type React from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import Header from '@/components/header'

export const metadata: Metadata = {
  title: 'Política de privacidad · Alexandria Language',
  description: 'Cómo trata Alexandria Language los datos personales de su web y de su panel de clases.',
}

const CONTACT_EMAIL = 'contacto@alexandrialanguage.com'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className='space-y-3'>
      <h2 className='text-2xl font-bold text-charcoal-dark'>{title}</h2>
      <div className='space-y-3 text-charcoal leading-relaxed'>{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  return (
    <div className='bg-white min-h-screen'>
      <Header />

      <main className='container mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16'>
        <article className='max-w-3xl mx-auto space-y-10'>
          <header className='space-y-3'>
            <h1 className='text-4xl sm:text-5xl font-bold text-charcoal-dark'>Política de privacidad</h1>
            <p className='text-charcoal'>Última actualización: 7 de diciembre de 2026</p>
          </header>

          <Section title='Quién es responsable de tus datos'>
            <p>
              Alexandria Language (Stella Group). Para cualquier cuestión sobre tus datos puedes escribirnos a{' '}
              <a className='text-pastel-red underline' href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          </Section>

          <Section title='Qué datos tratamos y para qué'>
            <p>
              <strong>Formulario de contacto.</strong> Nombre, email, teléfono y el mensaje que nos envías, para
              responderte e informarte sobre nuestras clases. No guardamos tu dirección IP: sólo una huella anónima que
              cambia cada día y sirve para evitar envíos masivos.
            </p>
            <p>
              <strong>Alumnos.</strong> Los datos necesarios para organizar las clases y su facturación: nombre, datos de
              contacto, horarios, asistencia, cobros y, en su caso, el enlace de la videollamada.
            </p>
            <p>
              <strong>Profesoras.</strong> Los datos de su cuenta para entrar en el panel de gestión de clases.
            </p>
          </Section>

          <Section title='Google Calendar'>
            <p>
              Las profesoras pueden conectar, si quieren, su cuenta de Google para que las clases del panel aparezcan
              en su Google Calendar. Para ello el panel pide un único permiso:{' '}
              <em>crear calendarios secundarios y gestionar los eventos de esos calendarios</em>.
            </p>
            <ul className='list-disc pl-6 space-y-2'>
              <li>
                El panel crea un calendario llamado «Clases» y sólo escribe en él: la hora de cada clase, el nombre del
                alumno o grupo y el enlace de la videollamada.
              </li>
              <li>
                <strong>No lee ni modifica el resto de calendarios ni eventos</strong> de la cuenta de Google, ni
                ningún otro dato de esa cuenta.
              </li>
              <li>
                Guardamos el email de la cuenta de Google conectada y la autorización de acceso, cifrada. No la
                compartimos con nadie ni la usamos para nada más que mantener ese calendario al día.
              </li>
              <li>
                Al desconectar Google Calendar desde el panel se borra el calendario «Clases», se retira la
                autorización y se elimina lo que guardábamos. También se puede retirar en cualquier momento desde{' '}
                <a
                  className='text-pastel-red underline'
                  href='https://myaccount.google.com/permissions'
                  target='_blank'
                  rel='noopener noreferrer'
                >
                  la configuración de la cuenta de Google
                </a>
                .
              </li>
            </ul>
            <p>
              El uso y la transferencia a cualquier otra aplicación de la información recibida de las API de Google se
              ajustarán a la{' '}
              <a
                className='text-pastel-red underline'
                href='https://developers.google.com/terms/api-services-user-data-policy'
                target='_blank'
                rel='noopener noreferrer'
              >
                Política de Datos de Usuario de los Servicios de API de Google
              </a>
              , incluidos los requisitos de Uso Limitado.
            </p>
          </Section>

          <Section title='Base legal'>
            <p>
              Tu consentimiento al escribirnos o al conectar una cuenta de Google, y la relación que tenemos contigo
              como alumno o profesora para poder dar y cobrar las clases.
            </p>
          </Section>

          <Section title='Con quién se comparten'>
            <p>
              No vendemos ni cedemos tus datos. Sólo los tratan, por cuenta nuestra, los servicios técnicos que
              necesitamos para funcionar: Supabase (base de datos, alojada en la Unión Europea), Vercel (alojamiento de
              la web) y, si se usan, Google (Calendar y Meet) y Zoom (videollamadas). Cuando alguno de ellos trata datos
              fuera de la Unión Europea lo hace con las garantías que exige el RGPD.
            </p>
          </Section>

          <Section title='Cuánto tiempo los guardamos'>
            <p>
              Mientras dure la relación con la academia y, después, el tiempo que exijan las obligaciones legales (por
              ejemplo, las fiscales). Los mensajes del formulario que no lleguen a ser una relación con la academia se
              pueden borrar cuando lo pidas.
            </p>
          </Section>

          <Section title='Tus derechos'>
            <p>
              Puedes pedir acceder a tus datos, corregirlos, borrarlos, limitar su uso, oponerte a él o llevártelos,
              escribiendo a{' '}
              <a className='text-pastel-red underline' href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              . Si crees que no los tratamos bien, puedes reclamar ante la{' '}
              <a
                className='text-pastel-red underline'
                href='https://www.aepd.es'
                target='_blank'
                rel='noopener noreferrer'
              >
                Agencia Española de Protección de Datos
              </a>
              .
            </p>
          </Section>

          <Section title='Cookies'>
            <p>
              Esta web no usa cookies de publicidad ni de analítica. El panel de clases sólo usa las cookies técnicas
              necesarias para mantener la sesión iniciada.
            </p>
          </Section>

          <p className='pt-4'>
            <Link href='/' className='text-pastel-red underline'>
              Volver al inicio
            </Link>
          </p>
        </article>
      </main>
    </div>
  )
}
