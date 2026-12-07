# Despliegue

> **Estado:** la web y el panel (`/admin`) están en producción en
> `https://www.alexandrialanguage.com`, desplegados por Vercel desde `main` (commits «Publicar: …»,
> fusión de `feature/panel-admin`), con su propio proyecto de Supabase en la nube. Cada despliegue
> lo autoriza la propietaria. **Si hay migraciones nuevas, aplicarlas antes de publicar el código**
> (paso 1 de abajo): el código nuevo cuenta con ellas.

## Qué hace falta

1. **Proyecto de Supabase** (región UE recomendada, p. ej. Frankfurt o París).
2. Las variables de entorno en Vercel (Production y Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (clave publicable)
   - `NEXT_PUBLIC_SITE_URL` (p. ej. `https://www.alexandrialanguage.com`)
3. **Sólo si se usan Zoom, Google Meet o Google Calendar** (ver `INTEGRATIONS.md`), además, sólo en el servidor
   (nunca con prefijo `NEXT_PUBLIC_`):
   - `SUPABASE_SERVICE_ROLE_KEY` — la usan únicamente el webhook de Zoom, el guardado de tokens y la
     copia a Google Calendar.
   - `VIDEO_TOKEN_KEY` — cifra los tokens de Zoom/Google. Generarla con
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
     Si se cambia, los tokens guardados dejan de servir y hay que volver a conectar.
   - `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_WEBHOOK_SECRET_TOKEN`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

   Sin ellas el panel funciona igual y Ajustes muestra «Sin configurar».
4. **Verificación en dos pasos**: no poner `ADMIN_MFA` en Vercel (así es obligatoria para la
   cuenta maestra, rol `owner`; las profesoras, rol `admin`, entran con contraseña). En
   Supabase → Authentication → Multi-Factor, comprobar que **TOTP (app de autenticación)** está
   activado (lo está por defecto). La cuenta maestra la activa con un QR en su primer inicio de
   sesión.
5. Configuración de Auth en Supabase:
   - Desactivar "Allow new users to sign up".
   - Site URL = la URL pública; Redirect URLs: `https://<dominio>/admin/auth/callback`.
   - Revisar la plantilla de email de recuperación (en español) y, para producción, configurar un
     SMTP propio (el de Supabase tiene límites muy bajos de envío).

## Pasos

```bash
# 1. Aplicar migraciones (no ejecuta el seed). Pide la contraseña de la base de datos sin
#    mostrarla. Host: Supabase → Connect → Direct → Session pooler.
bash scripts/db-push-produccion.sh <ref> aws-0-eu-central-1.pooler.supabase.com

# 2. Crear la cuenta de la profesora (en tu equipo; pide la contraseña por teclado)
SUPABASE_URL=https://<ref>.supabase.co \
  npm run admin:create -- profe@dominio.com "Alexandria Language" "Nombre"

# 3. Variables en Vercel y desplegar la rama tras revisarla (preview primero)
```

Los mensajes del formulario `/contacto` llegan solos a la academia si sólo hay una. Si hubiera
más de una, indicar cuál (SQL Editor): `insert into private.web_contact_target (workspace_id)
values ('<id>');`. Poner `CONTACT_IP_SALT` en Vercel (texto aleatorio largo).

`supabase/seed.sql` es **sólo para local**: `supabase db push` no lo ejecuta. No lo ejecutes en
producción (crea usuarias de prueba con contraseñas conocidas).

## Build

- `npm run build` funciona. `next.config.mjs` mantiene `ignoreBuildErrors`/`ignoreDuringBuilds`
  del proyecto original; el código del panel pasa `tsc` y ESLint por separado
  (`npm run typecheck`, `npm run lint:panel`).
- `.npmrc` con `legacy-peer-deps=true` es necesario para instalar (conflicto previo
  `react-day-picker`/`date-fns`).
- `vercel.json` fija un registro de npm alternativo (`registry.npmmirror.com`) que ya estaba en el
  proyecto; conviene revisar si sigue siendo necesario.

## Costes orientativos (comprobar precios vigentes antes de contratar)

| Servicio | Plan | Nota |
| --- | --- | --- |
| Supabase | Free | Suficiente en volumen, pero el proyecto se pausa tras una semana sin actividad y no incluye copias de seguridad descargables. Para datos de dinero reales se recomienda el plan Pro (de pago mensual) |
| Vercel | Hobby / Pro | El plan Hobby es para uso no comercial; una academia es uso comercial, así que corresponde el plan Pro |
| SMTP (Resend, Brevo, etc.) | Gratuito o bajo coste | Para emails de recuperación fiables |
| WhatsApp | — | `wa.me` es gratuito; la API de WhatsApp Business tendría coste por conversación |

No se ha contratado ningún servicio.

## Copias de seguridad

Con el plan gratuito, hacer copias manuales periódicas:

```bash
supabase db dump --data-only -f backup-$(date +%F).sql
```

y guardarlas cifradas fuera del equipo. Con Pro hay copias diarias automáticas.

## Vuelta atrás

El panel está aislado bajo `/admin`. Si hubiera un problema, se puede volver a desplegar `main`
sin el panel: la web pública no depende de Supabase (si faltan las variables, sólo `/admin` deja
de funcionar).
