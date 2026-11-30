/**
 * Lógica general del catálogo, renderizado dinámico y filtros de búsqueda - Lucimakeup Store
 * Conectado al backend local (Node.js / MySQL)
 */

document.addEventListener('DOMContentLoaded', () => {
    // Cargar los productos al iniciar la página si existe algún contenedor de catálogo o rejilla
    cargarProductosCatalogo();
});

/**
 * Función para consultar y renderizar los productos desde la API de MySQL
 */
async function cargarProductosCatalogo() {
    try {
        const respuesta = await fetch('/api/productos');
        if (!respuesta.ok) {
            throw new Error('Error al obtener los productos del servidor.');
        }

        const productos = await respuesta.json();
        
        // Opcional: Si tienes una función global para mostrar tarjetas en el catálogo general
        if (typeof mostrarProductosEnVista === 'function') {
            mostrarProductosEnVista(productos);
        }
        // Dibuja en la página de categoría los productos creados desde el panel de administración
        agregarProductosNuevos(productos);

    } catch (error) {
        console.error("Error de red al conectar con la API de productos:", error);
    }
}

/**
 * 🔍 Lógica blindada para el filtro de búsqueda en tiempo real desde la cabecera
 */
async function filtrarProductos() {
    const inputBuscador = document.getElementById('inputBuscador');
    if (!inputBuscador) return;

    const terminoBusqueda = inputBuscador.value.trim();

    try {
        const respuesta = await fetch(`/api/productos?buscar=${encodeURIComponent(terminoBusqueda)}`);
        if (!respuesta.ok) throw new Error('Error en la búsqueda');

        const resultados = await respuesta.json();
        
        // Si estás actualizando la vista de forma dinámica por JS:
        actualizarVistaConResultados(resultados);

    } catch (error) {
        console.error("Error al filtrar los productos:", error);
    }
}

/**
 * Actualiza los elementos visuales en las vistas de categorías / catálogo según la búsqueda
 */
function actualizarVistaConResultados(productos) {
    // Si tus vistas usan tarjetas fijas en HTML (como cuidadoPersonal.html y maquillaje.html),
    // este bloque oculta o muestra las tarjetas según coincidan con el ID o nombre devuelto por MySQL.
    const tarjetas = document.querySelectorAll('.tarjeta-producto');
    
    if (!tarjetas || tarjetas.length === 0) return;

    const idsValidos = productos.map(p => Number(p.idProducto));

    tarjetas.index = 0;
    tarjetas.forEach(tarjeta => {
        const idTarjeta = Number(tarjeta.getAttribute('data-id'));
        if (idsValidos.includes(idTarjeta)) {
            tarjeta.style.display = 'flex';
        } else {
            tarjeta.style.display = 'none';
        }
    });
}

/**
 * 🛡️ Función auxiliar de Sanitización para prevenir ataques XSS
 */
function sanitizarTexto(texto) {
    if (!texto) return "";
    return texto
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#x27;")
        .replace(/\//g, "&#x2F;");
}

/**
 * Productos creados desde el panel de administración.
 * El catálogo original (id hasta 408) está escrito a mano en las páginas de categoría.
 * Los productos con id mayor se dibujan aquí a partir de la base de datos, en la página de su categoría.
 */
const ULTIMO_ID_CATALOGO_FIJO = 408;
// Página de categoría -> id de la categoría en la tabla `categoria`
const CATEGORIA_POR_PAGINA = {
    'maquillaje.html': 1,
    'cuidadoPersonal.html': 2,
    'hogar.html': 3,
    'papeleria.html': 4
};

/**
 * Crea una tarjeta de producto con el mismo formato que las tarjetas fijas.
 * Todo el texto se inserta con textContent para que un nombre con HTML no se ejecute.
 * @param {object} producto Fila de la tabla producto
 * @param {boolean} imagenConEnlace true para envolver la imagen en un enlace (formato de categorias.html)
 */
function crearTarjetaProducto(producto, imagenConEnlace = false) {
    const id = Number(producto.idProducto);
    const urlDetalle = `productos.html?id=${id}`;
    const nombre = producto.Nombre_Producto || 'Producto';

    const tarjeta = document.createElement('div');
    tarjeta.className = 'tarjeta-producto';
    tarjeta.setAttribute('data-id', id);

    const imagen = document.createElement('img');
    imagen.src = producto.imagen && producto.imagen.trim() !== '' ? producto.imagen.trim() : 'img/Lucimakeup.jpg';
    imagen.alt = nombre;
    imagen.loading = 'lazy';
    let envoltura;
    if (imagenConEnlace) {
        envoltura = document.createElement('a');
        envoltura.href = urlDetalle;
    } else {
        envoltura = document.createElement('div');
    }
    envoltura.className = 'tarjeta-producto__imagen';
    envoltura.appendChild(imagen);

    const info = document.createElement('div');
    info.className = 'tarjeta-producto__info';
    const titulo = document.createElement('h3');
    titulo.className = 'tarjeta-producto__nombre';
    titulo.textContent = nombre;
    const precio = document.createElement('p');
    precio.className = 'tarjeta-producto__precio';
    precio.textContent = '$' + Number(producto.Precio_Producto).toLocaleString('en-US');
    const boton = document.createElement('a');
    boton.className = 'tarjeta-producto__boton';
    boton.href = urlDetalle;
    boton.textContent = 'Ver producto';
    info.append(titulo, precio, boton);

    tarjeta.append(envoltura, info);
    return tarjeta;
}

/**
 * En las páginas de categoría agrega la sección "Nuevos productos" con los productos de esa categoría
 * que se crearon desde el panel y que aún no están escritos en el HTML.
 */
function agregarProductosNuevos(productos) {
    const pagina = window.location.pathname.split('/').pop();
    const categoria = CATEGORIA_POR_PAGINA[pagina];
    const main = document.querySelector('main');
    if (!categoria || !main || document.getElementById('grid-nuevos')) return;

    const yaMostrados = new Set(
        [...document.querySelectorAll('.tarjeta-producto[data-id]')].map(t => Number(t.getAttribute('data-id')))
    );
    const nuevos = productos.filter(p =>
        Number(p.Categoria_idCategoria) === categoria &&
        Number(p.idProducto) > ULTIMO_ID_CATALOGO_FIJO &&
        !yaMostrados.has(Number(p.idProducto))
    );
    if (nuevos.length === 0) return;

    const titulo = document.createElement('h2');
    titulo.className = 'subcategoria__titulo';
    titulo.textContent = 'Nuevos productos';
    const grid = document.createElement('div');
    grid.className = 'grid-productos';
    grid.id = 'grid-nuevos';
    nuevos.forEach(p => grid.appendChild(crearTarjetaProducto(p)));
    main.append(titulo, grid);
}

/**
 * Resultados del buscador global (categorias.html?busqueda=...).
 * Consulta la base de datos, por lo que encuentra todos los productos y no solo las tarjetas fijas de la página.
 */
async function mostrarResultadosBusqueda(termino) {
    const grid = document.getElementById('contenedor-grid-productos');
    if (!grid) return;
    const mensaje = (texto) => {
        const p = document.createElement('p');
        p.style.cssText = 'grid-column: 1 / -1; text-align: center; font-size: 1.8rem; color: #fff; padding: 4rem;';
        p.textContent = texto;
        grid.replaceChildren(p);
    };
    try {
        const respuesta = await fetch(`/api/productos?buscar=${encodeURIComponent(termino)}`);
        if (!respuesta.ok) throw new Error('Error en la búsqueda');
        const resultados = await respuesta.json();
        if (resultados.length === 0) {
            mensaje(`🔍 No se encontraron productos coincidentes para "${termino}".`);
            return;
        }
        grid.replaceChildren(...resultados.map(p => crearTarjetaProducto(p, true)));
    } catch (error) {
        console.error('Error al buscar productos:', error);
        mensaje('No se pudo realizar la búsqueda. Inténtalo de nuevo.');
    }
}
