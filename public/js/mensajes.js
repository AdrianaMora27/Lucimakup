document.addEventListener("DOMContentLoaded", () => {
    if (!protegerPaginaAdmin()) return;

    const tbody = document.getElementById("tabla-mensajes-body");
    const buscador = document.getElementById("buscador");
    const filtroUsuario = document.getElementById("filtro-usuario");
    const resumen = document.getElementById("resumen");
    const tabla = document.getElementById("tabla-mensajes");
    let mensajes = [];
    let tieneFecha = false;

    // Todo el texto proveniente de la BD se inserta con textContent (evita inyección de HTML)
    function el(tag, opciones = {}, ...hijos) {
        const nodo = document.createElement(tag);
        if (opciones.clase) nodo.className = opciones.clase;
        if (opciones.texto !== undefined) nodo.textContent = opciones.texto;
        if (opciones.colSpan) nodo.colSpan = opciones.colSpan;
        hijos.forEach((h) => h && nodo.appendChild(h));
        return nodo;
    }

    function celdaFecha(iso) {
        const td = el("td", { clase: "nowrap" });
        if (!iso) return td;
        const f = new Date(iso);
        td.append(
            el("span", { texto: f.toLocaleDateString("es-CO", { dateStyle: "medium" }) }),
            el("small", { texto: f.toLocaleTimeString("es-CO", { timeStyle: "short" }) })
        );
        return td;
    }

    function celdaMensaje(texto) {
        const td = el("td");
        const largo = String(texto || "").length > 160;
        const parrafo = el("div", { clase: "texto-mensaje" + (largo ? " corto" : ""), texto: texto || "" });
        td.appendChild(parrafo);
        if (largo) {
            const btn = el("button", { clase: "btn-mas", texto: "Ver completo" });
            btn.type = "button";
            btn.addEventListener("click", () => {
                const abierto = parrafo.classList.toggle("corto");
                btn.textContent = abierto ? "Ver completo" : "Ver menos";
            });
            td.appendChild(btn);
        }
        return td;
    }

    function celdaUsuario(m) {
        const td = el("td", { clase: "nowrap" });
        if (m.es_usuario) {
            td.appendChild(el("span", { clase: "badge si", texto: "Sí" }));
            td.appendChild(el("small", { texto: `${m.nombreCliente} (ID ${m.idCliente})` }));
        } else {
            td.appendChild(el("span", { clase: "badge no", texto: "No" }));
        }
        return td;
    }

    function pintar() {
        const termino = buscador.value.trim().toLowerCase();
        const filtro = filtroUsuario.value;
        const visibles = mensajes.filter((m) => {
            if (filtro === "si" && !m.es_usuario) return false;
            if (filtro === "no" && m.es_usuario) return false;
            if (!termino) return true;
            return [m.nombre, m.email, m.mensaje, m.telefono].some((v) => String(v || "").toLowerCase().includes(termino));
        });
        const registrados = visibles.filter((m) => m.es_usuario).length;
        resumen.textContent = visibles.length
            ? `${visibles.length} mensaje(s) · ${registrados} de usuarios registrados · ${visibles.length - registrados} de no registrados`
            : "";
        tbody.replaceChildren();
        if (visibles.length === 0) {
            tbody.appendChild(el("tr", {}, el("td", { texto: "No hay mensajes para mostrar.", colSpan: 5 })));
            return;
        }
        visibles.forEach((m) => {
            const remitente = el("td", {}, el("span", { texto: m.nombre }));
            if (m.telefono) remitente.appendChild(el("small", { texto: m.telefono }));
            tbody.appendChild(el("tr", {},
                celdaFecha(m.fecha),
                remitente,
                el("td", { clase: "correo", texto: m.email }),
                celdaMensaje(m.mensaje),
                celdaUsuario(m)));
        });
    }

    async function cargarMensajes() {
        try {
            const respuesta = await fetchAdmin("/api/admin/mensajes");
            const datos = await respuesta.json();
            if (!respuesta.ok) { alert("Error: " + (datos.mensaje || respuesta.status)); return; }
            mensajes = datos.mensajes;
            tieneFecha = datos.tieneFecha;
            // Si la tabla no tiene columna de fecha, se oculta la columna
            tabla.classList.toggle("sin-fecha", !tieneFecha);
            pintar();
        } catch (error) {
            console.error("Error al cargar mensajes:", error);
            alert("No se pudo conectar con el servidor backend.");
        }
    }

    buscador.addEventListener("input", pintar);
    filtroUsuario.addEventListener("change", pintar);
    cargarMensajes();
});
