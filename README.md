# Reservas · Laboratorio de Inteligencia Artificial

Universidad de Antioquia · Facultad de Medicina · Aula 234

Aplicación web para reservar los equipos y espacios del laboratorio:

| Recurso | Cantidad |
|---|---|
| 🔬 Microscopios | 2 |
| 🖥️ Workstations | 2 |
| 💻 PC de escritorio | 1 |
| 💼 Portátil | 1 |
| 🚪 Sala de reuniones | 1 |

## Qué hace

- **Nueva reserva**: equipo o espacio, fecha, hora de inicio y fin, responsable, correo, actividad y descripción.
- **Semáforo 🔴/🟢** en tiempo real: muestra si el recurso está libre en el horario pedido. Si está ocupado, **el botón de reservar se bloquea** y te dice quién lo tiene y hasta qué hora.
- **Bloqueo en el servidor**: aunque dos personas reserven al mismo tiempo, el servidor vuelve a verificar con un candado (`LockService`). Nunca quedan dos reservas cruzadas.
- **Disponibilidad de todos los recursos** para el horario elegido (útil si el que querías está ocupado).
- **Estado en este momento**: luz verde/roja de cada recurso, “libre hasta…” u “ocupado hasta…”.
- **Calendario** con vistas **Día, Semana, Mes y Año**, para todos los recursos o para uno solo. Clic en un espacio libre = se llena el formulario; clic en una reserva = ver detalle o cancelar. En Mes y Año cada día se colorea según qué tan ocupado está.
- **Consultar reservas**: rango de fechas, franja horaria, tipo, recurso, reservado/libre, duración mínima libre y búsqueda por texto. Incluye estadísticas de ocupación y **exportación a CSV** (Excel).
- **Cancelación con código**: al reservar se da un código de 6 caracteres (y se envía por correo). La administración puede cancelar cualquier reserva con su clave.
- **Correos automáticos** de confirmación y cancelación desde la cuenta Gmail del laboratorio.
- Los correos y códigos **nunca** se muestran públicamente; solo quedan en la hoja de cálculo.

## Cómo está construida

```
GitHub Pages (index.html, app.js, styles.css, config.js)   ← lo que ven los usuarios
        │  fetch
        ▼
Google Apps Script (apps-script/Code.gs)                    ← valida y bloquea choques
        │
        ▼
Google Sheets (hoja "Reservas")                             ← base de datos
```

Todo es gratuito y usa la cuenta Gmail del laboratorio. No hay servidores que mantener.

> Sin el paso 1 la app funciona en **modo demostración**: las reservas se guardan solo en el navegador de cada persona. Sirve para probarla, pero no se comparten.

---

## Instalación (unos 15 minutos)

### Paso 1 · Crear la base de datos y la API (Google)

1. Entra a Google Drive **con la cuenta Gmail del laboratorio** y crea una **Hoja de cálculo** nueva, p. ej. `Reservas Laboratorio IA`.
2. En la hoja: **Extensiones → Apps Script**.
3. Borra el contenido de `Código.gs` y pega todo el contenido de [`apps-script/Code.gs`](apps-script/Code.gs).
4. En la parte superior del archivo, **cambia `CLAVE_ADMIN`** por una clave propia. Revisa también:
   - `CORREO_ADMIN`: si quieres recibir copia de cada reserva.
   - `DOMINIO_CORREO`: p. ej. `'@universidad.edu.co'` para aceptar solo correos institucionales.
   - `HORA_APERTURA` / `HORA_CIERRE`: deben coincidir con `config.js`.
5. En el icono ⚙️ **Configuración del proyecto**, pon la zona horaria **(GMT-05:00) Bogotá**.
6. Arriba, selecciona la función `setup` y pulsa **▶ Ejecutar**. Google pedirá permisos: *Revisar permisos → elegir la cuenta → Configuración avanzada → Ir a (proyecto) → Permitir*. Esto crea la hoja **Reservas** con sus columnas.
7. **Implementar → Nueva implementación** → tipo (⚙️) **Aplicación web**:
   - *Ejecutar como*: **Yo** (la cuenta del laboratorio)
   - *Quién tiene acceso*: **Cualquier usuario**
   - **Implementar** y **copia la URL** que termina en `/exec`.

Prueba: al abrir esa URL en el navegador debe aparecer `{"ok":true,"data":{"mensaje":"API de reservas activa",...}}`.

### Paso 2 · Conectar la app

Abre `config.js` y pega la URL:

```js
API_URL: "https://script.google.com/macros/s/AKfy..../exec",
```

### Paso 3 · Publicar en GitHub Pages

1. En GitHub (cuenta del laboratorio): **New repository**, p. ej. `reservas-lab`, **Public** (GitHub Pages gratis requiere repositorio público en cuentas gratuitas).
2. **Add file → Upload files** y **arrastra** todo el contenido de esta carpeta (`index.html`, `app.js`, `styles.css`, `config.js`, `.nojekyll`, `README.md` y las carpetas `img` y `apps-script`). **Commit changes**.
3. **Settings → Pages** → *Source*: **Deploy from a branch** → *Branch*: `main` / `(root)` → **Save**.
4. En 1–2 minutos la app estará en: `https://USUARIO.github.io/reservas-lab/`

Comparte ese enlace con el equipo (o pon un código QR en cada equipo apuntando a él).

> 💡 Como el repositorio es público, **no pongas la clave de administración en `config.js`** ni en ningún archivo del repositorio: vive solo en Apps Script. La URL de la API sí puede ser pública: solo permite lo que el código del servidor deja hacer.

---

## Uso diario

- **Reservar**: pestaña *Nueva reserva*. Si el semáforo está en 🔴, elige otro horario u otro recurso libre de la lista.
- **Cancelar**: en el calendario o en *Consultar reservas*, abre la reserva → *Cancelar reserva* → escribe el código (o la clave de administración).
- **Ver qué está libre**: usa el calendario, o *Consultar reservas* → *Mostrar: Solo libre* → ajusta fechas, franja y duración mínima (p. ej. “Workstation, 4 h o más, esta semana”).
- **Historial completo** (incluidas canceladas y correos): directamente en la hoja de Google Sheets.

## Personalizar

| Quiero… | Dónde |
|---|---|
| Agregar o renombrar equipos | `RECURSOS` en `config.js` **y** en `Code.gs` (mismos `id`) |
| Cambiar horario del laboratorio | `HORA_APERTURA` / `HORA_CIERRE` en ambos archivos |
| Bloques de 15 o 60 minutos | `INTERVALO_MIN` en ambos archivos |
| Cambiar lista de actividades | `ACTIVIDADES` en `config.js` |
| Colores | variables al inicio de `styles.css` |
| Logo, facultad, aula | `LOGO`, `INSTITUCION`, `FACULTAD`, `UBICACION` en `config.js` |

**Importante:** cada vez que modifiques `Code.gs`, ve a **Implementar → Gestionar implementaciones → ✏️ Editar → Versión: Nueva versión → Implementar**. Así la URL sigue siendo la misma y se aplican los cambios.

## Solución de problemas

| Síntoma | Causa probable |
|---|---|
| “No se pudieron cargar las reservas” | La URL en `config.js` está mal, o el acceso de la implementación no es *Cualquier usuario*. |
| Cambié `Code.gs` y no pasa nada | Falta publicar una *Nueva versión* de la implementación. |
| No llegan correos | No se autorizó el permiso de correo (vuelve a ejecutar `setup`) o se agotó la cuota diaria (100 correos/día en Gmail gratuito). |
| Horas corridas | Zona horaria del proyecto Apps Script distinta a Bogotá. |

## Limitaciones

- Cada reserva es dentro de un mismo día (para varios días, crea una reserva por día).
- Cualquier persona con el enlace puede reservar; la identificación es por nombre y correo. Si se necesita inicio de sesión con cuenta institucional, se puede añadir más adelante.
