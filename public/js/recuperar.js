/**
 * Lógica avanzada y blindada para recuperación de contraseña - Lucimakeup Store
 */

document.addEventListener("DOMContentLoaded", () => {
    const formulario = document.querySelector(".contenedor-recuperar form");
    const inputCorreo = document.getElementById("correo");

    // 🛡️ BLINDAJE EN TIEMPO REAL: Bloquea caracteres maliciosos (comillas, signos < >, scripts)
    if (inputCorreo) {
        inputCorreo.addEventListener("input", (e) => {
            // Elimina caracteres sospechosos e inyecciones comunes en tiempo real
            e.target.value = e.target.value.replace(/[<>"'`;()]/g, "").trim();
        });
    }

    if (formulario) {
        formulario.addEventListener("submit", async (e) => {
            e.preventDefault();

            if (!inputCorreo) return;

            // Sanitización y limpieza de la entrada
            const correoLimpio = sanitizarEntrada(inputCorreo.value.trim());

            if (!correoLimpio) {
                mostrarNotificacion("⚠️ Por favor, ingresa tu correo electrónico.", "error");
                inputCorreo.focus();
                return;
            }

            // 🛡️ Validación de longitud (Prevención contra payloads masivos)
            if (correoLimpio.length > 50) {
                mostrarNotificacion("❌ El correo excede el tamaño máximo permitido (100 caracteres).", "error");
                inputCorreo.focus();
                return;
            }

            // 🛡️ Validación estricta con Expresión Regular para correo válido
            const regexCorreo = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
            if (!regexCorreo.test(correoLimpio)) {
                mostrarNotificacion("❌ Correo electrónico inválido. Ingresa un formato correcto (ej: usuario@dominio.com).", "error");
                inputCorreo.focus();
                inputCorreo.style.border = "2px solid #d32f2f";
                return;
            } else {
                inputCorreo.style.border = "";
            }

            // El servidor genera el token y envía el correo. La respuesta no revela si el correo está registrado.
            const boton = formulario.querySelector('button[type="submit"]');
            if (boton) boton.disabled = true;
            try {
                const respuesta = await fetch('/api/recuperar', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ correo: inputCorreo.value.trim() })
                });
                const resultado = await respuesta.json().catch(() => ({}));
                if (respuesta.ok && resultado.exito) {
                    mostrarNotificacion(`✨ ${resultado.mensaje}`, "success");
                    inputCorreo.value = "";
                } else {
                    mostrarNotificacion(`❌ ${resultado.mensaje || 'No se pudo procesar la solicitud.'}`, "error");
                }
            } catch (error) {
                console.error("Error de red al solicitar la recuperación:", error);
                mostrarNotificacion("❌ No se pudo conectar con el servidor.", "error");
            } finally {
                if (boton) boton.disabled = false;
            }
        });
    }
});

/**
 * 🛡️ Función auxiliar de Sanitización para prevenir ataques XSS
 */
function sanitizarEntrada(texto) {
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
 * Sistema flotante de notificaciones estilo Toast
 */
function mostrarNotificacion(mensaje, tipo = "success") {
    let contenedor = document.getElementById("toast-container");
    if (!contenedor) {
        contenedor = document.createElement("div");
        contenedor.id = "toast-container";
        contenedor.style.position = "fixed";
        contenedor.style.top = "20px";
        contenedor.style.right = "20px";
        contenedor.style.zIndex = "1000";
        contenedor.style.display = "flex";
        contenedor.style.flexDirection = "column";
        contenedor.style.gap = "10px";
        document.body.appendChild(contenedor);
    }

    const toast = document.createElement("div");
    toast.className = `toast ${tipo}`;
    toast.textContent = mensaje;

    toast.style.minWidth = "300px";
    toast.style.maxWidth = "400px";
    toast.style.padding = "15px 20px";
    toast.style.borderRadius = "8px";
    toast.style.color = "#fff";
    toast.style.fontSize = "1.5rem";
    toast.style.boxShadow = "0 4px 12px rgba(0,0,0,0.2)";
    toast.style.backgroundColor = tipo === "success" ? "#2e7d32" : "#d32f2f";
    toast.style.borderLeft = tipo === "success" ? "6px solid #1b5e20" : "6px solid #880e2f";

    contenedor.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 400);
    }, 5000);
}