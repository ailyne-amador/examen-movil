# Gestión de eventos

Aplicación móvil para registrar usuarios y gestionar sus eventos desde Android. Usa React Native con Expo SDK 58, una API REST en Express/TypeScript, PostgreSQL y SQLite local. La API requiere Node.js 24 o superior.

## Propósito y funcionalidad

- Registro, inicio y cierre de sesión. Los tokens se guardan en SecureStore; la contraseña no se conserva en el teléfono.
- Crear, listar, consultar, editar y eliminar eventos. Cada usuario solo accede a sus propios eventos.
- Un evento contiene título obligatorio, descripción opcional y una dirección opcional con coordenadas y `placeId`.
- La lista y el detalle se leen desde SQLite. Se pueden consultar y crear eventos sin conexión; los eventos todavía no sincronizados también se pueden editar o eliminar. Los eventos ya sincronizados quedan en solo lectura sin conexión.
- Las direcciones se eligen desde sugerencias en línea. El detalle puede abrir la aplicación de mapas con las coordenadas guardadas.
- La sincronización corre automáticamente mientras la app está activa; no se ejecuta en segundo plano con la app cerrada.

No incluye fecha u hora del evento, recuperación de contraseña, registro o inicio de sesión sin conexión, notificaciones ni compartir eventos.

## Usabilidad y accesibilidad

La interfaz prioriza controles claros, lectura ampliada y operación con lector de pantalla en las rutas de autenticación, lista, creación y detalle.

- **Semántica para lectores de pantalla:** las acciones usan `Pressable` con rol, nombre, indicación y estado accesibles; los encabezados se identifican como encabezados. Los íconos y adornos no interactivos se ocultan del árbol de accesibilidad para evitar anuncios redundantes.
- **Etiquetas y feedback:** los campos tienen nombres e indicaciones explícitos. Los errores aparecen junto al campo y se exponen como alertas; también se anuncian los errores de validación, los resultados y selección del autocompletado, el resultado de guardar o eliminar y los cambios de conectividad.
- **Áreas táctiles y separación:** los botones principales tienen una altura mínima de 48 dp, sobre el objetivo de 44×44 dp, con separación visible entre acciones cercanas.
- **Texto legible:** se respeta el escalado del sistema, se evitan etiquetas truncadas con líneas rígidas y las pantallas largas se desplazan. Los formularios ajustan la vista al teclado y usan tipos de teclado, autocompletado y teclas de avance/confirmación apropiados.
- **Estados comprensibles:** carga, lista vacía, errores, reintento y modo sin conexión tienen mensajes textuales; ningún estado depende solo del color. La sincronización automática no anuncia cada paso para evitar ruido, pero los errores sí quedan visibles y accesibles.
- **Edición segura:** título y descripción se anuncian como acciones editables y muestran un lápiz; guardar solo aparece si hay cambios. Se pide confirmación antes de descartar cambios o eliminar un evento.
- **Contraste y movimiento:** la paleta revisada alcanza al menos 6,19:1 en las combinaciones de texto y fondo comprobadas, por encima del objetivo de 4,5:1. No se usan animaciones propias que requieran una alternativa para movimiento reducido.
- **Prueba manual:** la usuaria confirmó el uso con TalkBack, texto ampliado al 200 %, teclado y apertura del mapa en Android físico; el resultado también consta en “Estado de verificación del proyecto”.

## Arquitectura y componentes

```mermaid
flowchart LR
  USER[Persona usuaria] --> APP["Expo + React Native: rutas y pantallas"]
  APP -->|consulta y escritura local| SQLITE[(SQLite: events.db)]
  APP -->|HTTP/JSON + JWT| API[Express REST API]
  API -->|Prisma 7| PG[(PostgreSQL 17)]
  API -->|autocompletado desde el servidor| GEO[Geoapify]
  APP -->|Linking con coordenadas| MAP["Google Maps o app de mapas"]
```

La aplicación móvil no llama a Geoapify directamente: la API conserva la clave y filtra la respuesta. SQLite es la fuente que leen las pantallas; la API y PostgreSQL son la fuente compartida para sincronizar las cuentas en línea.

| Capa | Componentes clave | Responsabilidad |
|---|---|---|
| Rutas móviles | `app/app/(auth)/login.tsx`, `register.tsx`, `app/app/(app)/index.tsx`, `events/new.tsx`, `events/[id].tsx` | Login/registro, lista, creación y detalle/edición. Expo Router protege los grupos de rutas según la sesión. |
| Presentación | `AuthForm`, `EventForm`, `AddressAutocomplete` en `app/src/components/` | Formularios reutilizables, validación visible y selección explícita de sugerencias. |
| Estado de aplicación | `AuthProvider`, `NetworkStatusProvider`, `EventSyncProvider` | Sesión, conectividad y sincronización se comparten mediante React Context. |
| Persistencia móvil | `app/src/db/events.ts` | Esquema SQLite versionado con `PRAGMA user_version`, consultas parametrizadas y estados de sincronización por evento. |
| API móvil | `app/src/api/client.ts` | HTTP/JSON, autenticación, errores y renovación compartida del access token cuando varias solicitudes reciben `401`. |
| API servidor | `api/src/app.ts` y módulos `auth`, `events`, `addresses` | Rutas REST, autenticación/autorización, validación con Zod, límites de peticiones y manejo uniforme de errores. |
| Persistencia servidor | Prisma 7 y PostgreSQL 17 | Usuarios, refresh tokens y eventos; las consultas de eventos están acotadas al usuario autenticado. |
| Servicio externo | Geoapify | Solo búsqueda/autocompletado de direcciones a través del proxy del servidor. |

## Patrones de diseño aplicados

| Patrón o estilo | Aplicación en el proyecto |
|---|---|
| Cliente-servidor y capas | La app presenta y conserva datos locales; Express expone recursos REST; Prisma encapsula el acceso a PostgreSQL. |
| Provider / Context | `AuthProvider`, `NetworkStatusProvider` y `EventSyncProvider` distribuyen estado transversal sin pasarlo manualmente por cada pantalla. |
| DAO ligero | `app/src/db/events.ts` concentra el SQL de SQLite y las operaciones de lectura/escritura. |
| Offline-first / Outbox | SQLite guarda primero las mutaciones con `pending`, `error` o `deleted`; la cola se procesa al recuperar conectividad. |
| Idempotencia | Cada evento recibe un UUID en el teléfono y se envía con `PUT /events/:id`; repetir el envío no crea duplicados. |
| Single-flight | El cliente comparte una renovación de token en curso; el proveedor de sincronización también evita ejecuciones simultáneas y solicita una repetición si llegan nuevos disparadores. |
| Proxy | El endpoint autenticado `/addresses/autocomplete` oculta la clave de Geoapify y transforma su respuesta al contrato de la app. |

## Framework elegido y alternativas

En esta comparación, “marco elegido” se refiere al framework móvil. La app usa **React Native 0.88 con Expo SDK 58**; no utiliza un kit visual externo como Material UI. La apariencia se construye con componentes de React Native y tokens propios (`app/src/theme/tokens.ts`). La comparación es de arquitectura y adecuación al proyecto, no un benchmark de rendimiento.

| Alternativa | Fortalezas | Debilidades / costes | Adecuación a este proyecto |
|---|---|---|---|
| **React Native + Expo — elegido** | TypeScript/React; los componentes principales se representan con vistas nativas; Expo ofrece módulos y un flujo rápido con Expo Go. Reutiliza el lenguaje ya usado también en la API. | Expo Go incluye un conjunto fijo de módulos nativos; una dependencia que requiera código nativo propio necesita un development build. Algunas integraciones requieren ajustes específicos de plataforma. | Encaja con Expo Go en Android y con SecureStore, SQLite, Network y Crypto ya usados. |
| **Flutter** | Un mismo código Dart y control visual consistente; Flutter dibuja su propio árbol de widgets, lo que reduce diferencias entre versiones del sistema. | Requiere adoptar Dart y su ecosistema; los controles no son, por defecto, los widgets del sistema operativo y la integración nativa se hace mediante plugins/platform views. | Buena alternativa si la prioridad fuera una UI idéntica en varias plataformas; migrar este proyecto implicaría reescribir app, almacenamiento y pruebas móviles. |
| **Ionic + Capacitor** | HTML/CSS/JavaScript y componentes web; facilita reutilizar experiencia o vistas web y permite acceder a funciones del dispositivo mediante plugins. | La interfaz se renderiza en un WebView y las funciones nativas pasan por un puente/plugin; la integración y sensación nativa dependen de esa capa. | Conveniente para un producto web-first; aquí se eligió una app React Native con componentes nativos y módulos Expo. |

Fuentes oficiales: [componentes de React Native](https://reactnative.dev/docs/intro-react-native-components), [límites de Expo Go](https://docs.expo.dev/faq/), [arquitectura de Flutter](https://docs.flutter.dev/resources/architectural-overview) y [WebView de Ionic](https://ionicframework.com/docs/core-concepts/webview).

## Capturas de la aplicación

Las capturas muestran registro, acceso, estados de lista, creación, detalle, edición y confirmaciones. 

<details>
<summary>Mostrar capturas de las pantallas</summary>

<table>
<thead>
<tr><th>Inicio de sesión</th><th>Crear cuenta</th><th>Lista vacía</th></tr>
</thead>
<tbody>
<tr>
<td><img src="docs/images/iniciar-sesion.jpg" alt="Formulario para iniciar sesión" width="180"></td>
<td><img src="docs/images/crear-cuenta.jpg" alt="Formulario para crear una cuenta" width="180"></td>
<td><img src="docs/images/ver-eventos-vacia.jpg" alt="Lista de eventos vacía y botón para crear" width="180"></td>
</tr>
<tr><th>Lista con eventos</th><th>Crear evento</th><th>Ver evento</th></tr>
<tr>
<td><img src="docs/images/ver-eventos-lista-con-eventos.jpg" alt="Lista de eventos con elementos guardados" width="180"></td>
<td><img src="docs/images/crear-evento.jpg" alt="Formulario de creación de un evento" width="180"></td>
<td><img src="docs/images/ver-evento.jpg" alt="Detalle de un evento" width="180"></td>
</tr>
<tr><th>Editar evento</th><th>Cambios sin guardar</th><th>Confirmar eliminación</th></tr>
<tr>
<td><img src="docs/images/editar-evento.jpg" alt="Edición del título, descripción y dirección de un evento" width="180"></td>
<td><img src="docs/images/mensaje-al-editar-y-no-guardar.jpg" alt="Confirmación antes de salir con cambios sin guardar" width="180"></td>
<td><img src="docs/images/mensaje-al-eliminar-evento.jpg" alt="Confirmación antes de eliminar un evento" width="180"></td>
</tr>
</tbody>
</table>

</details>

## Autocompletado y API externa

La app consulta únicamente a la API propia: `GET /addresses/autocomplete?q=...`, con sesión autenticada. El campo espera 300 ms después de escribir, busca desde tres caracteres y cancela la petición anterior para evitar resultados atrasados. El texto no se guarda como dirección válida hasta que la persona elige una sugerencia.

El servidor valida `q` (3–200 caracteres), aplica un límite de 60 búsquedas por usuario por minuto y consulta `https://api.geoapify.com/v1/geocode/autocomplete`. Traduce `q` a `text` y fija `lang=es`, `limit=5`, `format=json` y `bias=countrycode:cl`. `GEOAPIFY_API_KEY` se lee desde `api/.env`; nunca se incluye en el bundle móvil. El servidor valida la respuesta y devuelve solo `address`, `latitude`, `longitude` y `placeId`; si Geoapify falla, responde `502` sin exponer la clave.

La interfaz atribuye los resultados con “Powered by Geoapify · © OpenStreetMap contributors”. El botón de mapa no usa Geoapify: abre Google Maps/la app disponible mediante `Linking` y las coordenadas ya guardadas. Consulta la [documentación oficial de Geoapify Autocomplete](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/).

## Sincronización local y remota

SQLite almacena el evento y los estados `pending`, `synced`, `error` y `deleted`. La app crea el UUID localmente, escribe primero en SQLite y luego intenta enviar la misma versión al servidor; por eso la UI no depende de que la API responda para mostrar una creación local.

1. La sincronización se dispara al abrir/activar la app, recuperar conectividad y después de crear un evento; el proveedor mantiene una única ejecución a la vez.
2. Procesa primero eliminaciones en cola (`DELETE`), después envía eventos pendientes en orden de creación con `PUT /events/:id`.
3. Si el evento cambia durante el envío, la comprobación de `updatedAt` evita marcar como sincronizada una versión obsoleta; queda pendiente para otro intento.
4. Después descarga `GET /events`. La reconciliación actualiza solo eventos ya sincronizados, conserva los pendientes y elimina de SQLite los sincronizados que ya no están en el servidor para esa cuenta.
5. Red, `429` y `5xx` se reintentan con espera exponencial (de 1 a 30 segundos) mientras la app está activa. Errores de validación permanentes quedan en `error` con un mensaje visible. Si se elimina algo que nunca se intentó enviar, se borra localmente; si ya pudo llegar al servidor, queda como `deleted` hasta confirmar el `DELETE` (un `404` se considera confirmado).

El servidor filtra siempre por el usuario autenticado. Al cerrar sesión se borran del teléfono los eventos sincronizados, pero se conservan los pendientes asociados a esa cuenta; otra cuenta no los muestra. La sincronización no continúa con la app cerrada y no tiene botón manual.

## Estado de verificación del proyecto

Verificación del 22-12-2026: API, 7 suites/22 pruebas; app, 8 suites/38 pruebas; ambos `typecheck` y la exportación Android pasaron. La usuaria confirmó como exitosas las pruebas manuales en un teléfono Android físico, incluidas TalkBack, texto ampliado, teclado y apertura del mapa.

`npm audit` de esa fecha reportó 4 vulnerabilidades altas en la API y 34 en la app (15 altas, 19 moderadas), principalmente en dependencias transitivas de herramientas Prisma/Expo/Jest. No se forzaron actualizaciones porque las propuestas incluían Prisma 8 RC o degradaciones de Expo/Jest fuera de las versiones fijadas; vuelve a ejecutar `npm audit` antes de distribuir. El escaneo de archivos versionados no encontró secretos; los `.env` locales están excluidos por `.gitignore`.

## Requisitos

- Node.js 24 o superior y npm.
- Docker con Docker Compose.
- Expo Go compatible con SDK 58 en el teléfono Android.
- Una clave de Geoapify para las búsquedas de direcciones.

## Configuración inicial

Desde la raíz del proyecto, copia las plantillas de entorno.

PowerShell:

```powershell
Copy-Item .env.example .env
Copy-Item api/.env.example api/.env
Copy-Item app/.env.example app/.env
```

macOS/Linux:

```sh
cp .env.example .env
cp api/.env.example api/.env
cp app/.env.example app/.env
```

Completa los archivos copiados; no reemplaces las plantillas ni subas los archivos `.env` al repositorio.

- **`.env`**: usuario, contraseña y nombre de la base de datos de Docker Compose.
- **`api/.env`**: `DATABASE_URL` debe usar esos mismos datos; `DATABASE_URL_TEST` debe apuntar a una base separada cuyo nombre termine en `_test`; `JWT_SECRET` debe tener al menos 32 bytes aleatorios; `GEOAPIFY_API_KEY` es la clave privada de Geoapify; `PORT` usa 3000 por defecto.
- **`app/.env`**: configura `EXPO_PUBLIC_API_URL` con la IP local del computador, por ejemplo `http://192.168.1.20:3000`. El teléfono y el computador deben estar en la misma red Wi-Fi. En el teléfono no uses `localhost` ni `127.0.0.1`: apuntarían al propio teléfono. Esta URL no es un secreto; la clave de Geoapify solo va en `api/.env`.

La API no inicia si faltan sus variables obligatorias. Los archivos `.env.example` contienen valores de ejemplo y marcadores, no credenciales listas para producción.

## Instalar y ejecutar

Instala las dependencias desde la raíz:

```sh
npm ci --prefix api
npm ci --prefix app
```

Inicia PostgreSQL y aplica las migraciones existentes a la base de desarrollo:

```sh
docker compose up -d
npm run db:deploy --prefix api
```

En una terminal, inicia la API:

```sh
npm run dev --prefix api
```

Comprueba que responde en `http://127.0.0.1:3000/health`. En otra terminal, inicia Expo:

```sh
npm run start --prefix app
```

Abre Expo Go en Android y escanea el código QR de la terminal. Si el Expo Go de la tienda no es compatible con SDK 58, usa la versión de SDK 58 disponible en [expo.dev/go](https://expo.dev/go). El modo `--tunnel` de Expo no expone la API; usa la misma Wi-Fi y la IP local configurada en `app/.env`.

Para detener PostgreSQL sin borrar su volumen de datos:

```sh
docker compose down
```

No agregues `-v` si quieres conservar la base local.

## Pruebas y verificaciones

Las pruebas de API necesitan una base de pruebas separada. Con los valores originales de `.env.example`, créala una sola vez así (si cambiaste el usuario o la base, ajusta esos dos valores):

```sh
docker compose exec db psql -U events_dev -d events_dev -c "CREATE DATABASE events_dev_test;"
```

Aplica las migraciones a esa base. En PowerShell:

```powershell
$env:NODE_ENV = "test"
npm run db:deploy --prefix api
Remove-Item Env:NODE_ENV
```

En macOS/Linux:

```sh
NODE_ENV=test npm run db:deploy --prefix api
```

Después ejecuta las pruebas y comprobaciones disponibles:

```sh
npm test --prefix api
npm run typecheck --prefix api
npm test --prefix app
npm run typecheck --prefix app
npm audit --prefix api
npm audit --prefix app
```

No configures `DATABASE_URL_TEST` para una base con datos que quieras conservar.
