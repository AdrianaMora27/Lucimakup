# Guía de Despliegue y Sustentación - Lucimakeup Store
**Proyecto Trabajo de Grado - Tecnólogo SENA**

Este documento recopila todo lo realizado en el proyecto, la explicación técnica de su funcionamiento y la ruta para dejarlo 100% en la nube y listo para la sustentación.

---

## 1. Diagnóstico del Proyecto

El proyecto está compuesto por tres capas:
1. **Frontend:** Archivos HTML, CSS y JavaScript (catálogo, carrito, checkout, login, registro, contacto, admin).
2. **Backend:** Servidor Node.js con Express (`server.js`) que maneja las rutas de la API (`/api/...`) y sirve los archivos visuales estáticos.
3. **Base de Datos:** MySQL con las tablas `categoria`, `cliente`, `producto`, `pedido`, `detallepedido` y `mensajes_contacto`.

---

## 2. Modificaciones Realizadas

### A. Rutas relativas en el Frontend
* **Archivos modificados:** `js/productos.js` y `js/admin.js`.
* **Motivo:** Anteriormente hacían peticiones quemadas a `http://localhost:3000/api/...`. Si se abrían en otro dispositivo o en la nube, fallaban.
* **Solución:** Se cambiaron a rutas relativas `/api/...`. Ahora funcionan automáticamente tanto en local como en la nube.

### B. Conexión resiliente a MySQL con Pool
* **Archivo modificado:** `server.js`.
* **Motivo:** En hostings en la nube, las conexiones individuales (`createConnection`) se caen por inactividad.
* **Solución:** Se implementó `mysql.createPool`, el cual mantiene la conexión viva y se reconecta solo ante caídas o tiempos de espera.

### C. Variables de Entorno con `dotenv`
* **Archivos:** `package.json`, `.gitignore`, `.env.example`.
* **Motivo:** Proteger las credenciales de la base de datos para no exponer contraseñas en GitHub y permitir que en local use los datos locales y en la nube use los de internet.

---

## 3. ¿Por qué Netlify no basta por sí solo?
* **Netlify** es un hosting de páginas estáticas (solo HTML/CSS/JS visual). No mantiene un servidor Node.js (`server.js`) ejecutándose 24/7.
* Por eso, en Netlify el diseño se ve, pero las funciones que tocan base de datos (registro, login, compras, catálogo dinámico) fallan si el servidor no está en la nube.
* **Solución requerida:** Subir la base de datos a un servicio MySQL en la nube y el servidor a un hosting para Node.js como **Render.com**.

---

## 4. Pasos Pendientes para Completar el Despliegue

### Paso 3: Crear la Base de Datos en la Nube
1. Crear cuenta gratuita en **TiDB Cloud** ([tidbcloud.com](https://tidbcloud.com/)) o **Aiven** ([aiven.io](https://aiven.io/)).
2. Crear un clúster Serverless gratuito.
3. Importar el archivo SQL ubicado en `lucimakeup_db.sql/lucimakeup_db.sql`.
4. Obtener las credenciales: Host, Puerto, Usuario, Contraseña y Nombre de BD.

### Paso 4: Subir los cambios a GitHub
Subir los archivos modificados a tu repositorio de GitHub:
```bash
git add .
git commit -m "Ajuste de rutas relativas y variables de entorno para despliegue"
git push origin main
```

### Paso 5: Desplegar en Render (render.com)
1. Crear cuenta en [Render.com](https://render.com/).
2. Crear un nuevo **Web Service** conectado a tu repositorio de GitHub `Lucimakup`.
3. Configurar:
   * **Build Command:** `npm install`
   * **Start Command:** `node server.js`
4. Agregar las variables de entorno obtenidas en el Paso 3 (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_PORT`, `DB_SSL=true`).
5. Render generará la URL pública HTTPS definitiva (ej: `https://lucimakeupstore.onrender.com`).
