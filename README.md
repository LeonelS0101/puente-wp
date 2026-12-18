# Puente WP (`PC → Celular`)

Herramienta web liviana para pegar textos, respuestas rápidas o plantillas en la PC y copiarlas o abrirlas en WhatsApp al instante desde el celular.

Funciona 100% en el navegador (sin backend propio) y permite elegir entre:
- **Modo local**: guarda los textos en el navegador actual (`localStorage`).
- **Modo nube (Firebase Realtime Database)**: sincroniza la misma sala entre tu PC y tu celular en tiempo real.

---

## Cómo probarlo localmente

1. **Directo desde archivo (`file://`)**:
   - Abrí `index.html` con doble clic en tu navegador.
2. **Con servidor local (recomendado para probar portapapeles y URLs)**:
   ```bash
   cd puente_wp
   python -m http.server 8080
   ```
   Luego abrí `http://localhost:8080` en tu navegador.

---

## Cómo subirlo gratis

### Opción A: Netlify Drop
1. Entrá a [app.netlify.com/drop](https://app.netlify.com/drop).
2. Arrastrá la carpeta `puente_wp` completa.
3. En segundos tenés una URL HTTPS lista para abrir desde el celular.

### Opción B: GitHub Pages
1. Subí los archivos de `puente_wp` (`index.html`, `styles.css`, `storage.js`, `app.js`, `README.md`) a un repositorio en GitHub.
2. En el repositorio, andá a **Settings → Pages**.
3. En **Branch**, seleccioná `main` y la carpeta raíz (`/root`), y guardá.
4. GitHub publicará el sitio en `https://tu-usuario.github.io/tu-repo/`.

---

## Cómo conectar Firebase Realtime Database (Nube)

1. Creá un proyecto gratuito en [Firebase Console](https://console.firebase.google.com/).
2. En el menú lateral, entrá a **Compilación → Realtime Database → Crear base de datos**.
3. Copiá la URL de la base (ejemplo: `https://mi-proyecto-default-rtdb.firebaseio.com`).
4. En **Puente WP**, tocá el botón **Nube**, elegí **Firebase Realtime Database (en la nube)**, pegá la URL y tocá **Probar conexión** y **Guardar configuración**.

### Ejemplo de reglas básicas para `rooms`

En la pestaña **Reglas** de Realtime Database, podés limitar el acceso únicamente al nodo `rooms`:

```json
{
  "rules": {
    "rooms": {
      "$roomId": {
        ".read": true,
        ".write": true
      }
    }
  }
}
```

> **Consejo:** Usá códigos de sala largos o poco predecibles (por ejemplo generados con el botón **Generar**) para evitar que terceros adivinen tu sala.

---

## Nota sobre privacidad y el PIN opcional

- El **PIN opcional** protege el acceso desde la interfaz de la app, pero no reemplaza un sistema de autenticación de servidor ni cifra de extremo a extremo la base si dejás las reglas públicas.
- Por defecto, al compartir el enlace o el código QR, **el PIN no se incluye** en la URL. Solo se agrega si marcás explícitamente *"Incluir PIN en el enlace y QR (menos seguro)"*.
- Evitá guardar contraseñas bancarias o información altamente sensible en salas compartidas con reglas abiertas.
