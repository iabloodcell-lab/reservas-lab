/* =========================================================================
   Reservas · Laboratorio de IA · Universidad de Antioquia
   - Modo conectado: usa la App web de Google Apps Script (Google Sheets).
   - Modo demostración: si API_URL está vacía, guarda en este navegador.
   ========================================================================= */
(() => {
  'use strict';

  const CFG = window.APP_CONFIG;
  const RECURSOS = CFG.RECURSOS;
  const R = Object.fromEntries(RECURSOS.map(r => [r.id, r]));
  const TIPOS = [...new Set(RECURSOS.map(r => r.tipo))];
  const INST = CFG.INSTITUCION || 'Universidad de Antioquia';
  const FAC = CFG.FACULTAD || 'Facultad de Medicina';
  const UBIC = CFG.UBICACION || 'Aula 234';

  // ---------- utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const toHHMM = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const fechaISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = iso => new Date(iso + 'T12:00:00');
  const hoy = () => fechaISO(new Date());
  const ahoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const addDias = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return fechaISO(d); };
  const addMeses = (iso, n) => { const d = dateOf(iso); d.setDate(1); d.setMonth(d.getMonth() + n); return fechaISO(d); };
  const diasEntre = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 86400000);
  const lunesDe = iso => addDias(iso, -((dateOf(iso).getDay() + 6) % 7));
  const fmtFecha = (iso, largo) => dateOf(iso).toLocaleDateString('es-CO',
    largo ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtDur = min => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  /** Hora en formato 12 h: "1:30 PM". corto=true → "1 PM" si es en punto. */
  const fmtHora = (t, corto) => {
    const m = typeof t === 'number' ? t : toMin(t);
    const h = Math.floor(m / 60), mi = m % 60;
    const h12 = h % 12 || 12, ap = h < 12 || h === 24 ? 'AM' : 'PM';
    return corto && !mi ? `${h12} ${ap}` : `${h12}:${pad(mi)} ${ap}`;
  };
  /** Rango "9:00 – 11:30 AM" o "11:00 AM – 1:00 PM". */
  const fmtRango = (a, b) => {
    const A = toMin(a), B = toMin(b);
    const pa = A < 720 ? 'AM' : 'PM', pb = B < 720 ? 'AM' : 'PM';
    const s = m => `${Math.floor(m / 60) % 12 || 12}:${pad(m % 60)}`;
    return pa === pb ? `${s(A)} – ${s(B)} ${pb}` : `${s(A)} ${pa} – ${s(B)} ${pb}`;
  };
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DOW = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const esMovil = () => window.matchMedia('(max-width: 600px)').matches;

  const AP = toMin(CFG.HORA_APERTURA);
  const CI = toMin(CFG.HORA_CIERRE);
  const STEP = CFG.INTERVALO_MIN || 30;
  const MAX_DIAS = CFG.MAX_DIAS_ANTICIPACION || 90;
  const JORNADA = CI - AP;

  const solapa = (a, b) => a.recurso === b.recurso && a.fecha === b.fecha &&
    toMin(a.inicio) < toMin(b.fin) && toMin(a.fin) > toMin(b.inicio);
  const minInicioHoy = () => Math.floor(ahoraMin() / STEP) * STEP;
  const yaPaso = (fecha, finMin) => fecha < hoy() || (fecha === hoy() && finMin <= ahoraMin());

  /** Fracción ocupada (0–1) de un día para una lista de recursos. */
  function ocupacion(rs, fecha, ids) {
    let min = 0;
    for (const r of rs) {
      if (r.fecha !== fecha || !ids.includes(r.recurso)) continue;
      min += Math.max(0, Math.min(toMin(r.fin), CI) - Math.max(toMin(r.inicio), AP));
    }
    return Math.min(1, min / (JORNADA * ids.length));
  }
  const nivel = f => f <= 0 ? 0 : f < 0.5 ? 1 : f < 0.999 ? 2 : 3;
  const COLOR_NIVEL = ['var(--free)', 'var(--mid)', 'var(--high)', 'var(--busy)'];

  // ---------- validación ----------
  function validarHorario(r) {
    const e = [];
    if (!R[r.recurso]) e.push('Selecciona un equipo o espacio.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha || '')) { e.push('Selecciona una fecha.'); return e; }
    if (!r.inicio || !r.fin) { e.push('Selecciona el horario.'); return e; }
    const i = toMin(r.inicio), f = toMin(r.fin);
    if (f <= i) e.push('La hora final debe ser posterior a la inicial.');
    if (i < AP || f > CI) e.push(`El horario permitido es de ${fmtHora(CFG.HORA_APERTURA)} a ${fmtHora(CFG.HORA_CIERRE)}.`);
    if (r.fecha < hoy() || (r.fecha === hoy() && i < minInicioHoy())) e.push('Ese horario ya pasó.');
    if (diasEntre(hoy(), r.fecha) > MAX_DIAS) e.push(`Solo se puede reservar con hasta ${MAX_DIAS} días de anticipación.`);
    return e;
  }
  function validarDatos(r) {
    const e = [];
    if (!r.nombre || r.nombre.trim().length < 3) e.push('Escribe el nombre del responsable.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.correo || '')) e.push('Escribe un correo válido.');
    if (!r.actividad) e.push('Selecciona la actividad.');
    return e;
  }

  // ---------- capa de datos ----------
  function errorConexion(err) {
    if (err instanceof TypeError || /fetch|NetworkError|Load failed/i.test(err.message)) {
      return new Error('No se pudo conectar con Google Apps Script. Revisa que la URL de config.js termine en /exec ' +
        'y que la implementación tenga acceso "Cualquier usuario" (ver README, Solución de problemas).');
    }
    if (err instanceof SyntaxError) {
      return new Error('Google respondió algo inesperado. Ejecuta la función setup en Apps Script para autorizar los permisos ' +
        'y publica una nueva versión de la implementación.');
    }
    return err;
  }
  function unwrap(j) {
    if (!j || !j.ok) throw new Error((j && j.error) || 'Error del servidor');
    return j.data;
  }
  async function post(obj) {
    try {
      // text/plain evita la verificación CORS previa que Apps Script no soporta
      const r = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(obj) });
      return unwrap(await r.json());
    } catch (err) { throw errorConexion(err); }
  }
  const remoteApi = {
    async list(desde, hasta) {
      try {
        const u = new URL(CFG.API_URL);
        u.searchParams.set('action', 'list');
        u.searchParams.set('desde', desde);
        u.searchParams.set('hasta', hasta);
        const r = await fetch(u.toString());
        return unwrap(await r.json());
      } catch (err) { throw errorConexion(err); }
    },
    create: reserva => post({ action: 'create', reserva }),
    cancel: (id, codigo) => post({ action: 'cancel', id, codigo })
  };

  const DEMO_KEY = 'reservas-lab-demo-v1';
  const publico = r => ({ id: r.id, recurso: r.recurso, fecha: r.fecha, inicio: r.inicio, fin: r.fin, nombre: r.nombre, actividad: r.actividad, descripcion: r.descripcion });
  const nuevoCodigo = () => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  };
  const localApi = {
    _all() { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || []; } catch { return []; } },
    _save(a) { try { localStorage.setItem(DEMO_KEY, JSON.stringify(a)); } catch { /* sin almacenamiento */ } },
    async list(desde, hasta) { return this._all().filter(r => r.estado === 'activa' && r.fecha >= desde && r.fecha <= hasta).map(publico); },
    async create(d) {
      const errs = [...validarHorario(d), ...validarDatos(d)];
      if (errs.length) throw new Error(errs.join(' '));
      const all = this._all();
      const c = all.find(x => x.estado === 'activa' && solapa(x, d));
      if (c) throw new Error(`${R[c.recurso].nombre} ya está reservado de ${fmtRango(c.inicio, c.fin)} por ${c.nombre}.`);
      const r = { ...d, id: 'R' + Date.now().toString(36).toUpperCase(), codigo: nuevoCodigo(), estado: 'activa', creado: new Date().toISOString() };
      all.push(r);
      this._save(all);
      return { id: r.id, codigo: r.codigo, correoEnviado: false };
    },
    async cancel(id, codigo) {
      const all = this._all();
      const r = all.find(x => x.id === id && x.estado === 'activa');
      if (!r) throw new Error('La reserva no existe o ya fue cancelada.');
      if (String(codigo).trim().toUpperCase() !== r.codigo) throw new Error('Código incorrecto.');
      r.estado = 'cancelada';
      this._save(all);
      return { id };
    }
  };

  const DEMO = !CFG.API_URL;
  const Api = DEMO ? localApi : remoteApi;

  const store = {
    cache: new Map(),
    async rango(desde, hasta, forzar = false) {
      const k = desde + '|' + hasta;
      const c = this.cache.get(k);
      if (!forzar && c && Date.now() - c.t < 30000) return c.data;
      const data = await Api.list(desde, hasta);
      this.cache.set(k, { t: Date.now(), data });
      return data;
    },
    dia(f) { return this.rango(f, f); },
    limpiar() { this.cache.clear(); }
  };

  // ---------- UI general ----------
  let toastTimer;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (err ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), err ? 6500 : 3500);
  }
  function modal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; }
  function cerrarModal() { $('#modal').hidden = true; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) cerrarModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarModal(); });

  let tabActual = 'reservar';
  function irATab(t) {
    tabActual = t;
    $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + t));
    refrescarTab();
  }
  $$('.tabs button').forEach(b => b.addEventListener('click', () => irATab(b.dataset.tab)));
  function refrescarTab() {
    const fn = tabActual === 'panel' ? renderPanel : actualizarDisponibilidad;
    return fn().catch(err => toast('No se pudieron cargar las reservas: ' + err.message, true));
  }
  const opcionesHora = (desde, hasta) => {
    const o = [];
    for (let m = desde; m <= hasta; m += STEP) o.push(`<option value="${toHHMM(m)}">${fmtHora(m)}</option>`);
    return o.join('');
  };

  // ---------- detalle y cancelación ----------
  function mostrarDetalle(r) {
    const rc = R[r.recurso] || { nombre: r.recurso };
    const terminada = yaPaso(r.fecha, toMin(r.fin));
    modal(`
      <h2>${rc.icono || ''} ${esc(rc.nombre)}</h2>
      <dl>
        <dt>Fecha</dt><dd>${esc(cap(fmtFecha(r.fecha, true)))}</dd>
        <dt>Horario</dt><dd>${esc(fmtRango(r.inicio, r.fin))} (${fmtDur(toMin(r.fin) - toMin(r.inicio))})</dd>
        <dt>Responsable</dt><dd>${esc(r.nombre)}</dd>
        <dt>Actividad</dt><dd>${esc(r.actividad)}</dd>
        ${r.descripcion ? `<dt>Detalle</dt><dd>${esc(r.descripcion)}</dd>` : ''}
        <dt>ID</dt><dd>${esc(r.id)}</dd>
      </dl>
      <div class="modal-actions">
        ${terminada ? '' : `<button class="btn danger" id="mCancelar">Cancelar reserva</button>`}
        <button class="btn" data-close>Cerrar</button>
      </div>`);
    const b = $('#mCancelar');
    if (b) b.onclick = () => pedirCodigo(r);
  }
  function pedirCodigo(r) {
    modal(`
      <h2>Cancelar reserva</h2>
      <p class="muted">${esc(R[r.recurso]?.nombre || r.recurso)} · ${esc(fmtFecha(r.fecha))} · ${esc(fmtRango(r.inicio, r.fin))}</p>
      <label style="margin-top:1rem">Código de cancelación
        <input id="mCodigo" maxlength="40" placeholder="Ej.: K7P2QX" autocomplete="off">
      </label>
      <p class="muted small">Es el código que se mostró al reservar${DEMO ? '' : ' y que llegó al correo del responsable'}. La administración del laboratorio puede usar su clave.</p>
      <div class="modal-actions">
        <button class="btn" data-close>Volver</button>
        <button class="btn danger" id="mConfirmar">Cancelar reserva</button>
      </div>`);
    const inp = $('#mCodigo');
    inp.focus();
    const go = async () => {
      const code = inp.value.trim();
      if (!code) { inp.focus(); return; }
      const btn = $('#mConfirmar');
      btn.disabled = true; btn.textContent = 'Cancelando…';
      try {
        await Api.cancel(r.id, code);
        cerrarModal();
        toast('Reserva cancelada. El horario quedó libre.');
        store.limpiar();
        refrescarTodo();
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false; btn.textContent = 'Cancelar reserva';
      }
    };
    $('#mConfirmar').onclick = go;
    inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  }

  // ---------- Estado ahora ----------
  async function renderAhora() {
    const d = new Date();
    $('#nowClock').textContent = cap(d.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })) +
      ' · ' + fmtHora(d.getHours() * 60 + d.getMinutes());
    let rs = [];
    try { rs = await store.dia(hoy()); } catch { /* se informa en otras vistas */ }
    const now = ahoraMin();
    const abierto = now >= AP && now < CI;
    $('#nowStrip').innerHTML = RECURSOS.map(rc => {
      const delDia = rs.filter(r => r.recurso === rc.id).sort((a, b) => a.inicio.localeCompare(b.inicio));
      const actual = delDia.find(r => toMin(r.inicio) <= now && now < toMin(r.fin));
      let color, txt;
      if (!abierto) { color = 'gray'; txt = 'Fuera de horario'; }
      else if (actual) {
        let hasta = toMin(actual.fin);
        for (const r of delDia) if (toMin(r.inicio) === hasta) hasta = toMin(r.fin);
        color = 'red'; txt = `Ocupado hasta ${fmtHora(hasta)} · ${actual.nombre}`;
      } else {
        const prox = delDia.find(r => toMin(r.inicio) > now);
        color = prox ? 'yellow' : 'green'; txt = prox ? `Libre hasta ${fmtHora(prox.inicio)}` : 'Libre el resto del día';
      }
      return `<div class="now-item ${color}" data-id="${rc.id}" title="${esc(rc.nombre + ': ' + txt)}">
        <div class="top-line"><span class="dot ${color}"></span><span class="name">${rc.icono || ''} ${esc(rc.nombre)}</span></div>
        <div class="st">${esc(txt)}</div></div>`;
    }).join('');
  }
  $('#nowStrip').addEventListener('click', e => {
    const it = e.target.closest('.now-item');
    if (!it) return;
    F.recurso.value = it.dataset.id;
    cal.recurso = it.dataset.id;
    irATab('reservar');
  });

  // ---------- Formulario ----------
  const F = {
    recurso: $('#fRecurso'), fecha: $('#fFecha'), inicio: $('#fInicio'), fin: $('#fFin'),
    nombre: $('#fNombre'), correo: $('#fCorreo'), actividad: $('#fActividad'), desc: $('#fDesc')
  };
  const opcionesRecursos = vacio => vacio +
    TIPOS.map(t => `<optgroup label="${esc(t)}">${RECURSOS.filter(r => r.tipo === t).map(r => `<option value="${esc(r.id)}">${r.icono || ''} ${esc(r.nombre)}</option>`).join('')}</optgroup>`).join('');
  F.recurso.innerHTML = opcionesRecursos(`<option value="">— Selecciona —</option>`);
  F.actividad.innerHTML = `<option value="">— Selecciona —</option>` + CFG.ACTIVIDADES.map(a => `<option>${esc(a)}</option>`).join('');
  F.inicio.innerHTML = opcionesHora(AP, CI - STEP);
  F.fin.innerHTML = opcionesHora(AP + STEP, CI);
  F.fecha.min = hoy();
  F.fecha.max = addDias(hoy(), MAX_DIAS);

  (function horarioPorDefecto() {
    let f = hoy(), i = Math.max(AP, Math.ceil(ahoraMin() / STEP) * STEP);
    if (i + STEP > CI) { f = addDias(hoy(), 1); i = Math.max(AP, 8 * 60); }
    F.fecha.value = f;
    F.inicio.value = toHHMM(i);
    F.fin.value = toHHMM(Math.min(i + 60, CI));
  })();
  try {
    const u = JSON.parse(localStorage.getItem('reservas-lab-usuario') || '{}');
    if (u.nombre) F.nombre.value = u.nombre;
    if (u.correo) F.correo.value = u.correo;
  } catch { /* nada */ }

  const leerForm = () => ({
    recurso: F.recurso.value, fecha: F.fecha.value, inicio: F.inicio.value, fin: F.fin.value,
    nombre: F.nombre.value.trim(), correo: F.correo.value.trim(), actividad: F.actividad.value, descripcion: F.desc.value.trim()
  });

  F.inicio.addEventListener('change', () => {
    if (toMin(F.fin.value) <= toMin(F.inicio.value)) F.fin.value = toHHMM(Math.min(toMin(F.inicio.value) + 60, CI));
  });
  F.fin.addEventListener('change', () => {
    if (toMin(F.fin.value) <= toMin(F.inicio.value)) F.inicio.value = toHHMM(Math.max(toMin(F.fin.value) - 60, AP));
  });
  F.recurso.addEventListener('change', () => { cal.recurso = F.recurso.value; });
  F.fecha.addEventListener('change', () => { if (F.fecha.value) cal.fecha = F.fecha.value; });
  [F.recurso, F.fecha, F.inicio, F.fin].forEach(el => el.addEventListener('change', () => actualizarDisponibilidad()));
  [F.nombre, F.correo, F.actividad].forEach(el => el.addEventListener('input', actualizarBoton));
  F.actividad.addEventListener('change', actualizarBoton);

  let dispoEstado = 'gris';
  let reqId = 0;

  function pintarSemaforo(estado, titulo, texto) {
    const s = $('#semaforo');
    s.className = 'semaforo ' + (estado === 'verde' ? 'ok' : estado === 'rojo' ? 'busy' : '');
    s.innerHTML = `<div class="lights"><span class="lamp red ${estado === 'rojo' ? 'on' : ''}"></span><span class="lamp green ${estado === 'verde' ? 'on' : ''}"></span></div>
      <div><strong>${esc(titulo)}</strong><p>${texto}</p></div>`;
  }
  function actualizarBoton() {
    const faltan = validarDatos(leerForm());
    $('#btnReservar').disabled = dispoEstado !== 'verde' || faltan.length > 0;
    $('#formHint').textContent = dispoEstado === 'rojo' ? 'No se puede reservar: el recurso está ocupado en ese horario.'
      : dispoEstado !== 'verde' ? '' : faltan.length ? faltan[0] : '✓ Todo listo. El horario está libre.';
  }

  async function actualizarDisponibilidad() {
    const d = leerForm();
    const id = ++reqId;
    const errHorario = validarHorario({ ...d, recurso: d.recurso || RECURSOS[0].id });
    let reservas = [];
    if (/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) {
      $('#dispoList').classList.add('loading');
      try { reservas = await store.dia(d.fecha); }
      catch (err) {
        pintarSemaforo('gris', 'Sin conexión con el servidor', esc(err.message));
        dispoEstado = 'gris'; actualizarBoton();
        $('#dispoList').classList.remove('loading');
        renderCal();
        return;
      }
      if (id === reqId) $('#dispoList').classList.remove('loading');
    }
    if (id !== reqId) return;

    $('#dispoSub').textContent = errHorario.length ? 'Elige una fecha y un horario válidos.'
      : `${cap(fmtFecha(d.fecha))} · ${fmtRango(d.inicio, d.fin)}. Toca un recurso para seleccionarlo.`;
    $('#dispoList').innerHTML = RECURSOS.map(rc => {
      const choques = errHorario.length ? [] : reservas.filter(r => solapa(r, { ...d, recurso: rc.id }));
      const color = errHorario.length ? 'gray' : choques.length ? 'red' : 'green';
      const tx = errHorario.length ? '—' : choques.length
        ? choques.map(c => esc(`Ocupado ${fmtRango(c.inicio, c.fin)} · ${c.nombre}`)).join('<br>') : 'Disponible';
      return `<li data-id="${rc.id}" class="${rc.id === d.recurso ? 'sel' : ''}">
        <span class="dot ${color}"></span>
        <span class="info"><span class="nm">${rc.icono || ''} ${esc(rc.nombre)}</span><span class="tx ${choques.length ? 'busy' : ''}">${tx}</span></span></li>`;
    }).join('');

    if (!d.recurso) {
      dispoEstado = 'gris';
      pintarSemaforo('gris', 'Elige un equipo o espacio', 'El semáforo te dirá si está libre en el horario solicitado.');
    } else if (errHorario.length) {
      dispoEstado = 'gris';
      pintarSemaforo('gris', 'Revisa el horario', esc(errHorario.join(' ')));
    } else {
      const choques = reservas.filter(r => solapa(r, d));
      if (choques.length) {
        dispoEstado = 'rojo';
        pintarSemaforo('rojo', `Ocupado · ${R[d.recurso].nombre}`,
          choques.map(c => `Reservado de <b>${esc(fmtHora(c.inicio))}</b> a <b>${esc(fmtHora(c.fin))}</b> por ${esc(c.nombre)} (${esc(c.actividad)})`).join('<br>') +
          '<br>Elige otro horario en el calendario o un recurso libre.');
      } else {
        dispoEstado = 'verde';
        pintarSemaforo('verde', `Disponible · ${R[d.recurso].nombre}`,
          `${esc(cap(fmtFecha(d.fecha, true)))}, de ${esc(fmtHora(d.inicio))} a ${esc(fmtHora(d.fin))} (${fmtDur(toMin(d.fin) - toMin(d.inicio))}).`);
      }
    }
    actualizarBoton();
    renderCal();
  }

  $('#dispoList').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    F.recurso.value = li.dataset.id;
    cal.recurso = li.dataset.id;
    actualizarDisponibilidad();
  });

  function precargar(recurso, fecha, inicio, fin) {
    if (recurso) F.recurso.value = recurso;
    F.fecha.value = fecha;
    F.inicio.value = inicio;
    F.fin.value = fin;
    if (recurso) cal.recurso = recurso;
    cal.fecha = fecha;
    if (tabActual !== 'reservar') irATab('reservar'); else actualizarDisponibilidad();
    if (window.matchMedia('(max-width: 1000px)').matches) {
      $('#semaforo').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  /** Elegir un hueco en el calendario: ajusta el fin a +1 h o a la siguiente reserva. */
  function elegirHueco(recurso, fecha, ini, reservas) {
    if (fecha < hoy() || (fecha === hoy() && ini < minInicioHoy())) { toast('Ese horario ya pasó.', true); return; }
    if (diasEntre(hoy(), fecha) > MAX_DIAS) { toast(`Solo se puede reservar con hasta ${MAX_DIAS} días de anticipación.`, true); return; }
    ini = Math.max(AP, Math.min(ini, CI - STEP));
    let fin = Math.min(ini + 60, CI);
    if (recurso) {
      const sig = reservas.filter(r => r.recurso === recurso && r.fecha === fecha && toMin(r.inicio) >= ini + STEP)
        .map(r => toMin(r.inicio)).sort((a, b) => a - b)[0];
      if (sig !== undefined) fin = Math.min(fin, sig);
    }
    precargar(recurso, fecha, toHHMM(ini), toHHMM(fin));
  }

  $('#form').addEventListener('submit', async e => {
    e.preventDefault();
    const d = leerForm();
    const errs = [...validarHorario(d), ...validarDatos(d)];
    if (errs.length) { toast(errs[0], true); return; }
    const btn = $('#btnReservar');
    btn.disabled = true; btn.textContent = 'Reservando…';
    try {
      const res = await Api.create(d);
      try { localStorage.setItem('reservas-lab-usuario', JSON.stringify({ nombre: d.nombre, correo: d.correo })); } catch { /* nada */ }
      store.limpiar();
      modal(`
        <h2>✅ Reserva confirmada</h2>
        <dl>
          <dt>Recurso</dt><dd>${esc(R[d.recurso].nombre)}</dd>
          <dt>Fecha</dt><dd>${esc(cap(fmtFecha(d.fecha, true)))}</dd>
          <dt>Horario</dt><dd>${esc(fmtRango(d.inicio, d.fin))}</dd>
          <dt>Actividad</dt><dd>${esc(d.actividad)}</dd>
          <dt>Lugar</dt><dd>${esc(UBIC)} · ${esc(FAC)}</dd>
        </dl>
        <p>Guarda este <b>código de cancelación</b>:</p>
        <div class="code">${esc(res.codigo)}</div>
        <p class="muted small">${res.correoEnviado ? `También lo enviamos a ${esc(d.correo)}.` : DEMO ? 'Modo demostración: la reserva solo existe en este navegador.' : ''}</p>
        <div class="modal-actions"><button class="btn primary" data-close>Listo</button></div>`);
      F.desc.value = '';
      await refrescarTodo();
    } catch (err) {
      toast(err.message, true);
      store.limpiar();
      await actualizarDisponibilidad();
    } finally {
      btn.textContent = 'Reservar';
      actualizarBoton();
    }
  });

  // =====================================================================
  //  CALENDARIO (día / semana / mes / año)
  // =====================================================================
  const cal = { vista: esMovil() ? 'mes' : 'semana', fecha: F.fecha.value || hoy(), recurso: '' };
  const calSel = $('#calRecurso');
  calSel.innerHTML = opcionesRecursos(`<option value="">Todos los equipos y espacios</option>`);
  let calReq = 0;

  $$('#calVista button').forEach(b => b.addEventListener('click', () => { cal.vista = b.dataset.v; renderCal(); }));
  calSel.addEventListener('change', () => {
    cal.recurso = calSel.value;
    if (cal.recurso) { F.recurso.value = cal.recurso; actualizarDisponibilidad(); } else renderCal();
  });
  $('#calPrev').onclick = () => moverCal(-1);
  $('#calNext').onclick = () => moverCal(1);
  $('#calHoy').onclick = () => { cal.fecha = hoy(); renderCal(); };
  function moverCal(n) {
    const f = cal.fecha;
    cal.fecha = cal.vista === 'dia' ? addDias(f, n) : cal.vista === 'semana' ? addDias(f, 7 * n)
      : cal.vista === 'mes' ? addMeses(f, n) : `${dateOf(f).getFullYear() + n}-${f.slice(5)}`.replace(/-02-29$/, '-02-28');
    renderCal();
  }

  function rangoCal() {
    const f = cal.fecha;
    if (cal.vista === 'dia') return [f, f];
    if (cal.vista === 'semana') { const l = lunesDe(f); return [l, addDias(l, 6)]; }
    if (cal.vista === 'mes') { const l = lunesDe(f.slice(0, 8) + '01'); return [l, addDias(l, 41)]; }
    const y = f.slice(0, 4); return [`${y}-01-01`, `${y}-12-31`];
  }
  function tituloCal() {
    const d = dateOf(cal.fecha);
    if (cal.vista === 'dia') return fmtFecha(cal.fecha, true);
    if (cal.vista === 'semana') {
      const [a, b] = rangoCal(), da = dateOf(a), db = dateOf(b);
      return da.getMonth() === db.getMonth()
        ? `${da.getDate()} – ${db.getDate()} de ${MESES[db.getMonth()]} ${db.getFullYear()}`
        : `${da.getDate()} ${MESES[da.getMonth()].slice(0, 3)} – ${db.getDate()} ${MESES[db.getMonth()].slice(0, 3)} ${db.getFullYear()}`;
    }
    if (cal.vista === 'mes') return `${MESES[d.getMonth()]} ${d.getFullYear()}`;
    return String(d.getFullYear());
  }
  function leyendaCal(modoNivel) {
    const comun = `<span><i class="sw lvp"></i>Ya pasó</span>`;
    $('#calLegend').innerHTML = modoNivel
      ? `<span><i class="sw lv0"></i>Libre</span><span><i class="sw lv1"></i>Poco ocupado</span><span><i class="sw lv2"></i>Muy ocupado</span><span><i class="sw lv3"></i>Lleno</span>${comun}`
      : `<span><i class="sw lv0"></i>Libre</span><span><i class="sw res"></i>Reservado</span><span><i class="sw pick"></i>Tu selección</span>${comun}`;
  }

  /** Selección actual del formulario, si es válida, para resaltarla. */
  function seleccionForm() {
    const d = leerForm();
    return d.recurso && !validarHorario(d).length ? d : null;
  }

  async function renderCal() {
    const id = ++calReq;
    $$('#calVista button').forEach(b => b.classList.toggle('active', b.dataset.v === cal.vista));
    calSel.value = cal.recurso;
    $('#calTitulo').textContent = cap(tituloCal());
    const [a, b] = rangoCal();
    const body = $('#calBody');
    body.classList.add('loading');
    let rs;
    try { rs = await store.rango(a, b); }
    catch (err) {
      if (id === calReq) { body.classList.remove('loading'); body.innerHTML = `<p class="empty">${esc(err.message)}</p>`; }
      return;
    }
    if (id !== calReq) return;
    body.classList.remove('loading');
    const ids = cal.recurso ? [cal.recurso] : RECURSOS.map(r => r.id);
    if (cal.vista === 'dia') { body.innerHTML = vistaDia(rs); leyendaCal(false); }
    else if (cal.vista === 'semana') { body.innerHTML = vistaSemana(rs, a); leyendaCal(!cal.recurso); }
    else if (cal.vista === 'mes') { body.innerHTML = vistaMes(rs, a, ids); leyendaCal(true); }
    else { body.innerHTML = vistaAnio(rs, ids); leyendaCal(true); }
    body.onclick = e => clicCal(e, rs);
    // en semana/día, desplaza hasta la hora actual o la elegida
    // en celular, la semana se desliza hasta el día elegido (o hoy)
    const wk = $('.wk', body);
    if (wk) {
      const objetivo = $(`.wk-dh[data-dia="${cal.fecha}"]`, wk) || $('.wk-dh.today', wk);
      wk.scrollLeft = objetivo ? Math.max(0, objetivo.offsetLeft - 60) : 0;
    }
  }

  // — Día: líneas de tiempo de todos los recursos —
  function vistaDia(rs) {
    const fecha = cal.fecha;
    const pct = m => ((m - AP) / JORNADA * 100).toFixed(3) + '%';
    const horas = [];
    for (let m = Math.ceil(AP / 60) * 60; m <= CI; m += 60) horas.push(m);
    const esHoy = fecha === hoy();
    const pasado = fecha < hoy() ? JORNADA : esHoy ? Math.min(Math.max(ahoraMin() - AP, 0), JORNADA) : 0;
    const now = esHoy ? ahoraMin() : -1;
    const sel = seleccionForm();
    const choques = sel ? rs.filter(r => solapa(r, sel)).map(r => r.id) : [];

    let h = `<div class="tl" style="--hours:${JORNADA / 60}"><div class="tl-inner">`;
    h += `<div class="tl-row tl-head"><div class="tl-label"></div><div class="tl-track">${horas.map(m => `<span class="tl-hour" style="left:${pct(m)}">${fmtHora(m, true)}</span>`).join('')}</div></div>`;
    for (const rc of RECURSOS) {
      const lista = rs.filter(r => r.recurso === rc.id && r.fecha === fecha).sort((x, y) => x.inicio.localeCompare(y.inicio));
      const ocupadoAhora = esHoy && lista.some(r => toMin(r.inicio) <= now && now < toMin(r.fin));
      const luego = lista.some(r => toMin(r.inicio) > now);
      const luz = !esHoy || now < AP || now >= CI ? ''
        : `<span class="dot ${ocupadoAhora ? 'red' : luego ? 'yellow' : 'green'}" title="${ocupadoAhora ? 'Ocupado ahora' : luego ? 'Libre por un tiempo' : 'Libre el resto del día'}"></span>`;
      const bloques = lista.map(r => {
        const i = Math.max(toMin(r.inicio), AP), f = Math.min(toMin(r.fin), CI);
        return `<div class="tl-block${choques.includes(r.id) ? ' sel' : ''}" data-id="${esc(r.id)}" style="left:${pct(i)};width:calc(${pct(f)} - ${pct(i)})" title="${esc(`${fmtRango(r.inicio, r.fin)} · ${r.nombre} · ${r.actividad}`)}">${esc(fmtRango(r.inicio, r.fin))} · ${esc(r.nombre)}</div>`;
      }).join('');
      const pick = sel && sel.recurso === rc.id && sel.fecha === fecha
        ? `<div class="tl-pick" style="left:${pct(toMin(sel.inicio))};width:calc(${pct(toMin(sel.fin))} - ${pct(toMin(sel.inicio))})"></div>` : '';
      h += `<div class="tl-row${cal.recurso === rc.id ? ' hl' : ''}">
        <div class="tl-label">${luz}<span>${rc.icono || ''} ${esc(rc.nombre)}</span></div>
        <div class="tl-track" data-recurso="${esc(rc.id)}" data-fecha="${fecha}">
          ${pasado ? `<div class="tl-past" style="width:${(pasado / JORNADA * 100).toFixed(3)}%"></div>` : ''}
          ${bloques}${pick}
          ${now >= AP && now <= CI ? `<div class="tl-now" style="left:${pct(now)}"></div>` : ''}
        </div></div>`;
    }
    return h + '</div></div>';
  }

  // — Semana: columnas por día y filas por hora —
  const HH = 40; // píxeles por hora
  function vistaSemana(rs, lunes) {
    const alto = JORNADA / 60 * HH;
    const y = m => (m - AP) / 60 * HH;
    const dias = Array.from({ length: 7 }, (_, i) => addDias(lunes, i));
    const sel = seleccionForm();
    const choques = sel ? rs.filter(r => solapa(r, sel)).map(r => r.id) : [];
    const now = ahoraMin();
    const todos = !cal.recurso;
    const nRec = RECURSOS.length;

    let h = `<div class="wk"><div class="wk-grid" style="--hh:${HH}px"><div></div>`;
    h += dias.map((d, i) => `<div class="wk-dh${d === hoy() ? ' today' : ''}${sel && sel.fecha === d ? ' selday' : ''}" data-dia="${d}" title="Ver el día">${DOW[i]}<b>${dateOf(d).getDate()}</b></div>`).join('');
    h += `<div class="wk-times" style="height:${alto}px">`;
    for (let m = Math.ceil(AP / 60) * 60 + 60; m < CI; m += 60) h += `<span style="top:${y(m)}px">${fmtHora(m, true)}</span>`;
    h += `</div>`;

    for (const d of dias) {
      const pasadoH = d < hoy() ? alto : d === hoy() ? Math.min(Math.max(y(now), 0), alto) : 0;
      let col = `<div class="wk-col${d < hoy() ? ' past' : ''}" data-fecha="${d}" style="height:${alto}px">`;
      if (pasadoH) col += `<div class="pastfill" style="height:${pasadoH}px"></div>`;
      if (todos) {
        // mapa de calor: cuántos recursos están ocupados en cada bloque
        let prev = -1;
        for (let m = AP; m < CI; m += STEP) {
          const n = new Set(rs.filter(r => r.fecha === d && toMin(r.inicio) < m + STEP && toMin(r.fin) > m).map(r => r.recurso)).size;
          if (n) {
            const lv = nivel(n / nRec);
            col += `<div class="wk-heat lv${lv}" style="top:${y(m) + 1}px;height:${STEP / 60 * HH - 2}px" title="${fmtHora(m)}: ${n} de ${nRec} ocupados">${n !== prev ? `<span>${n}/${nRec}</span>` : ''}</div>`;
          }
          prev = n;
        }
      } else {
        for (const r of rs.filter(x => x.fecha === d && x.recurso === cal.recurso)) {
          const i = Math.max(toMin(r.inicio), AP), f = Math.min(toMin(r.fin), CI);
          const hgt = (f - i) / 60 * HH - 2;
          col += `<div class="wk-ev${choques.includes(r.id) ? ' sel' : ''}" data-id="${esc(r.id)}" style="top:${y(i) + 1}px;height:${hgt}px" title="${esc(`${fmtRango(r.inicio, r.fin)} · ${r.nombre} · ${r.actividad}`)}">
            <b>${esc(fmtRango(r.inicio, r.fin))}</b>${hgt > 30 ? esc(r.nombre) : ''}</div>`;
        }
      }
      if (sel && sel.fecha === d && (todos || sel.recurso === cal.recurso)) {
        col += `<div class="wk-pick" style="top:${y(toMin(sel.inicio))}px;height:${(toMin(sel.fin) - toMin(sel.inicio)) / 60 * HH}px"></div>`;
      }
      if (d === hoy() && now >= AP && now <= CI) col += `<div class="wk-now" style="top:${y(now)}px"></div>`;
      h += col + '</div>';
    }
    return h + '</div></div>';
  }

  // — Mes —
  function vistaMes(rs, inicio, ids) {
    const mes = dateOf(cal.fecha).getMonth();
    const sel = F.fecha.value;
    let h = `<div class="mo">${DOW.map(d => `<div class="mo-dow">${d}</div>`).join('')}`;
    for (let i = 0; i < 42; i++) {
      const d = addDias(inicio, i), dt = dateOf(d);
      const pasado = d < hoy();
      const frac = ocupacion(rs, d, ids), lv = nivel(frac);
      const del = rs.filter(r => r.fecha === d && ids.includes(r.recurso)).sort((a, b) => a.inicio.localeCompare(b.inicio));
      const chips = del.slice(0, 2).map(r => `<div class="mo-chip" title="${esc(`${fmtRango(r.inicio, r.fin)} · ${R[r.recurso]?.nombre} · ${r.nombre}`)}">${esc(fmtHora(r.inicio, true))} ${esc(cal.recurso ? r.nombre : R[r.recurso]?.nombre)}</div>`).join('');
      const mas = del.length > 2 ? `<div class="mo-more">+${del.length - 2} más</div>` : '';
      const libre = !del.length && !pasado ? `<div class="mo-free">Todo libre</div>` : '';
      h += `<div class="mo-day${dt.getMonth() !== mes ? ' other' : ''}${pasado ? ' past' : ''}${d === hoy() ? ' today' : ''}${d === sel ? ' sel' : ''}" data-dia="${d}"
        title="${esc(cap(fmtFecha(d, true)))}: ${Math.round(frac * 100)}% ocupado">
        <div class="mo-top"><span class="mo-n">${dt.getDate()}</span></div>
        <div class="mo-bar"><i style="width:${pasado ? 0 : Math.max(frac * 100, 0)}%;background:${COLOR_NIVEL[lv]}"></i></div>
        ${chips}${mas}${libre}</div>`;
    }
    return h + '</div>';
  }

  // — Año —
  function vistaAnio(rs, ids) {
    const y = dateOf(cal.fecha).getFullYear();
    let h = '<div class="yr">';
    for (let m = 0; m < 12; m++) {
      const primero = `${y}-${pad(m + 1)}-01`;
      const offset = (dateOf(primero).getDay() + 6) % 7;
      const nd = new Date(y, m + 1, 0).getDate();
      h += `<div class="yr-m"><h4 data-mes="${primero}">${MESES[m]}</h4><div class="yr-g">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span class="h">${x}</span>`).join('')}`;
      h += '<span></span>'.repeat(offset);
      for (let d = 1; d <= nd; d++) {
        const iso = `${y}-${pad(m + 1)}-${pad(d)}`;
        const pasado = iso < hoy();
        const frac = ocupacion(rs, iso, ids);
        h += `<span class="d ${pasado ? 'past' : 'lv' + nivel(frac)}${iso === hoy() ? ' today' : ''}" data-dia="${iso}" title="${esc(cap(fmtFecha(iso)))}: ${Math.round(frac * 100)}% ocupado">${d}</span>`;
      }
      h += '</div></div>';
    }
    return h + '</div>';
  }

  function clicCal(e, rs) {
    const ev = e.target.closest('[data-id]');
    if (ev && !ev.matches('.tl-track')) { const r = rs.find(x => x.id === ev.dataset.id); if (r) mostrarDetalle(r); return; }
    const mesH = e.target.closest('[data-mes]');
    if (mesH) { cal.fecha = mesH.dataset.mes; cal.vista = 'mes'; renderCal(); return; }
    const dia = e.target.closest('[data-dia]');
    if (dia) {
      cal.fecha = dia.dataset.dia;
      cal.vista = 'dia';
      if (dia.dataset.dia >= hoy() && diasEntre(hoy(), dia.dataset.dia) <= MAX_DIAS && F.fecha.value !== dia.dataset.dia) {
        F.fecha.value = dia.dataset.dia;
        actualizarDisponibilidad();
      } else renderCal();
      return;
    }
    const tr = e.target.closest('.tl-track[data-recurso]');
    if (tr) {
      const rect = tr.getBoundingClientRect();
      const m = AP + (e.clientX - rect.left) / rect.width * JORNADA;
      elegirHueco(tr.dataset.recurso, tr.dataset.fecha, Math.floor(m / STEP) * STEP, rs);
      return;
    }
    const col = e.target.closest('.wk-col');
    if (col) {
      const rect = col.getBoundingClientRect();
      const m = AP + (e.clientY - rect.top) / HH * 60;
      elegirHueco(cal.recurso || F.recurso.value || '', col.dataset.fecha, Math.floor(m / STEP) * STEP, rs);
    }
  }

  // =====================================================================
  //  CONSULTAR RESERVAS
  // =====================================================================
  const P = {
    desde: $('#pDesde'), hasta: $('#pHasta'), hIni: $('#pHIni'), hFin: $('#pHFin'), tipo: $('#pTipo'),
    recurso: $('#pRecurso'), estado: $('#pEstado'), minLibre: $('#pMinLibre'), buscar: $('#pBuscar')
  };
  P.hIni.innerHTML = opcionesHora(AP, CI - STEP);
  P.hFin.innerHTML = opcionesHora(AP + STEP, CI);
  P.tipo.innerHTML += TIPOS.map(t => `<option>${esc(t)}</option>`).join('');
  P.recurso.innerHTML += RECURSOS.map(r => `<option value="${esc(r.id)}">${r.icono || ''} ${esc(r.nombre)}</option>`).join('');

  function rangoRapido(k) {
    const h = hoy();
    if (k === 'hoy') return [h, h];
    if (k === 'manana') return [addDias(h, 1), addDias(h, 1)];
    if (k === 'semana') { const l = lunesDe(h); return [l, addDias(l, 6)]; }
    if (k === 'prox7') return [h, addDias(h, 6)];
    return [h, addDias(h, 29)];
  }
  function aplicarRango(k) {
    [P.desde.value, P.hasta.value] = rangoRapido(k);
    $$('.chip[data-rango]').forEach(c => c.classList.toggle('active', c.dataset.rango === k));
  }
  function limpiarFiltros() {
    aplicarRango('semana');
    P.hIni.value = toHHMM(AP); P.hFin.value = toHHMM(CI);
    P.tipo.value = ''; P.recurso.value = ''; P.estado.value = 'todos'; P.minLibre.value = '0'; P.buscar.value = '';
  }
  limpiarFiltros();
  $$('.chip[data-rango]').forEach(c => c.addEventListener('click', () => { aplicarRango(c.dataset.rango); renderPanel(); }));
  $('#pLimpiar').onclick = () => { limpiarFiltros(); renderPanel(); };

  let pTimer;
  Object.values(P).forEach(el => el.addEventListener(el.tagName === 'INPUT' && el.type !== 'date' ? 'input' : 'change', () => {
    if (el === P.desde || el === P.hasta) $$('.chip[data-rango]').forEach(c => c.classList.remove('active'));
    clearTimeout(pTimer);
    pTimer = setTimeout(() => renderPanel().catch(err => toast(err.message, true)), 200);
  }));

  let filasPanel = [];
  async function renderPanel() {
    let desde = P.desde.value || hoy();
    let hasta = P.hasta.value || desde;
    if (hasta < desde) [desde, hasta] = [hasta, desde];
    if (diasEntre(desde, hasta) > 92) { hasta = addDias(desde, 92); P.hasta.value = hasta; toast('El rango máximo es de 93 días.'); }
    const wIni = toMin(P.hIni.value);
    let wFin = toMin(P.hFin.value);
    if (wFin <= wIni) wFin = Math.min(wIni + STEP, CI);
    const recursos = RECURSOS.filter(r => (!P.tipo.value || r.tipo === P.tipo.value) && (!P.recurso.value || r.id === P.recurso.value));
    const q = P.buscar.value.trim().toLowerCase();
    const estado = P.estado.value;
    const minLibre = Number(P.minLibre.value) || 0;

    $('#pTabla').classList.add('loading');
    let rs;
    try { rs = await store.rango(desde, hasta); } finally { $('#pTabla').classList.remove('loading'); }

    const ids = new Set(recursos.map(r => r.id));
    const enVentana = rs.filter(r => ids.has(r.recurso) && toMin(r.inicio) < wFin && toMin(r.fin) > wIni);

    const filas = [];
    if (estado !== 'libre') {
      for (const r of enVentana) {
        const texto = `${r.nombre} ${r.actividad} ${r.descripcion || ''} ${R[r.recurso]?.nombre || ''}`.toLowerCase();
        if (q && !texto.includes(q)) continue;
        filas.push({ tipo: 'reservado', ...r, dur: toMin(r.fin) - toMin(r.inicio) });
      }
    }
    if (estado !== 'reservado') {
      for (let f = desde; f <= hasta; f = addDias(f, 1)) {
        if (f < hoy()) continue;
        for (const rc of recursos) {
          if (q && !rc.nombre.toLowerCase().includes(q) && !rc.tipo.toLowerCase().includes(q)) continue;
          let cursor = f === hoy() ? Math.max(wIni, minInicioHoy()) : wIni;
          const ocup = rs.filter(r => r.recurso === rc.id && r.fecha === f).map(r => [toMin(r.inicio), toMin(r.fin)]).sort((a, b) => a[0] - b[0]);
          const push = (a, b) => { if (b - a >= Math.max(STEP, minLibre)) filas.push({ tipo: 'libre', recurso: rc.id, fecha: f, inicio: toHHMM(a), fin: toHHMM(b), dur: b - a }); };
          for (const [i, e] of ocup) {
            if (e <= cursor) continue;
            if (i >= wFin) break;
            if (i > cursor) push(cursor, Math.min(i, wFin));
            cursor = Math.max(cursor, e);
          }
          if (cursor < wFin) push(cursor, wFin);
        }
      }
    }
    const orden = Object.fromEntries(RECURSOS.map((r, i) => [r.id, i]));
    filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicio.localeCompare(b.inicio) || orden[a.recurso] - orden[b.recurso]);
    filasPanel = filas;

    const dias = diasEntre(desde, hasta) + 1;
    const capacidad = dias * recursos.length * (wFin - wIni);
    const minRes = enVentana.reduce((s, r) => s + Math.min(toMin(r.fin), wFin) - Math.max(toMin(r.inicio), wIni), 0);
    const porRecurso = {};
    enVentana.forEach(r => { porRecurso[r.recurso] = (porRecurso[r.recurso] || 0) + toMin(r.fin) - toMin(r.inicio); });
    const top = Object.entries(porRecurso).sort((a, b) => b[1] - a[1])[0];
    const ocup = capacidad ? Math.round(minRes / capacidad * 100) : 0;
    const now = ahoraMin();
    const libresAhora = recursos.filter(rc => now >= AP && now < CI &&
      !rs.some(r => r.recurso === rc.id && r.fecha === hoy() && toMin(r.inicio) <= now && now < toMin(r.fin))).length;
    $('#pStats').innerHTML = `
      <div class="stat"><div class="v">${enVentana.length}</div><div class="l">Reservas en el periodo</div></div>
      <div class="stat"><div class="v">${minRes ? fmtDur(minRes) : '0 h'}</div><div class="l">Tiempo reservado</div></div>
      <div class="stat"><div class="v">${ocup}%</div><div class="l">Ocupación · ${dias} día${dias > 1 ? 's' : ''}</div><div class="bar"><i style="width:${ocup}%"></i></div></div>
      <div class="stat"><div class="v" title="${top ? esc(R[top[0]].nombre) : ''}">${top ? esc(R[top[0]].nombre) : '—'}</div><div class="l">Más reservado${top ? ` · ${fmtDur(top[1])}` : ''}</div></div>
      <div class="stat"><div class="v">${libresAhora}/${recursos.length}</div><div class="l">Libres en este momento</div></div>`;

    const ahoraF = hoy();
    $('#pTabla tbody').innerHTML = filas.map((r, idx) => {
      const rc = R[r.recurso];
      const res = r.tipo === 'reservado';
      const terminado = r.fecha < ahoraF || (r.fecha === ahoraF && toMin(r.fin) <= now);
      const estadoHTML = res ? `<span class="pill busy"><span class="dot red"></span>Reservado</span>` : `<span class="pill free"><span class="dot green"></span>Libre</span>`;
      const accion = res ? `<button class="btn sm" data-ver="${idx}">Ver${terminado ? '' : ' / cancelar'}</button>` : `<button class="btn sm primary" data-reservar="${idx}">Reservar</button>`;
      return `<tr class="${res ? '' : 'free-row'}">
        <td class="c-estado">${estadoHTML}<span class="desc mobile-only">${fmtDur(r.dur)}</span></td>
        <td class="nowrap" data-label="Fecha">${esc(cap(fmtFecha(r.fecha)))}</td>
        <td class="nowrap" data-label="Recurso">${rc?.icono || ''} ${esc(rc?.nombre || r.recurso)}</td>
        <td class="nowrap" data-label="Horario"><b>${esc(fmtRango(r.inicio, r.fin))}</b></td>
        <td class="nowrap c-dur" data-label="Duración">${fmtDur(r.dur)}</td>
        <td data-label="Responsable" class="${res ? '' : 'c-vacio'}">${res ? esc(r.nombre) : '<span class="muted">—</span>'}</td>
        <td data-label="Actividad" class="${res ? '' : 'c-vacio'}">${res ? `<div>${esc(r.actividad)}${r.descripcion ? `<div class="desc">${esc(r.descripcion)}</div>` : ''}</div>` : '<span class="muted">Disponible</span>'}</td>
        <td class="c-accion">${accion}</td></tr>`;
    }).join('');
    $('#pVacio').hidden = filas.length > 0;
  }

  $('#pTabla').addEventListener('click', e => {
    const v = e.target.closest('[data-ver]');
    if (v) { mostrarDetalle(filasPanel[+v.dataset.ver]); return; }
    const rsv = e.target.closest('[data-reservar]');
    if (rsv) {
      const f = filasPanel[+rsv.dataset.reservar];
      precargar(f.recurso, f.fecha, f.inicio, toHHMM(Math.min(toMin(f.inicio) + 60, toMin(f.fin))));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  $('#pExport').addEventListener('click', () => {
    if (!filasPanel.length) { toast('No hay filas para exportar.'); return; }
    const cols = ['Estado', 'Fecha', 'Recurso', 'Tipo', 'Inicio', 'Fin', 'Duración (min)', 'Responsable', 'Actividad', 'Descripción'];
    const q = v => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const lineas = [cols.map(q).join(';')].concat(filasPanel.map(r => [
      r.tipo === 'reservado' ? 'Reservado' : 'Libre', r.fecha, R[r.recurso]?.nombre, R[r.recurso]?.tipo,
      fmtHora(r.inicio), fmtHora(r.fin), r.dur, r.nombre || '', r.actividad || '', r.descripcion || ''
    ].map(q).join(';')));
    const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `reservas_${P.desde.value}_a_${P.hasta.value}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // ---------- arranque ----------
  async function refrescarTodo() { await Promise.all([renderAhora(), refrescarTab()]); }

  $('#labName').textContent = CFG.NOMBRE_LAB;
  $('#inst').textContent = `${INST} · ${FAC}`;
  $('#ubicacion').textContent = UBIC;
  $('#footInst').textContent = INST;
  $('#footLab').textContent = `${FAC} · ${CFG.NOMBRE_LAB} · ${UBIC}`;
  if (CFG.LOGO) $('#logo').src = CFG.LOGO;
  document.title = `Reservas · ${CFG.NOMBRE_LAB} · ${UBIC}`;
  const badge = $('#modeBadge');
  if (DEMO) {
    badge.className = 'badge demo';
    badge.textContent = 'Modo demostración';
    badge.title = 'Las reservas se guardan solo en este navegador. Configura API_URL en config.js (ver README).';
  } else {
    badge.className = 'badge live';
    badge.textContent = '● Conectado';
  }

  refrescarTodo();
  setInterval(() => {
    if (!$('#modal').hidden) return;
    store.limpiar();
    refrescarTodo();
  }, 60000);
})();
