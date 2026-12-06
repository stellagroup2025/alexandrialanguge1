/**
 * Email desde el correo de la profesora: el panel abre Gmail (o su app de
 * correo) con el mensaje escrito y es ella quien lo envía. El panel no envía
 * correos ni puede saber si se enviaron.
 */
export type EmailDraft = { to: string; subject: string; body: string }

/** Ventana de redactar de Gmail en el navegador (cuenta principal con sesión iniciada). */
export function gmailComposeLink({ to, subject, body }: EmailDraft) {
  const q = new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body })
  return `https://mail.google.com/mail/?${q.toString()}`
}

/** Enlace mailto: abre la app de correo del dispositivo (en el móvil, la que tenga por defecto). */
export function mailtoLink({ to, subject, body }: EmailDraft) {
  return `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
