require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');

const app = express();
// Detrás de Nginx: toma la IP real del cliente desde X-Forwarded-For (solo un salto de proxy)
app.set('trust proxy', 1);

// Middlewares de seguridad y procesamiento
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(cors());

// Configuración de la conexión con Pool (funciona en Local y en Nube sin desconectarse)
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : '',
    database: process.env.DB_NAME || 'lucimakeup_db',
    port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
};

// Habilitar SSL automáticamente si es una base de datos remota/nube
// Si DB_SSL está definido se respeta; si no, se activa solo para hosts remotos
const hostRemoto = process.env.DB_HOST && process.env.DB_HOST !== 'localhost' && process.env.DB_HOST !== '127.0.0.1';
const usarSSL = process.env.DB_SSL !== undefined ? process.env.DB_SSL === 'true' : hostRemoto;
if (usarSSL) {
    dbConfig.ssl = { rejectUnauthorized: false };
}

const db = mysql.createPool(dbConfig);

// Verificar la conexión a la base de datos al iniciar
db.getConnection((err, connection) => {
    if (err) {
        console.error('❌ Error al conectar a la base de datos:', err.message);
        return;
    }
    console.log(`✅ Conectado exitosamente a la base de datos '${dbConfig.database}' en host '${dbConfig.host}'`);
    connection.release();
});

// ==========================================
// 1. MÓDULO DE PRODUCTOS (CATÁLOGO, BÚSQUEDA Y DETALLE)
// ==========================================

// Obtener todos los productos (con soporte para filtro por búsqueda ?buscar=...)
app.get('/api/productos', (req, res) => {
    const { buscar } = req.query;
    let query = 'SELECT * FROM producto';
    let params = [];

    if (buscar) {
        query += ' WHERE Nombre_Producto LIKE ? OR descripcion_producto LIKE ?';
        params = [`%${buscar}%`, `%${buscar}%`];
    }

    db.query(query, params, (err, results) => {
        if (err) {
            console.error('Error al consultar los productos:', err);
            return res.status(500).json({ exito: false, error: 'Error al consultar los productos' });
        }
        res.status(200).json(results);
    });
});

// Obtener un solo producto por su ID (Esencial para detallesproductos.js)
app.get('/api/productos/:id', (req, res) => {
    const { id } = req.params;
    const query = 'SELECT * FROM producto WHERE idProducto = ?';

    db.query(query, [id], (err, results) => {
        if (err) {
            console.error('Error al consultar el producto por ID:', err);
            return res.status(500).json({ exito: false, error: 'Error interno del servidor' });
        }

        if (results.length > 0) {
            res.status(200).json(results[0]);
        } else {
            res.status(404).json({ exito: false, mensaje: 'Producto no encontrado' });
        }
    });
});

// ==========================================
// 2. MÓDULO DE AUTENTICACIÓN (REGISTRO Y LOGIN)
// ==========================================
app.post('/api/registro', (req, res) => {
    const { nombre, apellido, telefono, email, password } = req.body;

    if (!nombre || !email || !password) {
        return res.status(400).json({ exito: false, mensaje: 'Todos los campos obligatorios son requeridos.' });
    }

    const query = 'INSERT INTO cliente (Nombre, Apellido, telefono, Email, Password, fecha_registro) VALUES (?, ?, ?, ?, ?, NOW())';

    db.query(query, [nombre, apellido || '', telefono || '', email, password], (err, result) => {
        if (err) {
            console.error('Error al registrar cliente:', err);
            return res.status(500).json({ exito: false, mensaje: 'El correo ya está registrado o hubo un error en la base de datos.' });
        }
        res.status(200).json({ 
            exito: true, 
            mensaje: '¡Cliente registrado exitosamente en la base de datos!', 
            idCliente: result.insertId 
        });
    });
});

app.post('/api/login', (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ exito: false, mensaje: 'Ingresa correo y contraseña.' });
    }

    const query = 'SELECT * FROM cliente WHERE Email = ? AND Password = ?';

    db.query(query, [email, password], (err, results) => {
        if (err) {
            console.error('Error en el login:', err);
            return res.status(500).json({ exito: false, mensaje: 'Error en el servidor.' });
        }

        if (results.length > 0) {
            res.status(200).json({ 
                exito: true, 
                mensaje: '¡Inicio de sesión exitoso!',
                usuario: { 
                    id: results[0].idCliente, 
                    nombre: results[0].Nombre, 
                    email: results[0].Email 
                }
            });
        } else {
            res.status(401).json({ exito: false, mensaje: 'Correo o contraseña incorrectos.' });
        }
    });
});

app.post('/api/contacto', (req, res) => {
    const { nombre, telefono, correo, mensaje } = req.body;

    if (!nombre || !correo || !mensaje) {
        return res.status(400).json({ exito: false, mensaje: 'Faltan campos obligatorios en el formulario de contacto.' });
    }
    
    const query = "INSERT INTO mensajes_contacto (nombre, telefono, email, mensaje) VALUES (?, ?, ?, ?)";
    db.query(query, [nombre, telefono || '', correo, mensaje], (err, result) => {
        if (err) {
            console.error('Error al guardar el mensaje:', err);
            return res.status(500).json({ exito: false, mensaje: 'Error en el servidor al guardar el mensaje.' });
        }
        res.status(200).json({ exito: true, mensaje: '¡Mensaje guardado con éxito!' });
    });
});

// ==========================================
// 3. MÓDULO DE PEDIDOS / CARRITO (CHECKOUT)
// ==========================================
app.post('/api/pedido', (req, res) => {
    const { subtotal, costo_envio, total, cliente_id, items } = req.body;

    if (!total || !items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ exito: false, mensaje: 'El carrito está vacío o faltan datos del pedido.' });
    }

    const clienteFinal = cliente_id ? cliente_id : 1; 

    const queryPedido = `
        INSERT INTO pedido (fecha, subtotal, impuesto, costo_envio, total, Estado, Cliente_idCliente) 
        VALUES (NOW(), ?, 0.00, ?, ?, 'Procesando', ?)
    `;

    const subtotalFinal = subtotal || total;
    const envioFinal = costo_envio || 0;

    db.query(queryPedido, [subtotalFinal, envioFinal, total, clienteFinal], (err, resultadoPedido) => {
        if (err) {
            console.error('Error al procesar la cabecera del pedido:', err);
            return res.status(500).json({ exito: false, mensaje: 'Error al guardar el pedido en la base de datos.' });
        }

        const idPedidoGenerado = resultadoPedido.insertId;

        const queriesDetalle = items.map(item => {
            const idProd = item.idProducto || item.id || 1;
            const cant = Number(item.cantidad) || 1;
            const precioUnit = Number(item.Precio_Producto || item.precio || item.precioOriginal) || 0;
            const subtotalItem = cant * precioUnit;

            return new Promise((resolve, reject) => {
                const q = `
                    INSERT INTO detallepedido (Producto_idProducto, Pedido_idPedido, precio_Unitario, cantidad, SubTotal) 
                    VALUES (?, ?, ?, ?, ?)
                `;
                db.query(q, [idProd, idPedidoGenerado, precioUnit, cant, subtotalItem], (errDet) => {
                    if (errDet) reject(errDet);
                    else resolve();
                });
            });
        });

        Promise.all(queriesDetalle)
            .then(() => {
                res.status(200).json({ 
                    exito: true, 
                    mensaje: '¡Pedido y detalles registrados con éxito en la base de datos!', 
                    idPedido: idPedidoGenerado 
                });
            })
            .catch(errDetalle => {
                console.error('Error al guardar los detalles del pedido:', errDetalle);
                res.status(500).json({ exito: false, mensaje: 'Pedido creado, pero falló el registro de los productos detalle.' });
            });
    });
});

// ==========================================
// 4. MÓDULO DE ADMINISTRADOR (CRUD PRODUCTOS)
// ==========================================
// Protege las rutas /api/admin con la clave definida en ADMIN_KEY (cabecera x-admin-key)
function requiereAdmin(req, res, next) {
    const clave = process.env.ADMIN_KEY;
    if (!clave) {
        console.error('ADMIN_KEY no está definida en el servidor (.env).');
        return res.status(500).json({ exito: false, mensaje: 'El servidor no tiene ADMIN_KEY configurada.' });
    }
    if (req.get('x-admin-key') !== clave) {
        return res.status(403).json({ exito: false, mensaje: 'Clave de administrador incorrecta.' });
    }
    next();
}
app.use('/api/admin', requiereAdmin);
app.post('/api/admin/productos', (req, res) => {
    const { Nombre_Producto, descripcion_producto, Precio_Producto, Stock_Producto, Categoria_idCategoria, imagen } = req.body;
    const query = 'INSERT INTO producto (Nombre_Producto, descripcion_producto, Precio_Producto, Stock_Producto, Categoria_idCategoria, imagen) VALUES (?, ?, ?, ?, ?, ?)';

    db.query(query, [Nombre_Producto, descripcion_producto, Precio_Producto, Stock_Producto, Categoria_idCategoria, imagen], (err, result) => {
        if (err) {
            console.error('Error al agregar producto:', err);
            return res.status(500).json({ exito: false, mensaje: 'Error al guardar el producto.' });
        }
        res.status(200).json({ exito: true, mensaje: '¡Producto agregado por el administrador!', idProducto: result.insertId });
    });
});

app.put('/api/admin/productos/:id', (req, res) => {
    const { id } = req.params;
    const { Nombre_Producto, descripcion_producto, Precio_Producto, Stock_Producto, Categoria_idCategoria, imagen } = req.body;
    const query = 'UPDATE producto SET Nombre_Producto = ?, descripcion_producto = ?, Precio_Producto = ?, Stock_Producto = ?, Categoria_idCategoria = ?, imagen = ? WHERE idProducto = ?';

    db.query(query, [Nombre_Producto, descripcion_producto, Precio_Producto, Stock_Producto, Categoria_idCategoria, imagen, id], (err, result) => {
        if (err) {
            console.error('Error al actualizar:', err);
            return res.status(500).json({ exito: false, mensaje: 'Error al actualizar el producto.' });
        }
        res.status(200).json({ exito: true, mensaje: '¡Producto actualizado con éxito!' });
    });
});

app.delete('/api/admin/productos/:id', (req, res) => {
    const { id } = req.params;
    const query = 'DELETE FROM producto WHERE idProducto = ?';

    db.query(query, [id], (err, result) => {
        if (err) {
            console.error('Error al eliminar:', err);
            return res.status(500).json({ exito: false, mensaje: 'Error al eliminar el producto.' });
        }
        res.status(200).json({ exito: true, mensaje: '¡Producto eliminado!' });
    });
});

// ------------------------------------------
// Gestión de usuarios (tabla cliente). Nunca se devuelve la contraseña.
// ------------------------------------------
function validarCliente(d, passwordObligatoria) {
    const nombre = String(d.nombre || '').trim();
    const apellido = String(d.apellido || '').trim();
    const telefono = String(d.telefono || '').trim();
    const email = String(d.email || '').trim();
    const password = d.password === undefined || d.password === null ? '' : String(d.password);
    if (!nombre || nombre.length > 200) return { error: 'El nombre es obligatorio (máx. 200 caracteres).' };
    if (apellido.length > 50) return { error: 'El apellido admite máximo 50 caracteres.' };
    if (telefono.length > 15) return { error: 'El teléfono admite máximo 15 caracteres.' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { error: 'El correo no es válido.' };
    if (passwordObligatoria || password) {
        if (password.length < 6 || password.length > 50) return { error: 'La contraseña debe tener entre 6 y 50 caracteres.' };
    }
    return { valores: { nombre, apellido, telefono, email, password } };
}
function errorCliente(res, err, accion) {
    if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ exito: false, mensaje: 'Ya existe un usuario con ese correo.' });
    }
    console.error('Error al ' + accion + ' usuario:', err);
    res.status(500).json({ exito: false, mensaje: 'Error al ' + accion + ' el usuario.' });
}
app.get('/api/admin/clientes', (req, res) => {
    const { buscar } = req.query;
    let query = 'SELECT c.idCliente, c.Nombre, c.Apellido, c.telefono, c.Email, c.fecha_registro, ' +
                '(SELECT COUNT(*) FROM pedido p WHERE p.Cliente_idCliente = c.idCliente) AS pedidos FROM cliente c';
    let params = [];
    if (buscar) {
        query += ' WHERE c.Nombre LIKE ? OR c.Apellido LIKE ? OR c.Email LIKE ?';
        params = [`%${buscar}%`, `%${buscar}%`, `%${buscar}%`];
    }
    query += ' ORDER BY c.idCliente';
    db.query(query, params, (err, results) => {
        if (err) return errorCliente(res, err, 'consultar');
        res.status(200).json(results);
    });
});
app.post('/api/admin/clientes', (req, res) => {
    const v = validarCliente(req.body, true);
    if (v.error) return res.status(400).json({ exito: false, mensaje: v.error });
    const { nombre, apellido, telefono, email, password } = v.valores;
    const query = 'INSERT INTO cliente (Nombre, Apellido, telefono, Email, Password, fecha_registro) VALUES (?, ?, ?, ?, ?, NOW())';
    db.query(query, [nombre, apellido, telefono, email, password], (err, result) => {
        if (err) return errorCliente(res, err, 'crear');
        res.status(200).json({ exito: true, mensaje: 'Usuario creado.', idCliente: result.insertId });
    });
});
app.put('/api/admin/clientes/:id', (req, res) => {
    const v = validarCliente(req.body, false);
    if (v.error) return res.status(400).json({ exito: false, mensaje: v.error });
    const { nombre, apellido, telefono, email, password } = v.valores;
    // La contraseña solo se cambia si se envía una nueva
    let query = 'UPDATE cliente SET Nombre = ?, Apellido = ?, telefono = ?, Email = ?';
    const params = [nombre, apellido, telefono, email];
    if (password) { query += ', Password = ?'; params.push(password); }
    query += ' WHERE idCliente = ?';
    params.push(req.params.id);
    db.query(query, params, (err, result) => {
        if (err) return errorCliente(res, err, 'actualizar');
        if (result.affectedRows === 0) return res.status(404).json({ exito: false, mensaje: 'Usuario no encontrado.' });
        res.status(200).json({ exito: true, mensaje: 'Usuario actualizado.' });
    });
});
app.delete('/api/admin/clientes/:id', (req, res) => {
    // Los pedidos del usuario se eliminan en cascada (clave foránea ON DELETE CASCADE)
    db.query('DELETE FROM cliente WHERE idCliente = ?', [req.params.id], (err, result) => {
        if (err) return errorCliente(res, err, 'eliminar');
        if (result.affectedRows === 0) return res.status(404).json({ exito: false, mensaje: 'Usuario no encontrado.' });
        res.status(200).json({ exito: true, mensaje: 'Usuario eliminado.' });
    });
});
// ------------------------------------------
// Consulta de pedidos (solo lectura): pedido + cliente + productos comprados + pago
// ------------------------------------------
function consultar(sql, params) {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (err, filas) => (err ? reject(err) : resolve(filas)));
    });
}
app.get('/api/admin/pedidos', async (req, res) => {
    const { buscar, estado } = req.query;
    const condiciones = [];
    const params = [];
    if (buscar) {
        condiciones.push('(p.idPedido = ? OR c.Nombre LIKE ? OR c.Apellido LIKE ? OR c.Email LIKE ?)');
        const like = `%${buscar}%`;
        params.push(Number(buscar) || 0, like, like, like);
    }
    if (estado) {
        condiciones.push('p.Estado = ?');
        params.push(estado);
    }
    const where = condiciones.length ? ' WHERE ' + condiciones.join(' AND ') : '';
    try {
        const pedidos = await consultar(
            'SELECT p.idPedido, p.fecha, p.Estado, p.subtotal, p.impuesto, p.costo_envio, p.total, ' +
            'c.idCliente, c.Nombre, c.Apellido, c.Email, c.telefono ' +
            'FROM pedido p JOIN cliente c ON c.idCliente = p.Cliente_idCliente' +
            where + ' ORDER BY p.fecha DESC, p.idPedido DESC LIMIT 200', params);
        if (pedidos.length === 0) return res.status(200).json([]);
        const ids = pedidos.map(p => p.idPedido);
        const detalles = await consultar(
            'SELECT d.Pedido_idPedido, d.Producto_idProducto, d.precio_Unitario, d.cantidad, d.SubTotal, ' +
            'pr.Nombre_Producto, pr.descripcion_producto, pr.imagen, cat.nombre_Categ ' +
            'FROM detallepedido d ' +
            'LEFT JOIN producto pr ON pr.idProducto = d.Producto_idProducto ' +
            'LEFT JOIN categoria cat ON cat.idCategoria = pr.Categoria_idCategoria ' +
            'WHERE d.Pedido_idPedido IN (?) ORDER BY d.idDetallePedido', [ids]);
        const pagos = await consultar(
            'SELECT id_Pedido, monto, metodo_Pago, estado_Pago, fecha_Pago FROM pago WHERE id_Pedido IN (?)', [ids]);
        const porPedido = new Map(pedidos.map(p => [p.idPedido, { ...p, productos: [], pago: null }]));
        detalles.forEach(d => porPedido.get(d.Pedido_idPedido).productos.push(d));
        pagos.forEach(g => { porPedido.get(g.id_Pedido).pago = g; });
        res.status(200).json([...porPedido.values()]);
    } catch (err) {
        console.error('Error al consultar los pedidos:', err);
        res.status(500).json({ exito: false, mensaje: 'Error al consultar los pedidos.' });
    }
});
// ------------------------------------------
// Mensajes de contacto (solo lectura) + indicador de si el correo pertenece a un usuario registrado
// ------------------------------------------
app.get('/api/admin/mensajes', async (req, res) => {
    try {
        const mensajes = await consultar('SELECT * FROM mensajes_contacto', []);
        const clientes = await consultar('SELECT idCliente, Nombre, Apellido, Email FROM cliente', []);
        // La comparación se hace aquí (sin distinguir mayúsculas) para no depender del cotejamiento de las tablas
        const porCorreo = new Map(clientes.map(c => [String(c.Email).trim().toLowerCase(), c]));
        const claves = mensajes.length ? Object.keys(mensajes[0]) : [];
        const claveFecha = claves.find(k => /fecha|created|date|hora/i.test(k));
        const claveId = claves.find(k => /^id/i.test(k));
        const lista = mensajes.map(m => {
            const c = porCorreo.get(String(m.email || '').trim().toLowerCase());
            return {
                id: claveId ? m[claveId] : null,
                fecha: claveFecha ? m[claveFecha] : null,
                nombre: m.nombre,
                telefono: m.telefono,
                email: m.email,
                mensaje: m.mensaje,
                es_usuario: Boolean(c),
                idCliente: c ? c.idCliente : null,
                nombreCliente: c ? `${c.Nombre} ${c.Apellido || ''}`.trim() : null
            };
        });
        // Más recientes primero: por fecha si existe, si no por ID, si no en orden inverso de inserción
        if (claveFecha) lista.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
        else if (claveId) lista.sort((a, b) => Number(b.id) - Number(a.id));
        else lista.reverse();
        res.status(200).json({ tieneFecha: Boolean(claveFecha), mensajes: lista });
    } catch (err) {
        console.error('Error al consultar los mensajes de contacto:', err);
        res.status(500).json({ exito: false, mensaje: 'Error al consultar los mensajes de contacto.' });
    }
});
// ------------------------------------------
// Subida de imágenes de productos: se guardan en public/img y se devuelve la ruta relativa ("img/archivo.ext")
// ------------------------------------------
const DIR_IMG = path.join(__dirname, 'public', 'img');
const MAX_IMG_BYTES = 5 * 1024 * 1024;
// Identifica el formato por los primeros bytes del archivo (no se confía en la extensión ni en el tipo declarado).
// SVG no se admite: puede contener scripts.
function detectarImagen(b) {
    if (b.length >= 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpg';
    if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png';
    if (b.length >= 6 && ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1'))) return 'gif';
    if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
    return null;
}
// Convierte el nombre original en un texto simple (solo a-z, 0-9 y guiones). Elimina rutas y caracteres especiales.
function nombreSeguro(original) {
    const base = String(original || '').replace(/\.[^.]*$/, '');
    const slug = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return slug || 'producto';
}
app.post('/api/admin/imagenes',
    express.raw({ type: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], limit: MAX_IMG_BYTES }),
    async (req, res) => {
        const datos = req.body;
        if (!Buffer.isBuffer(datos) || datos.length === 0) {
            return res.status(415).json({ exito: false, mensaje: 'Formato no admitido. Sube una imagen JPG, PNG, GIF o WEBP.' });
        }
        const extension = detectarImagen(datos);
        if (!extension) {
            return res.status(415).json({ exito: false, mensaje: 'El archivo no es una imagen válida (JPG, PNG, GIF o WEBP).' });
        }
        // El sufijo aleatorio evita sobrescribir imágenes existentes; la bandera 'wx' falla si el archivo ya existe
        const nombre = `${nombreSeguro(req.query.nombre)}-${crypto.randomBytes(4).toString('hex')}.${extension}`;
        try {
            await fs.promises.mkdir(DIR_IMG, { recursive: true });
            await fs.promises.writeFile(path.join(DIR_IMG, nombre), datos, { flag: 'wx' });
            res.status(200).json({ exito: true, mensaje: 'Imagen subida.', ruta: `img/${nombre}` });
        } catch (err) {
            console.error('Error al guardar la imagen:', err);
            res.status(500).json({ exito: false, mensaje: 'No se pudo guardar la imagen en el servidor.' });
        }
    },
    // Errores del analizador (por ejemplo, archivo mayor al límite)
    (err, req, res, next) => {
        if (err.type === 'entity.too.large') {
            return res.status(413).json({ exito: false, mensaje: 'La imagen supera el tamaño máximo de 5 MB.' });
        }
        console.error('Error al recibir la imagen:', err);
        res.status(400).json({ exito: false, mensaje: 'No se pudo leer la imagen enviada.' });
    }
);
// ==========================================
// RECUPERACIÓN DE CONTRASEÑA (correo con enlace de un solo uso)
// ==========================================
const MINUTOS_VALIDEZ_TOKEN = 60;
const APP_URL = (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');

// Transporte SMTP. Si SMTP_HOST no está definido, el enlace se escribe en la consola del servidor (solo desarrollo).
const transporteCorreo = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 25,
        secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || '' } : undefined,
        // Un SMTP local en la misma instancia no usa un certificado válido para "localhost"
        tls: { rejectUnauthorized: process.env.SMTP_TLS_STRICT === 'true' }
    })
    : null;

function escaparHtml(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function enviarCorreoRecuperacion(destino, nombre, enlace) {
    if (!transporteCorreo) {
        console.log(`[DESARROLLO] SMTP_HOST no definido. Enlace de recuperación para ${destino}: ${enlace}`);
        return;
    }
    const saludo = nombre ? `Hola ${nombre},` : 'Hola,';
    await transporteCorreo.sendMail({
        from: process.env.MAIL_FROM || 'Lucimakeup Store <no-responder@localhost>',
        to: destino,
        subject: 'Restablece tu contraseña de Lucimakeup Store',
        text: `${saludo}\n\nRecibimos una solicitud para restablecer tu contraseña.\n` +
              `Abre este enlace para crear una nueva (vale ${MINUTOS_VALIDEZ_TOKEN} minutos y se puede usar una sola vez):\n\n${enlace}\n\n` +
              'Si no fuiste tú, ignora este mensaje: tu contraseña no cambiará.\n\nLucimakeup Store',
        html: `<p>${escaparHtml(saludo)}</p>` +
              '<p>Recibimos una solicitud para restablecer tu contraseña.</p>' +
              `<p><a href="${escaparHtml(enlace)}">Crear una nueva contraseña</a></p>` +
              `<p>El enlace vale ${MINUTOS_VALIDEZ_TOKEN} minutos y se puede usar una sola vez.</p>` +
              '<p>Si no fuiste tú, ignora este mensaje: tu contraseña no cambiará.</p><p>Lucimakeup Store</p>'
    });
}

// Límite de solicitudes en memoria (se reinicia con el servidor): evita usar el formulario para enviar correos en masa
const solicitudesRecuperacion = new Map();
function superaLimite(clave, maximo, ventanaMs) {
    const ahora = Date.now();
    const recientes = (solicitudesRecuperacion.get(clave) || []).filter(t => ahora - t < ventanaMs);
    recientes.push(ahora);
    solicitudesRecuperacion.set(clave, recientes);
    return recientes.length > maximo;
}
setInterval(() => {
    const ahora = Date.now();
    for (const [clave, tiempos] of solicitudesRecuperacion) {
        if (tiempos.every(t => ahora - t > 60 * 60 * 1000)) solicitudesRecuperacion.delete(clave);
    }
}, 10 * 60 * 1000).unref();

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
const MENSAJE_RECUPERACION = 'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada.';

app.post('/api/recuperar', async (req, res) => {
    const correo = String((req.body && req.body.correo) || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 200) {
        return res.status(400).json({ exito: false, mensaje: 'Ingresa un correo electrónico válido.' });
    }
    if (superaLimite('ip:' + req.ip, 10, 15 * 60 * 1000) || superaLimite('correo:' + correo, 3, 60 * 60 * 1000)) {
        return res.status(429).json({ exito: false, mensaje: 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.' });
    }
    // La respuesta es siempre la misma: no revela si el correo está registrado
    res.status(200).json({ exito: true, mensaje: MENSAJE_RECUPERACION });
    try {
        const clientes = await consultar('SELECT idCliente, Nombre FROM cliente WHERE LOWER(Email) = ?', [correo]);
        if (clientes.length === 0) return;
        const { idCliente, Nombre } = clientes[0];
        const token = crypto.randomBytes(32).toString('hex');
        // Un solo enlace vigente por usuario: se invalidan los anteriores
        await consultar('UPDATE password_reset SET usado = 1 WHERE Cliente_idCliente = ? AND usado = 0', [idCliente]);
        await consultar(
            'INSERT INTO password_reset (Cliente_idCliente, token_hash, expira) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))',
            [idCliente, hashToken(token), MINUTOS_VALIDEZ_TOKEN]);
        await enviarCorreoRecuperacion(correo, Nombre, `${APP_URL}/newpassword.html?token=${token}`);
    } catch (err) {
        console.error('Error en la recuperación de contraseña:', err.message);
    }
});

app.post('/api/restablecer', async (req, res) => {
    const token = String((req.body && req.body.token) || '');
    const password = String((req.body && req.body.password) || '');
    if (!/^[0-9a-f]{64}$/.test(token)) {
        return res.status(400).json({ exito: false, mensaje: 'El enlace no es válido. Solicita uno nuevo.' });
    }
    if (password.length < 6 || password.length > 50) {
        return res.status(400).json({ exito: false, mensaje: 'La contraseña debe tener entre 6 y 50 caracteres.' });
    }
    try {
        // Marcar el token como usado y comprobar su vigencia en una sola sentencia: dos peticiones simultáneas no pueden usarlo a la vez
        const marca = await consultar(
            'UPDATE password_reset SET usado = 1 WHERE token_hash = ? AND usado = 0 AND expira > NOW()', [hashToken(token)]);
        if (marca.affectedRows === 0) {
            return res.status(400).json({ exito: false, mensaje: 'El enlace expiró o ya fue usado. Solicita uno nuevo.' });
        }
        await consultar(
            'UPDATE cliente SET Password = ? WHERE idCliente = (SELECT Cliente_idCliente FROM password_reset WHERE token_hash = ?)',
            [password, hashToken(token)]);
        res.status(200).json({ exito: true, mensaje: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
    } catch (err) {
        console.error('Error al restablecer la contraseña:', err);
        res.status(500).json({ exito: false, mensaje: 'No se pudo actualizar la contraseña. Inténtalo de nuevo.' });
    }
});

// Inicialización del servidor
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Servidor de API corriendo en http://localhost:${PORT}`);
});