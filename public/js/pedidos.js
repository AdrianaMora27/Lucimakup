document.addEventListener("DOMContentLoaded", () => {
    if (!protegerPaginaAdmin()) return;

    const tbody = document.getElementById("tabla-pedidos-body");
    const buscador = document.getElementById("buscador");
    const filtroEstado = document.getElementById("filtro-estado");
    const resumen = document.getElementById("resumen");
    const COLUMNAS = 7;
    let temporizador;
    let estadosCargados = false;

    const moneda = (n) => "$" + Number(n || 0).toLocaleString("es-CO", { maximumFractionDigits: 0 });
    const fechaHora = (iso) => iso
        ? new Date(iso).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })
        : "";

    // Todo el texto proveniente de la BD se inserta con textContent (evita inyección de HTML)
    function el(tag, opciones = {}, ...hijos) {
        const nodo = document.createElement(tag);
        if (opciones.clase) nodo.className = opciones.clase;
        if (opciones.texto !== undefined) nodo.textContent = opciones.texto;
        if (opciones.colSpan) nodo.colSpan = opciones.colSpan;
        hijos.forEach((h) => h && nodo.appendChild(h));
        return nodo;
    }

    function fechaDosLineas(iso) {
        const f = new Date(iso);
        return el("td", { clase: "nowrap" },
            el("span", { texto: f.toLocaleDateString("es-CO", { dateStyle: "medium" }) }),
            el("small", { clase: "sub", texto: f.toLocaleTimeString("es-CO", { timeStyle: "short" }) }));
    }

    function celda(texto, clase) {
        return el("td", { texto, clase });
    }

    function filaResumen(etiqueta, valor, clase) {
        return el("div", { clase }, el("span", { texto: etiqueta }), el("span", { texto: valor }));
    }

    function construirDetalle(p) {
        const tabla = el("table");
        const cab = el("tr");
        ["Producto", "Precio unit.", "Cant.", "Subtotal"].forEach((t) => cab.appendChild(el("th", { texto: t })));
        tabla.appendChild(el("thead", {}, cab));
        const cuerpo = el("tbody");
        p.productos.forEach((d) => {
            const info = el("div", { clase: "producto-info" });
            if (d.imagen) {
                const img = document.createElement("img");
                img.src = d.imagen;
                img.alt = d.Nombre_Producto || "Producto";
                img.loading = "lazy";
                info.appendChild(img);
            }
            const textos = el("div", {}, el("strong", { texto: d.Nombre_Producto || `Producto #${d.Producto_idProducto} (ya no existe)` }));
            const detalleTexto = [d.nombre_Categ, d.Producto_idProducto ? `ID ${d.Producto_idProducto}` : ""].filter(Boolean).join(" · ");
            if (detalleTexto) textos.appendChild(el("small", { texto: detalleTexto }));
            info.appendChild(textos);
            cuerpo.appendChild(el("tr", {},
                el("td", {}, info),
                celda(moneda(d.precio_Unitario), "nowrap"),
                celda(d.cantidad),
                celda(moneda(d.SubTotal), "nowrap")));
        });
        tabla.appendChild(cuerpo);

        const totales = el("div", { clase: "totales" },
            filaResumen("Subtotal", moneda(p.subtotal)),
            filaResumen("Envío", moneda(p.costo_envio)));
        if (Number(p.impuesto) > 0) totales.appendChild(filaResumen("Impuesto", moneda(p.impuesto)));
        totales.appendChild(filaResumen("Total", moneda(p.total), "total"));
        totales.appendChild(el("h3", { texto: "Pago" }));
        if (p.pago) {
            totales.appendChild(filaResumen("Método", p.pago.metodo_Pago));
            totales.appendChild(filaResumen("Estado", p.pago.estado_Pago));
            totales.appendChild(filaResumen("Fecha", fechaHora(p.pago.fecha_Pago)));
        } else {
            totales.appendChild(el("div", { texto: "Sin pago registrado" }));
        }
        return el("div", { clase: "detalle-grid" }, el("div", { clase: "productos" }, tabla), totales);
    }

    function clasesEstado(estado) {
        return "estado " + String(estado || "").toLowerCase().replace(/[^a-z]/g, "");
    }

    function pintar(pedidos) {
        tbody.replaceChildren();
        const unidades = (p) => p.productos.reduce((t, d) => t + Number(d.cantidad || 0), 0);
        resumen.textContent = pedidos.length
            ? `${pedidos.length} pedido(s) · ${moneda(pedidos.reduce((t, p) => t + Number(p.total), 0))} en total`
            : "";
        if (pedidos.length === 0) {
            tbody.appendChild(el("tr", {}, el("td", { texto: "No hay pedidos para mostrar.", colSpan: COLUMNAS })));
            return;
        }
        pedidos.forEach((p) => {
            const nombres = p.productos.map((d) => d.Nombre_Producto || `#${d.Producto_idProducto}`);
            const resumenProductos = nombres.length > 2
                ? `${nombres.slice(0, 2).join(", ")} y ${nombres.length - 2} más`
                : nombres.join(", ");
            const cliente = el("td", { clase: "cliente" },
                el("span", { texto: `${p.Nombre} ${p.Apellido || ""}`.trim() }),
                el("small", { clase: "sub", texto: p.Email }),
                p.telefono ? el("small", { clase: "sub", texto: p.telefono }) : null);
            const productos = el("td", {}, el("span", { texto: resumenProductos || "Sin productos" }),
                el("small", { texto: `${unidades(p)} unidad(es)`, clase: "sub" }));
            const btn = el("button", { clase: "btn-detalle", texto: "Ver detalle" });
            btn.type = "button";
            const fila = el("tr", {},
                celda(`#${p.idPedido}`, "nowrap"),
                fechaDosLineas(p.fecha),
                cliente,
                productos,
                celda(moneda(p.total), "nowrap"),
                el("td", {}, el("span", { clase: clasesEstado(p.Estado), texto: p.Estado })),
                el("td", {}, btn));
            tbody.appendChild(fila);

            let filaDetalle = null;
            btn.addEventListener("click", () => {
                if (filaDetalle) {
                    filaDetalle.remove();
                    filaDetalle = null;
                    btn.textContent = "Ver detalle";
                    return;
                }
                filaDetalle = el("tr", { clase: "fila-detalle" }, el("td", { colSpan: COLUMNAS }, construirDetalle(p)));
                fila.after(filaDetalle);
                btn.textContent = "Ocultar";
            });
        });
    }

    async function cargarPedidos() {
        const params = new URLSearchParams();
        if (buscador.value.trim()) params.set("buscar", buscador.value.trim());
        if (filtroEstado.value) params.set("estado", filtroEstado.value);
        try {
            const respuesta = await fetchAdmin("/api/admin/pedidos" + (params.toString() ? "?" + params : ""));
            const datos = await respuesta.json();
            if (!respuesta.ok) { alert("Error: " + (datos.mensaje || respuesta.status)); return; }
            if (!estadosCargados) {
                estadosCargados = true;
                [...new Set(datos.map((p) => p.Estado))].sort().forEach((e) => {
                    const opcion = document.createElement("option");
                    opcion.value = e;
                    opcion.textContent = e;
                    filtroEstado.appendChild(opcion);
                });
            }
            pintar(datos);
        } catch (error) {
            console.error("Error al cargar pedidos:", error);
            alert("No se pudo conectar con el servidor backend.");
        }
    }

    buscador.addEventListener("input", () => {
        clearTimeout(temporizador);
        temporizador = setTimeout(cargarPedidos, 300);
    });
    filtroEstado.addEventListener("change", cargarPedidos);
    cargarPedidos();
});
