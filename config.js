/* =========================================================================
   CONFIGURACIÓN DE LA APP DE RESERVAS
   Edita este archivo para adaptar la app a tu laboratorio.
   ========================================================================= */
window.APP_CONFIG = {
  // URL de la "App web" de Google Apps Script (ver README, paso 1).
  // Mientras esté vacía, la app funciona en MODO DEMOSTRACIÓN:
  // las reservas se guardan solo en el navegador de quien la usa.
  API_URL: "https://script.google.com/macros/s/AKfycbx_kvM6vUMehYmZ3KxGx6V-QZSTkkMFTPq1WX14je58MTMWfw0UB63aVMiCyWKkKTNJ/exec",

  NOMBRE_LAB: "Laboratorio de Inteligencia Artificial",

  // Horario en el que se puede reservar (formato 24 h, HH:MM)
  HORA_APERTURA: "07:00",
  HORA_CIERRE: "20:00",

  // Bloques de tiempo en minutos (30 = se reserva por medias horas)
  INTERVALO_MIN: 30,

  // Cuántos días hacia adelante se permite reservar
  MAX_DIAS_ANTICIPACION: 90,

  // Equipos y espacios. Los "id" deben coincidir con los de Code.gs
  RECURSOS: [
    { id: "MIC-1", nombre: "Microscopio 1 - Leica",      tipo: "Microscopio", icono: "🔬" },
    { id: "MIC-2", nombre: "Microscopio 2 - Nikon",      tipo: "Microscopio", icono: "🔬" },
    { id: "WS-1",  nombre: "Workstation 1",      tipo: "Workstation", icono: "🖥️" },
    { id: "WS-2",  nombre: "Workstation 2",      tipo: "Workstation", icono: "🖥️" },
    { id: "PC-1",  nombre: "PC de escritorio",   tipo: "Computador",  icono: "💻" },
    { id: "LAP-1", nombre: "Portátil",           tipo: "Computador",  icono: "💼" },
    { id: "SALA",  nombre: "Sala de reuniones",  tipo: "Espacio",     icono: "🚪" }
  ],

  ACTIVIDADES: [
    "Adquisición / captura de imágenes",
    "Entrenamiento de modelos",
    "Procesamiento y análisis de datos",
    "Desarrollo de software",
    "Reunión",
    "Clase / capacitación",
    "Sustentación / presentación",
    "Mantenimiento",
    "Otra"
  ]
};
