# Datos propios de Dulce Placer para los guardianes y el consejo
(Los lee `guardia-rama`, `guardia-mezcla`, `guardia-main` y el Consejo. Cambia esto aquí, no en los agentes.)

- **Qué es:** app de control de precios y gestión de una panadería/heladería en Colombia (React + TypeScript + Vite, IndexedDB local + Supabase). La usan dueño, gerente, compradores y vendedores desde el celular.
- **Rama principal / producción:** `main`. Vercel publica solo al mezclar a `main`. Nunca `vercel --prod` ni `PUBLICAR_A_PRODUCCION.bat` (ya solo avisa).
- **Vercel:** proyecto `app` = `prj_jYDczKuEmfcLp1zyX5GTIWNjMleq`, equipo `team_Z5gHxvMyK9tbOkOeFOjW3Vz3`. JAMÁS tocar `panaderia-dulce-placer` (`prj_FadaTb8fTqzTXtBNxcs1u9qHPA4Z`). Publicar siempre desde la raíz, nunca desde `app/`.
- **Archivos protegidos (piden "AUTORIZO"):** ver `LOCKED_RESOURCES.md` (App.tsx, main.tsx, index.css, AuthContext.tsx, usePriceControl.ts, database.ts, supabase-db.ts, vite.config.ts, tailwind.config.js, package.json, vercel.json).
- **Comandos de revisión (desde la raíz):** `npx tsc --noEmit` (tipos), `npm run lint`, `npm run test` (Vitest), `npm run build`.
- **Ruido a ignorar en los chequeos del PR:** los 4 de Netlify `symphonious-douhua-7d50ce` (Header rules, Pages changed, Redirect rules, deploy-preview). Fallan siempre; es un destino viejo.
- **Reglas sagradas del negocio:** LOCAL SIEMPRE GANA (IndexedDB sobre Supabase); moneda COP; categorías solo las crea Gonzalo a mano; dinero con `Math.round(x*100)/100`; no cambiar `DB_VERSION` sin necesidad; cero datos inventados.
- **Cuidado con:** caja (una caja cerrada no se reabre), sincronización nube/local, borrados que no deben revivir, nómina y comisiones.
- **Rollback:** en Vercel, promover el despliegue anterior READY.
