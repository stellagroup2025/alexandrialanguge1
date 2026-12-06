# Auditoría del proyecto existente

Fecha de la auditoría: 5 de diciembre de 2026. Rama base: `main` (commit `f6f437e`).
El panel se desarrolla en la rama `feature/panel-admin`.

## Qué es

Web pública de **Alexandria Language**, una academia de inglés online con una sola profesora.
Generada originalmente con v0.dev (`generator: 'v0.dev'` en los metadatos).

## Stack encontrado

| Pieza | Versión / detalle |
| --- | --- |
| Framework | Next.js 15.2.4, App Router |
| React | 19.1 |
| Lenguaje | TypeScript (`strict: true`), JS permitido |
| Estilos | Tailwind CSS 3 + `tailwindcss-animate`, tema shadcn/ui (variables HSL en `app/globals.css`) |
| Componentes | shadcn/ui (Radix) en `components/ui`, `lucide-react`, `framer-motion` |
| Formularios | `react-hook-form` + `zod` instalados (la página de contacto usa estado propio) |
| Fechas | `date-fns` 4 y `react-day-picker` 8 (conflicto de dependencias, ver abajo) |
| Fuente | Inter mediante `next/font/google` |
| Despliegue | `vercel.json` (sólo fija un registro de npm para el build) |
| Gestor de paquetes | `package-lock.json` **y** `pnpm-lock.yaml` (este último casi vacío) |

## Rutas públicas (no se han modificado)

| Ruta | Archivo | Contenido |
| --- | --- | --- |
| `/` | `app/page.tsx` | Portada, testimonios, botón de WhatsApp |
| `/about` | `app/about/page.tsx` | Sobre la profesora / la escuela |
| `/cursos` | `app/cursos/page.tsx` | Programas escolares, Cambridge, adultos; enlaces wa.me |
| `/contacto` | `app/contacto/page.tsx` | Formulario de contacto, email y WhatsApp |

Diseño: blanco con acentos granate/rosados (`rose-light`, primario `#b54a4a` aprox.), tarjetas
redondeadas, logo `public/LogoAlexandria.png`. El panel reutiliza esta identidad.

El layout raíz (`app/layout.tsx`) envuelve todo en `PageTransition` (fundido con framer-motion).
Afecta también al panel; es inocuo.

## SEO encontrado

- `title` y `description` globales en `app/layout.tsx`; no hay metadatos por página.
- No existía `robots.txt` ni `sitemap`. Se añadió `app/robots.ts` (permite todo salvo `/admin`).
- Favicon e icono de Apple en `app/icon.png` y `app/apple-icon.png`.

## Formularios e integraciones existentes

- **Formulario de contacto (`/contacto`)**: originalmente no enviaba los datos a ningún sitio
  (hacía `console.log` en el navegador y los mensajes se perdían). Desde el 6 de diciembre de 2026
  los guarda en la tabla `leads` y aparecen en el panel (ver `SECURITY.md` → Formulario de
  contacto público). Mismo diseño y textos; se añadieron un campo oculto anti-bots y, con aprobación,
  un aviso de privacidad bajo el botón de enviar.
- Botones de WhatsApp con enlaces `wa.me/34654757792?text=…` en varias páginas.
- Enlace `mailto:contacto@alexandrialanguage.com`.
- No hay analítica, CMS, base de datos ni autenticación.

## Problemas previos detectados (no introducidos por el panel)

1. **Errores de TypeScript ocultos**: `next.config.mjs` tiene `typescript.ignoreBuildErrors: true` y
   `eslint.ignoreDuringBuilds: true`. `tsc --noEmit` falla en `components/loading-indicator.tsx`
   (usa `router.events`, que no existe en el App Router). El componente no se usa en ninguna página.
2. **ESLint** no estaba configurado (`next lint` pedía configuración). Al configurarlo aparecen
   17 errores y 4 avisos en archivos públicos (comillas sin escapar, imports sin usar,
   `require()` en `tailwind.config.ts`, `<img>` en vez de `next/image`). No se han corregido para
   no alterar la web pública; el código del panel pasa el lint sin avisos (`npm run lint:panel`).
3. **Conflicto de dependencias**: `react-day-picker@8` declara `date-fns@^2 || ^3` y el proyecto usa
   `date-fns@4`. `npm install` falla con ERESOLVE sin `--legacy-peer-deps`. Se añadió `.npmrc` con
   `legacy-peer-deps=true` para que funcione igual en local y en Vercel.
4. `images.unoptimized: true` en `next.config.mjs` (las imágenes no se optimizan).
5. Dos archivos de bloqueo (`package-lock.json` y `pnpm-lock.yaml`). Vercel elige el gestor según
   el lockfile; conviene dejar sólo uno (recomendado: npm, que es el que está completo).
6. Imágenes de stock con nombres de Freepik en `public/`: revisar licencia/atribución.
7. Archivos placeholder sin usar en `public/` (`placeholder*.{png,svg,jpg}`).

## Cambios hechos sobre archivos existentes

Sólo los imprescindibles, ninguno visible en la web pública:

| Archivo | Cambio |
| --- | --- |
| `package.json` / `package-lock.json` | Dependencias de Supabase, `server-only`, Vitest, ESLint, Playwright; scripts nuevos |
| `next.config.mjs` | `distDir` opcional mediante `NEXT_DIST_DIR` (para un segundo servidor de desarrollo). Sin la variable, todo igual que antes |
| `.gitignore` | `/.next-panel/`, `/.next-build/`, resultados de Playwright y excepción `!.env.example` |
| `tsconfig.json` | Sin cambios netos (Next lo reescribe al usar otro `distDir`; se restauró) |

Verificación de regresión: se guardó el HTML de `/`, `/about`, `/cursos` y `/contacto` antes de
empezar y se comparó con el build de producción final: **título, texto visible, metaetiquetas y
enlaces idénticos** en las cuatro páginas. Además, `tests/e2e/web-publica.spec.ts` comprueba que
responden 200, sin `noindex` y sin enlaces al panel.
