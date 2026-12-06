# Alexandria Language

Web pública de la academia (Next.js) y panel privado de gestión en `/admin`: agenda, alumnos,
cobros (efectivo, Bizum, transferencia, bonos, mensualidades) y mensajes de WhatsApp.

## Requisitos

- Node.js 20 o superior y npm.
- Para el panel en local: Docker y la [CLI de Supabase](https://supabase.com/docs/guides/cli).

## Puesta en marcha

```bash
npm install                  # .npmrc ya activa legacy-peer-deps (conflicto previo de dependencias)
cp .env.example .env.local   # y rellena la clave publicable que muestra `supabase start`
supabase start               # Postgres, Auth y Mailpit en los puertos 544xx
supabase db reset            # migraciones + datos ficticios (supabase/seed.sql)
npm run dev                  # http://localhost:3000 ; panel en /admin
```

Acceso local con la usuaria ficticia del seed: `profe@academia.test` / `profe-local-1234`
(sólo existe en tu Supabase local).

Si ya tienes otro servidor de desarrollo en el puerto 3000 en esta carpeta, arranca otro sin pisar
`.next`:

```bash
NEXT_DIST_DIR=.next-panel npx next dev -p 3100
```

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run test:db` | Pruebas de base de datos (pgTAP) |
| `npm run test:e2e` | Pruebas de extremo a extremo (Playwright, Chrome del sistema) |
| `npm run typecheck` | TypeScript |
| `npm run lint` / `lint:panel` | ESLint de todo / sólo del panel |
| `npm run db:types` | Regenera `lib/supabase/database.types.ts` |
| `npm run admin:create` | Crea la cuenta de administración (ver `docs/DEPLOYMENT.md`) |
| `node scripts/reset-mfa.mjs <email>` | Quita la verificación en dos pasos si se pierde el móvil (ver `docs/SECURITY.md`) |
| `node scripts/zoom-evento-simulado.mjs` | Envía eventos de Zoom simulados al webhook local |

## Documentación

- [docs/EXISTING_PROJECT.md](docs/EXISTING_PROJECT.md) — auditoría del proyecto original
- [docs/PRODUCT.md](docs/PRODUCT.md) — qué hace el panel
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — estructura y decisiones
- [docs/DATABASE.md](docs/DATABASE.md) — esquema y funciones
- [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) — reglas de clases y dinero
- [docs/SECURITY.md](docs/SECURITY.md) — seguridad y privacidad
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — despliegue y costes
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) — WhatsApp, Bizum, CSV, Zoom/Google Meet (cómo conectar la cuenta de la profesora) y futuras
- [docs/TESTING.md](docs/TESTING.md) — pruebas y resultados
- [docs/ROADMAP.md](docs/ROADMAP.md) — pendiente

El panel no es un software de facturación homologado ni emite facturas.
