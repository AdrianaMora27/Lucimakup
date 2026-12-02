# Lucimakeup Store

Tienda en línea de productos de belleza, cuidado personal, artículos para el hogar y papelería. Los clientes se registran, arman un carrito y generan pedidos. El administrador gestiona productos, usuarios, pedidos y mensajes de contacto desde un panel propio.

Proyecto académico (ficha ADSO 3186631). Está publicado en una instancia de AWS Lightsail con dominio y HTTPS.

## Características

### Para los clientes
- **Catálogo por categorías:** Maquillaje, Cuidado Personal, Hogar (Estilo y Vida) y Papelería. Los productos creados desde el panel aparecen solos en la sección "Nuevos productos" de la página de su categoría.
- **Buscador:** consulta la base de datos (nombre y descripción) y muestra los resultados en `categorias.html`.
- **Detalle de producto:** se consulta por ID desde la base de datos.
- **Registro e inicio de sesión:** los datos se guardan en la tabla `cliente`.
- **Carrito de compras:** se conserva en el navegador (`localStorage`), con cambio de cantidades, eliminación y cupones.
- **Checkout:** calcula el envío ($8.000, gratis desde $200.000) y registra el pedido y sus productos en la base de datos.
- **Confirmación del pedido** con resumen de la compra.
- **Formulario de contacto:** el mensaje queda guardado en la base de datos.
- **Recuperación de contraseña:** el cliente indica su correo y recibe un enlace de un solo uso, válido por 60 minutos, para crear una nueva contraseña.

### Para el administrador
Todas las vistas están enlazadas entre sí y comparten la misma clave de acceso (`ADMIN_KEY`).

| Vista | Qué permite |
| --- | --- |
| `admin.html` | Crear, editar y eliminar productos (inventario). La imagen se sube desde el computador, con vista previa, y se guarda en la carpeta `img`. |
| `usuarios.html` | Crear, editar y eliminar usuarios registrados. Muestra fecha y hora de registro y cantidad de pedidos de cada uno. Buscador por nombre, apellido o correo. |
| `pedidos.html` | Ver pedidos con fecha y hora, cliente, productos comprados (imagen, categoría, precio, cantidad), totales y pago. Filtros por estado y búsqueda. |
| `mensajes.html` | Ver los mensajes del formulario de contacto, con una columna que indica si el correo del remitente pertenece a un usuario registrado. |

## Tecnologías

| Capa | Tecnología |
| --- | --- |
| Frontend | HTML, CSS y JavaScript sin framework (carpeta `public/`) |
| Backend | Node.js 20 + Express 5 |
| Base de datos | MySQL (driver `mysql2`, pool de conexiones) |
| Correo | Nodemailer con SMTP de Gmail (contraseña de aplicación) |
| Despliegue | AWS Lightsail (Ubuntu), Nginx, PM2, Certbot (Let's Encrypt) |

El detalle de cada decisión y el paso a paso del despliegue están en [docs/ARQUITECTURA_Y_DESPLIEGUE.md](docs/ARQUITECTURA_Y_DESPLIEGUE.md).

## Estructura del proyecto

```
.
├── server.js                    # API Express y servidor de archivos estáticos
├── package.json
├── .env.example                 # Plantilla de variables de entorno
├── lucimakeup_db.sql/
│   └── lucimakeup_db.sql        # Esquema y datos iniciales de MySQL
├── public/                      # Único directorio que se sirve al navegador
│   ├── index.html, categorias.html, maquillaje.html, ...   # Tienda
│   ├── login.html, registro.html, recuperar.html, ...      # Cuenta
│   ├── carrito.html, checkout.html, confirmacion.html      # Compra
│   ├── admin.html, usuarios.html, pedidos.html, mensajes.html   # Panel de administración
│   ├── css/
│   ├── img/
│   └── js/
├── docs/
│   └── ARQUITECTURA_Y_DESPLIEGUE.md
├── ACTUALIZACIONES.md           # Cómo publicar cambios nuevos
└── README.md
```

## Ejecución en local

Requisitos: Node.js 20 o superior y MySQL.

```bash
git clone https://github.com/AdrianaMora27/Lucimakup.git
cd Lucimakup
npm install
```

1. Crea la base de datos e importa el esquema:
   ```bash
   mysql -u root -p -e "CREATE DATABASE lucimakeup_db CHARACTER SET utf8mb4;"
   mysql -u root -p lucimakeup_db < lucimakeup_db.sql/lucimakeup_db.sql
   ```
   Si MySQL rechaza la importación por las filas de ejemplo de `detallepedido` (apuntan a productos que no existen), consulta la sección 3 del documento técnico.
2. Copia `.env.example` a `.env` y completa los valores:
   ```bash
   cp .env.example .env
   ```
3. Inicia el servidor:
   ```bash
   npm start
   ```
4. Abre `http://localhost:3000`.

### Variables de entorno

| Variable | Descripción | Ejemplo |
| --- | --- | --- |
| `PORT` | Puerto de la aplicación | `3000` |
| `DB_HOST` | Servidor MySQL | `localhost` |
| `DB_USER` | Usuario de MySQL | `lucimakeup` |
| `DB_PASSWORD` | Contraseña de MySQL | |
| `DB_NAME` | Nombre de la base | `lucimakeup_db` |
| `DB_PORT` | Puerto de MySQL | `3306` |
| `DB_SSL` | `true` solo si la base es remota y exige SSL | `false` |
| `ADMIN_KEY` | Clave para las rutas `/api/admin` y las vistas de administración | |
| `APP_URL` | URL pública del sitio. Se usa para armar el enlace del correo de recuperación | `https://luciamakeup.shop` |
| `SMTP_HOST` | Servidor SMTP. Si queda vacío, el enlace solo se escribe en la consola del servidor | `smtp.gmail.com` |
| `SMTP_PORT` | Puerto SMTP (587 con STARTTLS, 465 con TLS directo) | `587` |
| `SMTP_SECURE` | `true` solo para SMTP sobre TLS directo (puerto 465) | `false` |
| `SMTP_USER` | Usuario SMTP. Con Gmail, la dirección completa de la cuenta | `tucuenta@gmail.com` |
| `SMTP_PASSWORD` | Contraseña SMTP. Con Gmail, la contraseña de aplicación de 16 letras, sin espacios | |
| `SMTP_TLS_STRICT` | `true` valida el certificado del servidor SMTP. Recomendado con Gmail | `true` |
| `MAIL_FROM` | Remitente de los correos. Con Gmail debe usar la misma cuenta de `SMTP_USER` | `Lucimakeup Store <tucuenta@gmail.com>` |

El archivo `.env` no se sube al repositorio. Usa contraseñas y claves de solo letras y números: el carácter `#` se lee como comentario y corta el valor.

**Correo de recuperación de contraseña.** Sin `SMTP_HOST`, el enlace de recuperación se escribe en la consola del servidor, lo que basta para desarrollo. Para enviar correos reales con Gmail hace falta una contraseña de aplicación; el procedimiento está en la sección 7.9 del [documento técnico](docs/ARQUITECTURA_Y_DESPLIEGUE.md).

## Acceso al panel de administración

1. Inicia sesión con un correo que contenga `admin`, por ejemplo `admin@lucimakeup.com`. Aparece el enlace "Panel Admin" en el menú.
2. Al abrir cualquier vista de administración, el navegador pide la clave. Debe coincidir con `ADMIN_KEY` del `.env` del servidor. Se guarda solo durante la sesión de la pestaña.

El servidor valida la clave en cada petición a `/api/admin`. El inicio de sesión no basta para modificar datos.

## API

| Método y ruta | Acceso | Descripción |
| --- | --- | --- |
| `GET /api/productos` | Público | Lista productos. Admite `?buscar=` |
| `GET /api/productos/:id` | Público | Detalle de un producto |
| `POST /api/registro` | Público | Registra un cliente |
| `POST /api/login` | Público | Valida correo y contraseña |
| `POST /api/contacto` | Público | Guarda un mensaje de contacto |
| `POST /api/pedido` | Público | Registra un pedido con sus productos |
| `POST /api/recuperar` | Público | Envía por correo el enlace para restablecer la contraseña |
| `POST /api/restablecer` | Público | Cambia la contraseña con el token del enlace |
| `POST` `PUT` `DELETE /api/admin/productos` | `x-admin-key` | CRUD de productos |
| `POST /api/admin/imagenes` | `x-admin-key` | Sube una imagen (JPG, PNG, WEBP o GIF, máx. 5 MB) a `public/img` y devuelve su ruta |
| `GET` `POST` `PUT` `DELETE /api/admin/clientes` | `x-admin-key` | CRUD de usuarios |
| `GET /api/admin/pedidos` | `x-admin-key` | Pedidos con cliente, productos y pago |
| `GET /api/admin/mensajes` | `x-admin-key` | Mensajes de contacto e indicador de usuario registrado |

## Limitaciones conocidas

El proyecto es una demostración académica. No es apto para producción con datos reales:

- Las contraseñas se guardan y se comparan en texto plano.
- `/api/pedido` acepta los precios y totales que envía el navegador.
- Si el comprador no inició sesión, el pedido se asigna al cliente con ID 1.
- La dirección de envío y el pago no se guardan en la base de datos, por lo que la vista de pedidos muestra "Sin pago registrado" en los pedidos nuevos.
- El rol de administrador en el navegador se decide por el correo, y la protección real es la `ADMIN_KEY`.
- Las vistas de administración no tienen paginación. Los pedidos se limitan a los 200 más recientes.
- Los correos de recuperación de contraseña salen de una cuenta Gmail personal con contraseña de aplicación. No es una configuración para producción.

## Documentación adicional

- [docs/ARQUITECTURA_Y_DESPLIEGUE.md](docs/ARQUITECTURA_Y_DESPLIEGUE.md): stack, decisiones técnicas, modelo de datos, seguridad y despliegue en AWS Lightsail.
- [ACTUALIZACIONES.md](ACTUALIZACIONES.md): flujo para subir cambios a GitHub y publicarlos en el servidor.

## Documentación
* [Manual de Usuario](./Manuales/manualdeUsuario.pdf)
* [Modelo Conceptual y Lógico](./Manuales/ModeloConceptualLogico.pdf)
* [Manual de Despliegue](./Manuales/Despliegue.pdf)
* [Documentos Técnicos y de Usuario del Software](./Manuales/documentosTecnicosYUsuario%20del%20software.pdf)
* [Mantenimiento y Soporte](./Manuales/mantenimientoYSoporte.pdf)
* [Plan de Capacitación](./Manuales/planCapacitacion.pdf)
* [Migración y Respaldo](./Manuales/migracionYRespaldo.pdf)