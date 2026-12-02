# SCI — Sistema de Control de Ingreso

**SCI** (*Sistema de Control de Ingreso de Exámenes Masivos*) es una plataforma web y móvil orientada a gestionar la programación, habilitación, control de ingreso (mediante códigos QR firmados con verificación facial y acceso manual en dos pasos), monitoreo en tiempo real, disciplina (expulsiones e intentos no autorizados), auditoría inmutable y respaldos de exámenes masivos universitarios en la UMSS.

---

## 1. Stack Tecnológico y Estructura del Proyecto

- **Backend (`api/`)**: Laravel 11 (PHP `^8.2`), Laravel Sanctum, PostgreSQL 15, `laravel-dompdf` (reportes y actas PDF), `phpspreadsheet` (carga masiva y exportación Excel).
- **Frontend (`gui/`)**: React 19, TypeScript, Vite 8, Tailwind CSS v4, shadcn/ui, `html5-qrcode`, `qrcode.react`, Dexie (IndexedDB para operación sin conexión).
- **Aplicación Móvil (`gui/android/`)**: Capacitor Android (`sci.apk`), encargado de empaquetar el cliente compilado con soporte offline para escaneo QR, ingreso manual, monitoreo, expulsiones e intentos no autorizados.
- **Entorno Local**: Docker Compose (`sciem_db` en `:5432`, `sciem_api` en `:8200`, `sciem_gui` en `:4173`).

```text
sciem/
├── api/                     # Backend Laravel 11
│   ├── app/                 # Controladores, Modelos (UUID), Middleware y Servicios
│   ├── database/            # Migraciones PostgreSQL (triggers/índices) y Seeders
│   ├── routes/api.php       # Rutas REST públicas y protegidas por Sanctum + rol
│   └── .env.example         # Plantilla de variables del backend
├── gui/                     # Frontend React + Vite + Capacitor Android
│   ├── src/                 # Páginas, componentes UI, servicios Axios y almacenamiento Dexie
│   ├── public/              # Recursos públicos (incluye el paquete APK para distribución web)
│   ├── android/             # Proyecto nativo Android (Capacitor)
│   └── .env.example         # Plantilla de variables del frontend
├── docker-compose.yml       # Orquestación local (db, api, gui)
└── .env.example             # Plantilla de variables PostgreSQL para Docker
```

---

## 2. Requisitos Previos

1. **Git**: [Descargar Git para Windows](https://git-scm.com/install/windows).
2. **Docker Desktop**: [Descargar Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/).
   - En Windows, tras instalar Docker Desktop y reiniciar el equipo, debe habilitarse WSL2 ejecutando en PowerShell (como Administrador):
     ```powershell
     wsl --install
     ```
   - Iniciar Docker Desktop y verificar que el motor se encuentre activo (*Engine running*).
3. **Node.js 20+** *(requerido para compilar la carpeta de distribución `gui/dist` y sincronizar Capacitor)*.
4. **Android Studio (con Android SDK y Java JDK 17+)** *(requerido para compilar la APK `sci.apk`)*:
   - [Descargar Android Studio](https://developer.android.com/studio).
   - Es obligatorio **abrir Android Studio al menos una vez** tras su instalación para completar el asistente inicial y descargar el **Android SDK**, **SDK Platform Tools** y **Build Tools**.

---

## 3. Instalación del Repositorio

Clonar el repositorio desde una terminal (Git Bash o PowerShell) y acceder al directorio del proyecto:

```bash
git clone https://github.com/rodrox222/sciem.git
cd sciem
code .
```

---

## 4. Configuración de Variables de Entorno (`.env`)

El sistema **SCI** utiliza **tres archivos `.env`** (excluidos del control de versiones por seguridad). Cada uno debe crearse a partir de su respectiva plantilla `.env.example`:

### 4.1. Raíz del proyecto (`.env`) — PostgreSQL para Docker
Copiar [`.env.example`](./.env.example) a `.env`:

```bash
cp .env.example .env
```

Variables principales:
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`: deben coincidir con los valores configurados en `DB_USERNAME`, `DB_PASSWORD` y `DB_DATABASE` dentro de `api/.env`.
- `PGDATA`: ruta interna de almacenamiento de datos de PostgreSQL (`/var/lib/postgresql/data/pgdata`).

### 4.2. Backend (`api/.env`)
Copiar [`api/.env.example`](./api/.env.example) a `api/.env`:

```bash
cp api/.env.example api/.env
```

Variables principales:
- **`APP_NAME=SCI`**, **`APP_TIMEZONE=America/La_Paz`**, **`APP_URL`**: en entorno local `http://localhost:8200`; en producción corresponde al dominio asignado a la API.
- **`APP_KEY`**: clave de cifrado generada mediante `php artisan key:generate`. También se utiliza para firmar los códigos QR con HMAC-SHA256; si esta clave cambia en producción, los QR emitidos previamente quedan invalidados.
- **Base de datos PostgreSQL**:
  - `DB_CONNECTION=pgsql`
  - `DB_HOST=db` *(en Docker local debe apuntar al servicio `db` definido en `docker-compose.yml`; en producción al host PostgreSQL del servidor)*
  - `DB_PORT=5432`
  - `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_SSLMODE=prefer`
- **Almacenamiento / Caché / Sesiones**:
  - `SESSION_DRIVER=file`, `CACHE_STORE=file`, `QUEUE_CONNECTION=sync` *(configuración recomendada tanto en entorno local como en servidores compartidos sin daemon de colas)*.
- **Correo SMTP (`MAIL_*`)**:
  - Driver nativo `smtp` de Laravel (por ejemplo `smtp.gmail.com`, puerto `465`, cifrado `ssl`, con contraseña de aplicación en `MAIL_PASSWORD`).

### 4.3. Frontend (`gui/.env`)
Copiar [`gui/.env.example`](./gui/.env.example) a `gui/.env`:

```bash
cp gui/.env.example gui/.env
```

Variable principal:
- **`VITE_API_URL`**:
  - Entorno local: `http://localhost:8200/api`
  - Producción (servidores UMSS): URL pública de la carpeta backend (por ejemplo `https://dominio-umss.edu.bo/sci_api/public/api`).
  - **Nota técnica**: Vite incrusta el valor de `VITE_API_URL` en tiempo de compilación; cualquier cambio requiere ejecutar nuevamente `npm run build` (y recompilar la APK si aplica).

---

## 5. Ejecución en Entorno Local con Docker

Con el motor de Docker en ejecución, levantar los servicios desde la raíz `sciem/`:

```bash
docker compose up -d --build
```

Servicios expuestos:
- **Frontend (Web)**: `http://localhost:4173`
- **Backend (API)**: `http://localhost:8200/api`
- **PostgreSQL**: `localhost:5432`

Si el archivo `api/.env` aún no cuenta con `APP_KEY`, generarla dentro del contenedor:

```bash
docker exec -it sciem_api php artisan key:generate
```

Comandos operativos de Docker:
```bash
docker compose ps                  # Consultar estado de los contenedores
docker compose logs -f sciem_api   # Revisar registros de ejecución del backend
docker compose down                # Detener los contenedores
```

---

## 6. Base de Datos: Migraciones, Seeders y Generación del SQL Inicial

### 6.1. Creación de esquema y datos base en Docker
Ejecutar las migraciones (tablas, índices y triggers de PostgreSQL) y los seeders iniciales (Administrador, Docentes, Materias, Aulas, Normas y datos base):

```bash
# 1. Crear estructura de la base de datos
docker exec -it sciem_api php artisan migrate

# 2. Poblar catálogos y usuarios iniciales
docker exec -it sciem_api php artisan db:seed
```

Para reiniciar la base de datos local desde cero tras cambios en las migraciones:
```bash
docker exec -it sciem_api php artisan migrate:fresh --seed
```

### 6.2. Generación del archivo `.sql` inicial desde Docker (para despliegue UMSS)
Dado que los servidores de la UMSS no disponen de acceso SSH para ejecutar `php artisan migrate`, una vez creada y poblada la base de datos en el contenedor local es posible exportar la base completa (esquema, triggers, secuencias y registros iniciales) en un archivo `.sql` mediante `pg_dump`:

- **En Git Bash / Linux / macOS**:
  ```bash
  docker exec -t sciem_db pg_dump -U postgres -d sciem_db --no-owner --no-privileges > sci_inicial.sql
  ```
- **En PowerShell (Windows)** *(se recomienda utilizar `--file` y `docker cp` para evitar que la redirección `>` genere el archivo en codificación UTF-16)*:
  ```powershell
  docker exec sciem_db pg_dump -U postgres -d sciem_db --no-owner --no-privileges --file=/tmp/sci_inicial.sql
  docker cp sciem_db:/tmp/sci_inicial.sql ./sci_inicial.sql
  ```

*(En caso de haber configurado credenciales distintas en `.env`, sustituir `postgres` y `sciem_db` por los valores de `POSTGRES_USER` y `POSTGRES_DB`).*  
El archivo `sci_inicial.sql` resultante se importa en la base de datos PostgreSQL del servidor de la UMSS mediante el panel administrativo de base de datos asignado (pgAdmin / phpPgAdmin).

### 6.3. Importación de un respaldo `.sql` existente en Docker
Para cargar un archivo `.sql` (obtenido por `pg_dump` o desde el módulo de Backups de SCI) en el entorno local:

1. **Mediante consola (`psql`)**:
   ```bash
   docker exec -i sciem_db psql -U postgres -d sciem_db < ruta/al/backup.sql
   ```
   *(Si el archivo proviene del módulo de Backups de SCI y solo incluye sentencias `TRUNCATE`/`INSERT`, es requisito haber ejecutado `php artisan migrate` previamente).*
2. **Mediante la interfaz web**: iniciar sesión como **Administrador**, acceder a la sección **Respaldos / Backups** y seleccionar **Restaurar** (el sistema genera automáticamente un respaldo `pre_restore` antes de sobrescribir la base de datos y gestiona de forma segura el trigger de `expulsion_vigencias`).

---

## 7. Compilación del Frontend y de la APK Android (Capacitor)

El entregable no incluye el archivo `.apk` precompilado por su tamaño; debe generarse localmente a partir de `gui/android/`. La aplicación móvil empaqueta el compilado web (`gui/dist/`), por lo que antes de compilar debe verificarse que `gui/.env` contenga el `VITE_API_URL` correspondiente al entorno de destino (producción UMSS o local).

```bash
# 1. Instalar dependencias y compilar el cliente web
cd gui
npm install
npm run build

# 2. Sincronizar los archivos compilados con el proyecto Android
npx cap sync android
```

### Generación de la APK desde Android Studio o terminal
1. **Primera ejecución obligatoria**: abrir la carpeta `gui/android` en **Android Studio** al menos una vez (mediante `npx cap open android` o **File → Open → `gui/android`**) y esperar a que finalice la sincronización de Gradle. Este paso descarga dependencias y genera automáticamente el archivo `gui/android/local.properties` con la ruta del Android SDK local.
2. **Compilar la APK** mediante cualquiera de estas dos opciones:
   - **Opción A (Android Studio)**: en el menú superior seleccionar **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - **Opción B (Terminal desde `gui/android`)**:
     ```powershell
     .\gradlew.bat assembleDebug
     ```

El paquete generado se ubica en:
`gui/android/app/build/outputs/apk/debug/app-debug.apk`

Para publicarlo como descarga directa en la plataforma web (`sci.apk`):
```powershell
# Desde la raíz sciem/
Copy-Item -Path "gui\android\app\build\outputs\apk\debug\app-debug.apk" -Destination "gui\public\sci.apk" -Force
cd gui
npm run build
```

> **Nota sobre control de versiones**: Si `gui/public/sci.apk` supera el límite de 100 MB de GitHub, mantener `*.apk` en `gui/.gitignore` y transferir el archivo `sci.apk` directamente por FTP al servidor web.

---

## 8. Despliegue en los Servidores de la UMSS (Vía FTP)

El entorno del servidor de la UMSS (Apache, PHP 8.2+, PostgreSQL y base de datos creada) se encuentra preconfigurado y la transferencia de archivos se realiza exclusivamente mediante **FTP**.

### 8.1. Preparación previa al despliegue
1. Configurar `VITE_API_URL` en `gui/.env` apuntando a la URL pública de la API en producción.
2. Compilar el frontend (y la APK si se realizaron modificaciones para dispositivos móviles):
   ```bash
   cd gui
   npm run build
   ```
3. Generar la carpeta `api/vendor/` localmente antes de subirla por FTP (dado que el servidor no cuenta con SSH para ejecutar Composer), mediante cualquiera de estas dos alternativas:
   - **Alternativa A — Usando PHP (XAMPP) + Composer en Windows**:
     - Instalar PHP 8.2+ (por ejemplo mediante XAMPP) y **Composer**.
     - En el archivo `php.ini` de XAMPP (`C:\xampp\php\php.ini`), descomentar (quitar el `;` inicial) las extensiones requeridas por Laravel, PhpSpreadsheet, DomPDF y PostgreSQL:
       - `extension=gd`
       - `extension=zip`
       - `extension=pdo_pgsql`
       - `extension=pgsql`
       - `extension=fileinfo`
       - `extension=mbstring`
       - `extension=openssl`
       - `extension=curl`
     - Ejecutar dentro de `api/`:
       ```bash
       cd api
       composer install --no-dev --optimize-autoloader
       ```
   - **Alternativa B — Extrayendo `vendor/` desde el contenedor Docker**:
     - Si Docker se encuentra en ejecución, es posible generar y copiar la carpeta `vendor/` directamente sin configurar XAMPP local:
       ```bash
       docker exec -it sciem_api composer install --no-dev --optimize-autoloader
       docker cp sciem_api:/var/www/vendor ./api/vendor
       ```
4. Si corresponde al primer despliegue o existen migraciones nuevas, generar `sci_inicial.sql` desde Docker según la **Sección 6.2** e importarlo en el PostgreSQL del servidor.

### 8.2. Carga del Backend (`api/` → carpeta `sci_api/` vía FTP)
- Transferir el contenido de `api/` al directorio del backend en el servidor (por ejemplo `sci_api/`).
- **Conservar intacto** el archivo `.env` de producción del servidor (verificando únicamente `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `APP_KEY`, `APP_TIMEZONE=America/La_Paz`, `CACHE_STORE=file`, `SESSION_DRIVER=file` y `MAIL_*`).
- Para actualizaciones parciales posteriores, basta con subir únicamente los archivos modificados dentro de `app/`, `routes/`, `database/` o `config/`.
- Verificar por FTP los permisos de escritura (`775` o `755` según la configuración del servidor) en `sci_api/storage/` (`storage/app/public/`, `storage/app/backups/`, `storage/framework/`, `storage/logs/`) y `sci_api/bootstrap/cache/`.
- **Consideraciones operativas de hosting sin SSH**:
  - Las fotografías de estudiantes y verificaciones QR se sirven mediante endpoints autenticados (`/api/estudiante/foto/{id}` y `/api/estudiante/foto-verificacion/{idExamen}/{idEstudiante}`), por lo que no dependen de `php artisan storage:link`.
  - El respaldo diario automático de PostgreSQL se ejecuta al finalizar la primera petición HTTP de cada jornada (`AppServiceProvider`), sin requerir cron por SSH.

### 8.3. Carga del Frontend (`gui/dist/` → carpeta `public_html/` vía FTP)
1. Acceder por FTP al directorio público web (por ejemplo `public_html/`).
2. Eliminar dentro de `assets/` los archivos `.js` y `.css` de compilaciones anteriores para evitar conflictos de caché.
3. Subir el contenido actualizado de `gui/dist/`:
   - `index.html` *(reemplazar siempre, dado que referencia los nuevos hashes generados en `assets/`)*
   - `assets/` *(nuevos paquetes `.js`, `.css` e imágenes)*
   - `sci.apk` *(cuando exista una nueva compilación móvil)*
4. Verificar la presencia del archivo `.htaccess` en la raíz pública para habilitar el enrutamiento SPA de React Router sin errores `404` al recargar vistas internas.

---

## 9. Pruebas y Verificación de Calidad

- **Pruebas del Backend (Laravel / PHPUnit)**:
  ```bash
  docker exec -it sciem_api php artisan test
  ```
- **Verificación de tipos, compilación y lint del Frontend**:
  ```bash
  cd gui
  npm run build
  npm run lint
  ```

---

## 10. Solución de Problemas Frecuentes

| Problema | Causa / Solución |
|---|---|
| Error de conexión a BD en Docker (`could not translate host name`) | Verificar que `DB_HOST=db` en `api/.env` y que `POSTGRES_*` en `.env` raíz coincida con `DB_*` en `api/.env`. |
| El frontend en producción muestra una versión desactualizada | Reemplazar tanto `assets/` como `index.html` en el servidor y recargar el navegador limpiando caché (`Ctrl + F5`). |
| La APK mantiene una versión previa del cliente web | Ejecutar en orden: `npm run build` → `npx cap sync android` → `.\gradlew.bat assembleDebug` y reinstalar el APK generado. |
| Error `403` o `422` al escanear QR o registrar expulsiones | Confirmar que la evaluación esté dentro de su rango horario (`fecha`, `hora_ini`–`hora_fin` en zona `America/La_Paz`) y que el auxiliar esté asignado al examen. |
| `git push` rechazado por archivo superior a 100 MB (`sci.apk`) | Remover el seguimiento con `git rm --cached gui/public/sci.apk`, mantener `*.apk` en `gui/.gitignore` y subir el APK por FTP. |
