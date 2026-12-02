/**
 * Creación de nueva contraseña con el enlace enviado por correo - Lucimakeup Store
 */
document.addEventListener("DOMContentLoaded", () => {
    // El token viaja en la URL (?token=...). Es un valor hexadecimal de 64 caracteres generado por el servidor.
    const token = new URLSearchParams(window.location.search).get('token') || '';
    const form = document.getElementById('formNuevaPassword');
    const inputPass = document.getElementById('password');
    const inputConfirm = document.getElementById('confirmPassword');

    // Un enlace con formato incorrecto ni siquiera muestra el formulario
    if (!/^[0-9a-f]{64}$/.test(token)) {
        mostrarAlerta("❌ Enlace inválido o incompleto. Por favor solicita uno nuevo.", "error");
        if (form) form.style.display = "none";
        return;
    }

    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const pass = inputPass ? inputPass.value : "";
            const confirmPass = inputConfirm ? inputConfirm.value : "";

            // Validación de longitud (mínimo 6, máximo 50 caracteres)
            if (pass.length < 6 || pass.length > 50) {
                mostrarAlerta("⚠ La contraseña debe tener entre 6 y 50 caracteres.", "error");
                if (inputPass) inputPass.focus();
                return;
            }
            // Validación de coincidencia exacta
            if (pass !== confirmPass) {
                mostrarAlerta("❌ Las contraseñas no coinciden. Inténtalo de nuevo.", "error");
                if (inputConfirm) inputConfirm.focus();
                return;
            }

            const boton = form.querySelector('button[type="submit"]');
            if (boton) boton.disabled = true;
            try {
                const respuesta = await fetch('/api/restablecer', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token, password: pass })
                });
                const resultado = await respuesta.json().catch(() => ({}));
                if (respuesta.ok && resultado.exito) {
                    mostrarAlerta(`✨ ${resultado.mensaje} Redirigiendo al inicio de sesión...`, "exito");
                    form.reset();
                    setTimeout(() => { window.location.href = 'login.html'; }, 2500);
                } else {
                    mostrarAlerta(`❌ ${resultado.mensaje || 'No se pudo actualizar la contraseña.'}`, "error");
                    if (boton) boton.disabled = false;
                }
            } catch (error) {
                console.error("Error de red al restablecer la contraseña:", error);
                mostrarAlerta("❌ No se pudo conectar con el servidor.", "error");
                if (boton) boton.disabled = false;
            }
        });
    }
});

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
 * Función auxiliar para desplegar mensajes de alerta en pantalla
 */
function mostrarAlerta(texto, tipo) {
    const mensajeAlerta = document.getElementById('mensajeAlerta');
    if (mensajeAlerta) {
        mensajeAlerta.innerHTML = texto;
        mensajeAlerta.className = `alerta ${tipo}`;
    }
}