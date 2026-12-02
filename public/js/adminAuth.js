// Utilidades compartidas del panel de administración.
// Envía la petición con la clave de admin. Si el servidor responde 403, descarta la clave guardada y la pide de nuevo una vez.
async function fetchAdmin(url, opciones = {}) {
    for (let intento = 0; intento < 2; intento++) {
        const clave = sessionStorage.getItem("adminKey");
        const respuesta = await fetch(url, {
            ...opciones,
            headers: { ...(opciones.headers || {}), "x-admin-key": clave || "" }
        });
        if (respuesta.status !== 403) return respuesta;
        sessionStorage.removeItem("adminKey");
        const nueva = prompt("Clave de administrador incorrecta. Inténtalo de nuevo:");
        if (!nueva) return respuesta;
        sessionStorage.setItem("adminKey", nueva);
    }
    return fetch(url, opciones);
}

// Verifica el rol admin y pide la clave si aún no se ha guardado. Devuelve false si debe abandonar la página.
function protegerPaginaAdmin() {
    const usuario = JSON.parse(localStorage.getItem("lucimakeup_usuario") || localStorage.getItem("usuarioLogueado"));
    if (!usuario || usuario.rol !== "admin") {
        alert("❌ Acceso denegado. Esta sección es exclusiva para administradores.");
        window.location.href = "index.html";
        return false;
    }
    const clave = sessionStorage.getItem("adminKey") || prompt("Clave de administrador:");
    if (!clave) { window.location.href = "index.html"; return false; }
    sessionStorage.setItem("adminKey", clave);
    return true;
}

// Sube una imagen de producto a public/img y devuelve su ruta relativa ("img/archivo.ext").
// Lanza un Error con un mensaje legible si la subida falla.
const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGEN_BYTES = 5 * 1024 * 1024;
async function subirImagenProducto(archivo) {
    if (!TIPOS_IMAGEN.includes(archivo.type)) throw new Error("Formato no admitido. Usa JPG, PNG, WEBP o GIF.");
    if (archivo.size > MAX_IMAGEN_BYTES) throw new Error("La imagen supera el tamaño máximo de 5 MB.");
    const respuesta = await fetchAdmin(`/api/admin/imagenes?nombre=${encodeURIComponent(archivo.name)}`, {
        method: "POST",
        headers: { "Content-Type": archivo.type },
        body: archivo
    });
    if (respuesta.status === 413) throw new Error("La imagen supera el tamaño que acepta el servidor.");
    const resultado = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok || !resultado.exito) throw new Error(resultado.mensaje || `Error ${respuesta.status} al subir la imagen.`);
    return resultado.ruta;
}
