# Arquitectura, stack y despliegue en AWS Lightsail

Documento técnico de Lucimakeup Store. Explica el stack elegido, el porqué de cada decisión, el modelo de datos, el modelo de seguridad y los pasos con los que se montó el proyecto en una instancia de AWS Lightsail con dominio y HTTPS.

Para una visión general del proyecto, consulta el [README](../README.md).

## Índice

1. [Arquitectura](#1-arquitectura)
2. [Stack tecnológico y decisiones](#2-stack-tecnológico-y-decisiones)
3. [Estructura del código](#3-estructura-del-código)
4. [Modelo de datos](#4-modelo-de-datos)
5. [API](#5-api)
6. [Modelo de seguridad](#6-modelo-de-seguridad)
7. [Despliegue en AWS Lightsail](#7-despliegue-en-aws-lightsail)
8. [Operación y mantenimiento](#8-operación-y-mantenimiento)
9. [Problemas encontrados y cómo se resolvieron](#9-problemas-encontrados-y-cómo-se-resolvieron)
10. [Limitaciones y mejoras recomendadas](#10-limitaciones-y-mejoras-recomendadas)

---

## 1. Arquitectura

Una sola instancia ejecuta todo: el proxy web, la aplicación y la base de datos.

```
                      Internet
                         |
               luciamakeup.shop  (registro DNS A)
                         |
                 IP estática de Lightsail
                         |
        +----------------+-----------------------------+
        |  Instancia Lightsail (Ubuntu)                |
        |                                              |
        |  Nginx  :80/:443  (HTTPS, Certbot)           |
        |     |  proxy_pass                            |
        |     v                                        |
        |  Node.js + Express  127.0.0.1:3000  (PM2)    |
        |     |-- sirve public/  (HTML, CSS, JS, img)  |
        |     |-- expone /api/*                        |
        |     v                                        |
        |  MySQL  localhost:3306  (solo local)         |
        +----------------------------------------------+
```

Puntos clave:

- **Un solo proceso sirve frontend y API.** Express entrega los archivos de `public/` y responde `/api/*`. Esto elimina CORS entre frontend y API en producción y reduce las piezas a mantener.
- **Nginx es lo único expuesto.** Node escucha solo en el puerto 3000 y MySQL solo en local. El firewall de Lightsail deja abiertos únicamente los puertos 22, 80 y 443.
- **El frontend usa rutas relativas.** Todas las llamadas son `fetch('/api/...')`, por lo que el mismo código funciona en local y en producción sin cambios.

## 2. Stack tecnológico y decisiones

| Componente | Elección | Por qué |
| --- | --- | --- |
| Frontend | HTML, CSS y JavaScript sin framework | El proyecto nació así. No hay paso de compilación, y cualquier archivo se puede editar y publicar con un `git pull`. |
| Backend | Node.js 20 + Express 5 | Un solo lenguaje en cliente y servidor, y una API pequeña (menos de veinte rutas). Express 5 requiere Node 18 o superior. |
| Base de datos | MySQL con `mysql2` | El esquema es relacional (clientes, pedidos, detalle, productos) con claves foráneas. `mysql2` ofrece pool de conexiones y consultas parametrizadas. |
| Configuración | `dotenv` | Las credenciales viven en un `.env` fuera del repositorio. |
| Correo | `nodemailer` + SMTP de Gmail | Envía el enlace de recuperación de contraseña. Gmail con contraseña de aplicación evita montar y mantener un servidor de correo propio, y los mensajes salen desde los servidores de Google. Cambiar de proveedor solo requiere modificar variables de entorno. |
| Proxy web | Nginx | Termina HTTPS, reenvía a Node y mantiene a Node sin exposición directa. |
| Procesos | PM2 | Reinicia la aplicación si falla y la arranca con el servidor (`pm2 startup`). |
| HTTPS | Certbot + Let's Encrypt | Certificado gratuito con renovación automática. |
| Hosting | AWS Lightsail | Precio fijo mensual, IP estática y firewall sencillos, y un servidor completo donde corre Node y MySQL juntos. |
| Código fuente | GitHub, rama `main` | El servidor hace `git pull` de `main`. No se edita código en el servidor. |

### Por qué Lightsail y no Hostinger

El primer intento fue Hostinger, pero el plan contratado no soporta Node.js. Se evaluaron estas alternativas:

| Alternativa | Resultado |
| --- | --- |
| Reescribir el backend en PHP y quedarse en Hostinger | Viable (la API es pequeña), pero implica reescribir `server.js`. |
| AWS Amplify para el frontend y otro servicio para la API | Amplify no ejecuta Express, así que habría que dividir el proyecto. |
| Frontend en AWS y MySQL de Hostinger | La base de datos en hosting compartido normalmente rechaza conexiones remotas, y exige IP fija y exponer credenciales por internet. |
| **Una instancia Lightsail con todo (elegida)** | El código funciona sin reescribirse, la base de datos queda en local, y la IP estática es gratuita mientras esté asociada. |
| EC2 | Equivalente a Lightsail con más control y más pasos (Security Groups, IP elástica). Para una demo no aporta ventajas. |

### Por qué MySQL en la misma instancia

Para esta demo se eligió MySQL local por tres razones: no hay red externa que asegurar, no hay latencia entre servidores y no se paga un servicio adicional. La contrapartida es que los respaldos son responsabilidad de quien administra: conviene activar las instantáneas automáticas de Lightsail.

## 3. Estructura del código

```
server.js                  API Express (un solo archivo)
public/                    Raíz estática. Es lo único que el navegador puede pedir
  js/adminAuth.js          Verificación de rol y envío de la clave de administrador (fetchAdmin)
  js/admin.js              CRUD de productos
  js/usuarios.js           CRUD de usuarios
  js/pedidos.js            Listado y detalle de pedidos
  js/mensajes.js           Mensajes de contacto
  js/main.js, productos.js, carrito.js, checkout.js, login.js, registro.js, ...
lucimakeup_db.sql/         Esquema y datos iniciales
```

### Cómo se arma el catálogo

El catálogo original (productos con id hasta 408) está escrito a mano en el HTML de las páginas de categoría. Los productos creados desde el panel se leen de la base de datos (`GET /api/productos`) y `js/productos.js` los dibuja:

- **Páginas de categoría:** `agregarProductosNuevos` agrega una sección "Nuevos productos" con los productos cuyo `Categoria_idCategoria` corresponde a la página y cuyo id es mayor que `ULTIMO_ID_CATALOGO_FIJO` (408). La correspondencia está en `CATEGORIA_POR_PAGINA`: 1 = `maquillaje.html`, 2 = `cuidadoPersonal.html`, 3 = `hogar.html`, 4 = `papeleria.html`.
- **Buscador:** el campo de la cabecera lleva a `categorias.html?busqueda=...`, que consulta `/api/productos?buscar=` y dibuja los resultados. Encuentra tanto productos originales como nuevos.
- **Panel de administración:** la categoría se elige de una lista (Maquillaje, Cuidado Personal, Estilo y Vida, Papelería). Esa elección decide en qué página aparece el producto.

Los productos originales conservan categorías que no coinciden con los nombres de la tabla `categoria` (por ejemplo, los de papelería, 101 a 111, tienen la categoría 1). No afecta al catálogo, porque esos productos ya están escritos en sus páginas. Sí se nota al editarlos en el panel, donde la lista mostrará "Maquillaje" para un producto de papelería. Guardar sin cambiar la lista conserva el valor.

`server.js` publica solo `public/` (`express.static(path.join(__dirname, 'public'))`). Antes publicaba la carpeta completa del proyecto, lo que exponía `server.js`, `package.json` y cualquier `.env` presente. Con `public/`, esas rutas responden 404.

Todo el texto que viene de la base de datos se inserta en las vistas de administración con `textContent`, no con `innerHTML`, para impedir que un nombre o mensaje con HTML se ejecute en el navegador del administrador.

## 4. Modelo de datos

Base de datos `lucimakeup_db`, motor InnoDB, codificación `utf8mb4`.

```
categoria 1---N producto 1---N detallepedido N---1 pedido N---1 cliente
                                                    |
                                                    1---N pago

mensajes_contacto   (independiente; se cruza con cliente por correo)
password_reset      (N---1 cliente; enlaces de recuperación de contraseña)
```

| Tabla | Contenido |
| --- | --- |
| `categoria` | Maquillaje, Cuidado Personal, Estilo y Vida, Papelería |
| `producto` | Nombre, descripción, precio, stock, categoría, imagen |
| `cliente` | Nombre, apellido, teléfono, correo (único), contraseña, fecha de registro |
| `pedido` | Fecha, subtotal, impuesto, envío, total, estado, cliente |
| `detallepedido` | Producto, pedido, precio unitario, cantidad, subtotal |
| `pago` | Pedido, monto, método, estado, fecha |
| `mensajes_contacto` | Nombre, teléfono, correo, mensaje, fecha de envío |
| `password_reset` | Cliente, hash SHA-256 del token, fecha de expiración, indicador de uso |

Todas las claves foráneas usan `ON DELETE CASCADE`. Eliminar un cliente elimina sus pedidos, y eliminar un producto elimina sus líneas de pedido. La vista de usuarios avisa cuántos pedidos se perderán antes de eliminar.

`/api/pedido` asigna al cliente con ID 1 los pedidos de compradores sin sesión. No elimines a ese usuario.

## 5. API

Base: `https://luciamakeup.shop/api`

### Rutas públicas

| Método y ruta | Descripción |
| --- | --- |
| `GET /productos` | Lista de productos. Parámetro opcional `buscar` (nombre o descripción) |
| `GET /productos/:id` | Un producto por ID |
| `POST /registro` | Crea un cliente (`nombre`, `apellido`, `telefono`, `email`, `password`) |
| `POST /login` | Valida correo y contraseña |
| `POST /contacto` | Guarda un mensaje (`nombre`, `telefono`, `correo`, `mensaje`) |
| `POST /pedido` | Crea el pedido y sus líneas de detalle |
| `POST /recuperar` | Recibe `{ correo }`. Responde siempre el mismo mensaje, exista o no el correo. Si existe, genera un token y envía el enlace por correo |
| `POST /restablecer` | Recibe `{ token, password }` (6 a 50 caracteres). Cambia la contraseña si el token existe, no expiró y no se usó |

### Rutas de administración

Exigen la cabecera `x-admin-key`.

| Método y ruta | Descripción |
| --- | --- |
| `POST /admin/productos`, `PUT` y `DELETE /admin/productos/:id` | CRUD de productos |
| `POST /admin/imagenes?nombre=<archivo>` | Recibe la imagen como cuerpo binario (`Content-Type: image/jpeg`, `image/png`, `image/webp` o `image/gif`, máximo 5 MB). La guarda en `public/img` y responde `{ exito, ruta: "img/<nombre>" }`. Esa ruta es la que se guarda en `producto.imagen` |
| `GET /admin/clientes` | Lista de usuarios con cantidad de pedidos. Parámetro `buscar`. Nunca devuelve la contraseña |
| `POST /admin/clientes`, `PUT` y `DELETE /admin/clientes/:id` | CRUD de usuarios |
| `GET /admin/pedidos` | Pedidos con cliente, productos (nombre, imagen, categoría, precio, cantidad) y pago. Parámetros `buscar` y `estado`. Máximo 200 |
| `GET /admin/mensajes` | Mensajes de contacto con el campo `es_usuario`, resuelto comparando el correo (sin distinguir mayúsculas) con la tabla `cliente` |

Códigos de respuesta de administración: `403` si la clave es incorrecta, `500` si el servidor no tiene `ADMIN_KEY` configurada, `400` si la validación falla, `409` si el correo ya existe y `404` si el registro no existe.

## 6. Modelo de seguridad

| Medida | Detalle |
| --- | --- |
| Consultas parametrizadas | Todas las consultas usan `?`, lo que evita la inyección SQL |
| Directorio público acotado | Solo se sirve `public/` |
| Secretos fuera del repositorio | `.env` está en `.gitignore`. `node_modules/` tampoco se sube |
| Clave de administrador | Middleware `requiereAdmin` sobre `/api/admin`. Distingue clave ausente en el servidor (500) de clave incorrecta (403) |
| Puertos | Solo 22, 80 y 443. MySQL (3306) y Node (3000) no se exponen |
| MySQL | Usuario propio con permisos solo sobre `lucimakeup_db`, sin acceso remoto |
| XSS en el panel | Los datos de usuarios y mensajes se pintan con `textContent` |
| Subida de imágenes | El formato se identifica por los primeros bytes del archivo, no por la extensión ni el tipo declarado. Se admiten JPG, PNG, WEBP y GIF. SVG no se admite porque puede contener scripts. El nombre final se genera en el servidor (nombre original reducido a `a-z`, `0-9` y guiones, más un sufijo aleatorio y la extensión detectada), por lo que no hay recorrido de rutas ni se sobrescriben imágenes existentes |
| HTTPS | Certificado de Let's Encrypt y redirección de HTTP a HTTPS |
| Recuperación de contraseña | El token son 32 bytes aleatorios (`crypto.randomBytes`). En la base solo se guarda su hash SHA-256. Vale 60 minutos y se usa una sola vez: el uso se marca con un `UPDATE ... WHERE usado = 0 AND expira > NOW()`, por lo que dos peticiones simultáneas no pueden consumirlo a la vez. Pedir un enlace nuevo invalida los anteriores. La respuesta de `/recuperar` no revela si el correo está registrado. Hay un límite de 3 solicitudes por hora por correo y 10 cada 15 minutos por IP (en memoria, se reinicia con el servidor). El enlace se arma con `APP_URL`, no con la cabecera `Host` de la petición |

El inicio de sesión del navegador decide qué enlaces se muestran, pero no autoriza nada por sí mismo. La protección real de los datos es la `ADMIN_KEY`, que el servidor verifica en cada petición.

## 7. Despliegue en AWS Lightsail

Estos son los pasos con los que se montó el proyecto. Dominio: `luciamakeup.shop`. Usuario del servidor: `ubuntu`.

### 7.1 Crear la instancia y abrir puertos

1. En Lightsail, crea una instancia Linux con el blueprint **OS only: Ubuntu** (22.04 o 24.04). El plan de 5 USD o el de 3,50 USD alcanza.
2. En la pestaña **Networking** de la instancia, en **IPv4 Firewall**, deja estas reglas:
   - SSH, TCP, puerto 22
   - HTTP, TCP, puerto 80
   - HTTPS, TCP, puerto 443
3. No abras el puerto 3306. MySQL solo se usa dentro del servidor.
4. En **Networking**, crea una **IP estática** y asóciala a la instancia. Así la dirección no cambia al reiniciar.

### 7.2 Instalar el software base

Conéctate por SSH (botón **Connect using SSH** en Lightsail, usuario `ubuntu`):

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git nginx mysql-server
sudo npm install -g pm2
```

Verifica las versiones:

```bash
node -v && git --version && nginx -v && mysql --version && pm2 -v
```

### 7.3 Clonar el proyecto y crear la base de datos

```bash
cd ~
git clone https://github.com/AdrianaMora27/Lucimakup.git
```

Crea la base y un usuario propio. Usa una contraseña de **solo letras y números**:

```bash
sudo mysql
```

```sql
CREATE DATABASE lucimakeup_db CHARACTER SET utf8mb4;
CREATE USER 'lucimakeup'@'localhost' IDENTIFIED BY 'TU_CLAVE_SIMPLE';
GRANT ALL PRIVILEGES ON lucimakeup_db.* TO 'lucimakeup'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

El archivo `lucimakeup_db.sql/lucimakeup_db.sql` no crea ni selecciona la base, así que se indica al importar. Además, sus dos filas de ejemplo de `detallepedido` (líneas 88 a 90) apuntan a los productos 1 y 2, que no existen, y MySQL rechaza la clave foránea. Se genera una copia sin esas filas:

```bash
sed '88,90d' ~/Lucimakup/lucimakeup_db.sql/lucimakeup_db.sql > ~/lucimakeup_limpio.sql
grep -n "INSERT INTO \`detallepedido\`" ~/lucimakeup_limpio.sql   # no debe mostrar nada
sudo mysql lucimakeup_db < ~/lucimakeup_limpio.sql
```

Verifica la importación:

```bash
sudo mysql lucimakeup_db -e "SHOW TABLES; SELECT COUNT(*) FROM producto;"
```

Deben aparecer ocho tablas, incluidas `mensajes_contacto` y `password_reset`.

> **Instalaciones anteriores:** si la base se creó antes de que el script incluyera `mensajes_contacto` o `password_reset`, esas tablas no existen y el formulario de contacto o la recuperación de contraseña fallan. Créalas sin tocar el resto. Primero `mensajes_contacto`:
> ```bash
> sudo mysql lucimakeup_db -e "CREATE TABLE IF NOT EXISTS mensajes_contacto (
>   idMensaje int(11) NOT NULL AUTO_INCREMENT,
>   nombre varchar(100) NOT NULL,
>   telefono varchar(15) NOT NULL DEFAULT '',
>   email varchar(200) NOT NULL,
>   mensaje varchar(500) NOT NULL,
>   fecha_envio datetime NOT NULL DEFAULT current_timestamp(),
>   PRIMARY KEY (idMensaje)
> ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;"
> ```

### 7.4 Configurar y arrancar la aplicación

```bash
cd ~/Lucimakup
npm ci --omit=dev
cp .env.example .env
nano .env
```

Contenido del `.env`:

```
PORT=3000
DB_HOST=localhost
DB_USER=lucimakeup
DB_PASSWORD=TU_CLAVE_SIMPLE
DB_NAME=lucimakeup_db
DB_PORT=3306
DB_SSL=false
ADMIN_KEY=una-clave-larga-y-propia
APP_URL=https://luciamakeup.shop
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=tucuenta@gmail.com
SMTP_PASSWORD=LAS16LETRASDELACONTRASENADEAPLICACION
SMTP_TLS_STRICT=true
MAIL_FROM=Lucimakeup Store <tucuenta@gmail.com>
```

Las variables de correo se explican en la sección 7.9. Prueba que conecta a la base (detén con `Ctrl+C`). Debe mostrar `Conectado exitosamente a la base de datos`:

```bash
node server.js
```

Inicia la aplicación con PM2 y haz que arranque con el servidor:

```bash
pm2 start server.js --name lucimakeup
pm2 save
pm2 startup
```

`pm2 startup` imprime una línea que empieza con `sudo env PATH=...`. Hay que ejecutarla. En esta instancia fue:

```bash
sudo env PATH=$PATH:/usr/bin /usr/lib/node_modules/pm2/bin/pm2 startup systemd -u ubuntu --hp /home/ubuntu
pm2 save
```

Verifica:

```bash
pm2 status
systemctl is-enabled pm2-ubuntu            # debe responder: enabled
curl -s localhost:3000/api/productos | head -c 300
```

### 7.5 Configurar Nginx como proxy inverso

```bash
sudo nano /etc/nginx/sites-available/lucimakeup
```

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name luciamakeup.shop www.luciamakeup.shop;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Agrega también `client_max_body_size 6m;` dentro del bloque `server`, justo debajo de `server_name`. Nginx rechaza por defecto cuerpos de más de 1 MB con un error 413, y sin esa línea no se podrían subir imágenes de productos de mayor tamaño (el límite de la aplicación es 5 MB). Certbot conserva esta línea al editar el archivo.

Activa el sitio, quita el de ejemplo, valida y recarga:

```bash
sudo ln -s /etc/nginx/sites-available/lucimakeup /etc/nginx/sites-enabled/lucimakeup
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

Nginx conserva las cabeceras personalizadas como `x-admin-key`, por lo que el panel de administración funciona a través del proxy.

### 7.6 Configurar el DNS

En el proveedor del dominio, crea registros que apunten a la IP estática de la instancia:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| `A` | `@` (luciamakeup.shop) | IP estática |
| `A` o `CNAME` | `www` | IP estática (o `luciamakeup.shop`) |

Verifica desde el servidor:

```bash
dig +short luciamakeup.shop
dig +short www.luciamakeup.shop
```

Ambos deben devolver la IP de la instancia. Prueba `http://luciamakeup.shop` en el navegador.

### 7.7 Activar HTTPS con Certbot

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d luciamakeup.shop -d www.luciamakeup.shop
```

Indica un correo, acepta los términos y elige la opción de **redirigir HTTP a HTTPS**. Comprueba la renovación automática:

```bash
sudo certbot renew --dry-run
```

El sitio queda en `https://luciamakeup.shop`.

### 7.8 Comprobaciones finales

1. La IP del dominio es una IP estática asociada a la instancia.
2. Tras `sudo reboot`, el sitio vuelve solo (PM2, Nginx y MySQL arrancan con el servidor).
3. Funcionan el registro, el inicio de sesión, el carrito, el checkout y el formulario de contacto.
4. Funcionan las cuatro vistas del panel de administración con la `ADMIN_KEY`.
5. `https://luciamakeup.shop/server.js` y `https://luciamakeup.shop/package.json` responden 404.

### 7.9 Correo para la recuperación de contraseña

La aplicación envía el correo con `nodemailer` a un servidor SMTP definido en el `.env`. En esta instalación se usa **Gmail** con una contraseña de aplicación.

Se descartó instalar un servidor de correo propio (Postfix), por estas razones:

- AWS restringe por defecto el puerto 25 de salida en sus instancias, y levantar la restricción exige una solicitud a AWS.
- Los correos enviados directamente desde una IP de AWS sin DNS inverso, SPF ni DKIM suelen llegar a spam o ser rechazados por Gmail y Outlook.
- Con Gmail como relé, los mensajes salen de los servidores de Google y la entrega no depende de la reputación de la IP de la instancia.

**Requisitos de la cuenta de Gmail**

- Una cuenta personal, preferiblemente dedicada al proyecto. Las cuentas de trabajo o de centro educativo y las protegidas con Protección Avanzada no ofrecen contraseñas de aplicación.
- Verificación en dos pasos activada. Sin ella no se pueden crear contraseñas de aplicación.
- Una contraseña de aplicación, creada en `https://myaccount.google.com/apppasswords`. Son 16 letras: se copian **sin los espacios** que muestra Google. Google las desaconseja en general y las revoca al cambiar la contraseña de la cuenta. Se usan aquí porque la aplicación no implementa "Iniciar sesión con Google".

**1. Crear la tabla `password_reset`** en una base ya existente (no hace falta si se importó el script actual):

```bash
sudo mysql lucimakeup_db <<'SQL'
CREATE TABLE IF NOT EXISTS `password_reset` (
  `idReset` int(11) NOT NULL AUTO_INCREMENT,
  `Cliente_idCliente` int(11) NOT NULL,
  `token_hash` char(64) NOT NULL,
  `expira` datetime NOT NULL,
  `usado` tinyint(1) NOT NULL DEFAULT 0,
  `creado` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`idReset`),
  UNIQUE KEY `token_hash_UNIQUE` (`token_hash`),
  KEY `fk_PasswordReset_Cliente1_idx` (`Cliente_idCliente`),
  CONSTRAINT `fk_PasswordReset_Cliente1` FOREIGN KEY (`Cliente_idCliente`) REFERENCES `cliente` (`idCliente`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SQL
sudo mysql lucimakeup_db -e "SHOW TABLES;"
```

**2. Agregar las variables al `.env`:**

```
APP_URL=https://luciamakeup.shop
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=tucuenta@gmail.com
SMTP_PASSWORD=LAS16LETRASDELACONTRASENADEAPLICACION
SMTP_TLS_STRICT=true
MAIL_FROM=Lucimakeup Store <tucuenta@gmail.com>
```

| Variable | Notas |
| --- | --- |
| `SMTP_PORT` y `SMTP_SECURE` | 587 con `SMTP_SECURE=false` usa STARTTLS. La alternativa es 465 con `SMTP_SECURE=true` (TLS directo) |
| `SMTP_TLS_STRICT` | Con `true` se valida el certificado del servidor. Sin esta variable la aplicación no lo valida, porque está pensada también para un SMTP local sin certificado |
| `MAIL_FROM` | Debe usar la cuenta de `SMTP_USER`. Gmail suele sustituir un remitente distinto del autenticado |
| `SMTP_PASSWORD` | Sin espacios, comillas ni `#` |
| `APP_URL` | Se usa para armar el enlace del correo. Si falta, el enlace apunta a `localhost` |

**3. Instalar la dependencia y reiniciar:**

```bash
cd ~/Lucimakup
npm ci --omit=dev
chmod 600 .env
pm2 restart lucimakeup --update-env
pm2 logs lucimakeup --lines 10 --nostream
```

**4. Probar el flujo.** Usa un usuario cuyo correo sea un buzón al que tengas acceso. Los datos de ejemplo del script SQL incluyen direcciones que pueden pertenecer a otras personas, por lo que no deben usarse para esta prueba.

1. En `https://luciamakeup.shop/recuperar.html`, escribe el correo del usuario.
2. Revisa la bandeja de entrada (y la carpeta de spam) y abre el enlace del correo.
3. Escribe la contraseña nueva e inicia sesión con ella.
4. Abre el mismo enlace otra vez: debe indicar que ya fue usado.

**Si falla**, `pm2 logs lucimakeup --lines 20 --nostream` muestra el error de envío:

| Error en los logs | Causa |
| --- | --- |
| `Invalid login: 535` | La contraseña de aplicación está mal copiada (por ejemplo, con espacios), la verificación en dos pasos no está activa o `SMTP_USER` no coincide con la cuenta que la creó |
| `Application-specific password required` | Se usó la contraseña normal de la cuenta |
| `ETIMEDOUT` o `ECONNECTION` | La instancia no llega a `smtp.gmail.com`. Probar el puerto 465 con `SMTP_SECURE=true` |
| Sin error, pero el correo no llega | Revisar spam y que el correo del usuario en `cliente` sea el escrito, sin distinguir mayúsculas |
| El enlace apunta a `localhost` | Falta `APP_URL`, o no se reinició con `--update-env` |
| Código 429 al pedir el enlace | Límite de 3 solicitudes por hora por correo. Reiniciar con `pm2 restart lucimakeup` borra el contador |

**Notas de uso**

- Google limita el envío diario de la cuenta (la documentación de Google Workspace indica 2.000 mensajes por día para el servidor SMTP de Gmail), más que suficiente para una demostración.
- Si el envío deja de funcionar tras cambiar la contraseña de la cuenta, hay que crear una contraseña de aplicación nueva.
- Al terminar, la contraseña de aplicación se revoca en la misma página donde se creó.

**Alternativa sin cuenta externa: Mailpit.** No se usó en esta instalación. Es un servidor SMTP de pruebas que recibe los correos y los muestra en una bandeja web, sin entregarlos a internet. Se instala con `sudo sh < <(curl -sL https://raw.githubusercontent.com/axllent/mailpit/develop/install.sh)` y se ejecuta con `mailpit --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025`. Por defecto escucha en `0.0.0.0` y su bandeja no tiene contraseña, por eso se fija a `127.0.0.1` y se abre con un túnel SSH (`ssh -i LLAVE.pem -L 8025:127.0.0.1:8025 ubuntu@<IP-ESTATICA>`, y `http://localhost:8025` en el navegador). Las variables serían `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025` y `SMTP_TLS_STRICT=false`, sin usuario ni contraseña. Para dejarlo como servicio, consulta la guía de systemd de Mailpit.

## 8. Operación y mantenimiento

### Publicar cambios

```bash
cd ~/Lucimakup && git pull && npm ci --omit=dev && pm2 restart lucimakeup
```

Reglas:

- No edites código en el servidor. Un cambio local allí bloquea el `git pull`.
- Usa `npm ci --omit=dev`, no `npm install`, al actualizar. `npm install` reescribe `package-lock.json` y el siguiente `git pull` se detiene con "Your local changes ... would be overwritten". Si ya ocurrió: `git checkout -- package-lock.json && git pull`.
- No vuelvas a importar el `.sql` completo al actualizar: borraría los clientes y pedidos nuevos.
- `git pull` no modifica tablas. Los cambios de esquema se aplican a mano con `sudo mysql lucimakeup_db`.
- Si el código usa una variable de entorno nueva, agrégala al `.env` del servidor antes de reiniciar.
- Los cambios solo en `public/` (HTML, CSS, JS del navegador) no requieren reiniciar PM2. Los cambios en `server.js` sí.

El flujo completo, con ramas de trabajo y cómo volver a una versión anterior, está en [ACTUALIZACIONES.md](../ACTUALIZACIONES.md).

### Imágenes de productos subidas desde el panel

- Las imágenes se guardan en `~/Lucimakup/public/img` del servidor y quedan como archivos sin versionar para git. El `git pull` no las borra ni entra en conflicto, porque el nombre incluye un sufijo aleatorio.
- Esas imágenes **no están en GitHub ni en tu computador**. Un respaldo (instantánea de Lightsail) las incluye. Si necesitas llevarlas al repositorio: `scp -r ubuntu@<IP>:~/Lucimakup/public/img/ ./public/` y haz commit.
- En el servidor, `git status` las muestra como archivos sin seguimiento (`??`). No bloquean el `git pull`. No uses `git clean`, `git stash -u` ni `git add -A` allí: borrarían las imágenes o las subirían al repositorio.
- Si recreas la instancia desde GitHub sin restaurar un respaldo, los productos subidos desde el panel perderán su imagen, aunque sigan en la base de datos.
- Al eliminar o reemplazar un producto, su imagen anterior no se borra de `img` (ver sección 10).

### Comandos útiles

```bash
pm2 status                      # estado de la app
pm2 logs lucimakeup             # registros de la app
pm2 restart lucimakeup          # reiniciar la app
sudo systemctl status nginx     # estado de Nginx
sudo nginx -t                   # validar la configuración de Nginx
sudo systemctl status mysql     # estado de MySQL
```

### Consultas frecuentes a la base de datos

```bash
sudo mysql lucimakeup_db -e "SELECT idCliente, Nombre, Apellido, Email, fecha_registro FROM cliente;"
sudo mysql lucimakeup_db -e "SELECT idPedido, fecha, total, Estado, Cliente_idCliente FROM pedido ORDER BY fecha DESC LIMIT 10;"
```

### Respaldos y costos

- Activa las **instantáneas automáticas** de la instancia en Lightsail. Contienen el sistema y la base de datos.
- Para un respaldo solo de datos: `sudo mysqldump lucimakeup_db > respaldo.sql`.
- Una IP estática sin instancia asociada se cobra. Si eliminas la instancia, libera también la IP estática.

## 9. Problemas encontrados y cómo se resolvieron

| Problema | Causa | Solución |
| --- | --- | --- |
| El plan de Hostinger no ejecuta la aplicación | No soporta Node.js | Migrar a Lightsail, donde corre `server.js` sin cambios |
| El detalle de producto fallaba fuera de la máquina local | `detalleproductos.js` llamaba a `http://localhost:3000/api/...` | Rutas relativas `/api/...` |
| Archivos con error 404 en Linux | `carrito.html` pedía `JS/carrito.js` y `hogar.html` pedía `detallesproductos.js`. Linux distingue mayúsculas y el segundo nombre no existía | Corregir las rutas a `js/carrito.js` y `js/detalleproductos.js` |
| El código y la configuración del servidor eran descargables | `express.static(__dirname)` publicaba toda la carpeta | Mover el frontend a `public/` y servir solo esa carpeta |
| El panel de administración respondía "no autorizado" | Faltaba `ADMIN_KEY` en el `.env`, o el valor escrito no coincidía | Mensajes distintos para clave ausente (500) y clave incorrecta (403), y el panel vuelve a pedir la clave tras un 403 |
| La clave de administrador no coincidía aunque se copiara del `.env` | La clave generada tenía caracteres confundibles (`0`/`O`, `I`/`l`) y especiales | Usar claves de solo letras y números, de fácil transcripción |
| `dotenv` cortaba valores | El carácter `#` inicia un comentario en el `.env` | Usar contraseñas de solo letras y números |
| La importación del `.sql` fallaba | Dos filas de `detallepedido` apuntan a productos inexistentes | Importar una copia sin las líneas 88 a 90 |
| El formulario de contacto devolvía error al guardar | La tabla `mensajes_contacto` no estaba en el script SQL | Se agregó al script. En instancias existentes se crea a mano (sección 7.3) |
| `git pull` se detenía con "Your local changes to package-lock.json would be overwritten" | `npm install` en el servidor reescribió `package-lock.json` | Descartar el cambio local con `git checkout -- package-lock.json` y usar `npm ci --omit=dev`, que no modifica el archivo |
| Los productos creados desde el panel no aparecían en el catálogo ni en el buscador | Las páginas de categoría tienen las tarjetas escritas a mano y el buscador solo filtraba tarjetas fijas | Dibujar los productos nuevos desde `/api/productos` y hacer que el buscador consulte la base de datos (sección 3) |
| La recuperación de contraseña no enviaba correo | El flujo era una simulación en el navegador, sin rutas en el servidor | Rutas `/api/recuperar` y `/api/restablecer`, tabla `password_reset` y envío con Nodemailer por Gmail (sección 7.9) |
| Texto partido y desbordado en la tabla de usuarios | Relleno grande y botones en una sola línea | Contenedor con scroll horizontal y columnas cortas sin salto de línea |
| `node_modules` estaba incluido en el repositorio | Aunque `.gitignore` lo excluye, había archivos versionados | Se quitó del repositorio. El servidor ejecuta `npm ci --omit=dev` |

## 10. Limitaciones y mejoras recomendadas

Antes de usar el sitio con datos reales, en orden de prioridad:

1. **Cifrar contraseñas.** Hoy se guardan y comparan en texto plano. Usar `bcrypt` en registro, login y en el CRUD de usuarios del panel.
2. **Calcular los precios en el servidor.** `/api/pedido` confía en los precios y totales que envía el navegador. Debería leer el precio de la tabla `producto` y recalcular el total.
3. **Autenticación real.** Reemplazar la `ADMIN_KEY` compartida y el rol deducido por el correo por sesiones o tokens (JWT) con un campo de rol en la tabla `cliente`.
4. **Registrar pago y dirección de envío.** Guardar la dirección en `pedido` y crear el registro en `pago`, para que la vista de pedidos los muestre.
5. **Limitar CORS y las peticiones.** `cors()` está abierto a cualquier origen. Con frontend y API en el mismo dominio se puede restringir. Agregar límite de peticiones en login y contacto.
6. **Correo de producción.** La recuperación depende de una cuenta Gmail personal y de su contraseña de aplicación, que Google desaconseja en general y revoca al cambiar la contraseña de la cuenta. Para uso real convendría un proveedor transaccional (Amazon SES con dominio verificado, Brevo u otro) con remitente del propio dominio, o OAuth2 con Gmail. El límite de solicitudes de recuperación vive en memoria; con más de una instancia habría que moverlo a la base de datos.
7. **Catálogo dirigido por la base de datos.** Dibujar todas las tarjetas desde `/api/productos` eliminaría las tarjetas escritas a mano y la constante `ULTIMO_ID_CATALOGO_FIJO`. Antes habría que corregir las categorías de los productos originales y los ids 206, 410 y 501, que están en las páginas pero no en la base de datos.
8. **Paginación** en las vistas de administración y **descontar stock** al confirmar un pedido.
   - **Limpiar imágenes huérfanas.** Al eliminar un producto o cambiarle la imagen, el archivo anterior se queda en `public/img`. Se puede borrar al actualizar o eliminar el producto, siempre que ningún otro producto use la misma ruta.
   - **Almacenamiento externo de imágenes** (por ejemplo, un bucket de Amazon S3) si el sitio crece o se usa más de una instancia.
9. **Respaldos automáticos** de la base de datos con `mysqldump` programado.
