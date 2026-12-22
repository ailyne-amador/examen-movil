# Gestión de eventos

Aplicación móvil Android para gestionar eventos, con API REST, PostgreSQL y almacenamiento local en SQLite. El cliente usa Expo SDK 58 y la API requiere Node.js 24 o superior.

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
