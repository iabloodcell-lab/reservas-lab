/* =========================================================================
   App de reservas del laboratorio
   - Modo conectado: usa la App web de Google Apps Script (Google Sheets).
   - Modo demostración: si API_URL está vacía, guarda en este navegador.
   ========================================================================= */
(() => {
  'use strict';

  const CFG = window.APP_CONFIG;
  const RECURSOS = CFG.RECURSOS;
  const R = Object.fromEntries(RECURSOS.map(r => [r.id, r]));
  const TIPOS = [...new Set(RECURSOS.map(r => r.tipo))];

  // ---------- utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const toHHMM = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const fechaISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hoy = () => fechaISO(new Date());
  const ahoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const addDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return fechaISO(d); };
  const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  const fmtFecha = (iso, largo) => new Date(iso + 'T12:00:00').toLocaleDateString('es-CO',
    largo ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtDur = min => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  const AP = toMin(CFG.HORA_APERTURA);
  const CI = toMin(CFG.HORA_CIERRE);
  const STEP = CFG.INTERVALO_MIN || 30;
  const MAX_DIAS = CFG.MAX_DIAS_ANTICIPACION || 90;

  const solapa = (a, b) => a.recurso === b.recurso && a.fecha === b.fecha &&
    toMin(a.inicio) < toMin(b.fin) && toMin(a.fin) > toMin(b.inicio);

  // Primer bloque que aún no ha terminado hoy
  const minInicioHoy = () => Math.floor(ahoraMin() / STEP) * STEP;

  /** Valida horario (usado por el formulario y por el modo demo). */
  function validarHorario(r) {
    const e = [];
    if (!R[r.recurso]) e.push('Selecciona un equipo o espacio.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha || '')) { e.push('Selecciona una fecha.'); return e; }
    if (!r.inicio || !r.fin) { e.push('Selecciona el horario.'); return e; }
    const i = toMin(r.inicio), f = toMin(r.fin);
    if (f <= i) e.push('La hora final debe ser posterior a la inicial.');
    if (i < AP || f > CI) e.push(`El horario permitido es de ${CFG.HORA_APERTURA} a ${CFG.HORA_CIERRE}.`);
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
  const remoteApi = {
    async list(desde, hasta) {
      const u = new URL(CFG.API_URL);
      u.searchParams.set('action', 'list');
      u.searchParams.set('desde', desde);
      u.searchParams.set('hasta', hasta);
      const r = await fetch(u.toString());
      return unwrap(await r.json());
    },
    create: reserva => post({ action: 'create', reserva }),
    cancel: (id, codigo) => post({ action: 'cancel', id, codigo })
  };
  async function post(obj) {
    // text/plain evita la verificación CORS previa que Apps Script no soporta
    const r = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(obj)
    });
    return unwrap(await r.json());
  }
  function unwrap(j) {
    if (!j || !j.ok) throw new Error((j && j.error) || 'Error del servidor');
    return j.data;
  }

  const DEMO_KEY = 'reservas-lab-demo-v1';
  const publico = r => ({
    id: r.id, recurso: r.recurso, fecha: r.fecha, inicio: r.inicio, fin: r.fin,
    nombre: r.nombre, actividad: r.actividad, descripcion: r.descripcion
  });
  const nuevoCodigo = () => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  };
  const localApi = {
    _all() { try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || []; } catch { return []; } },
    _save(a) { try { localStorage.setItem(DEMO_KEY, JSON.stringify(a)); } catch { /* sin almacenamiento */ } },
    async list(desde, hasta) {
      return this._all().filter(r => r.estado === 'activa' && r.fecha >= desde && r.fecha <= hasta).map(publico);
    },
    async create(d) {
      const errs = [...validarHorario(d), ...validarDatos(d)];
      if (errs.length) throw new Error(errs.join(' '));
      const all = this._all();
      const c = all.find(x => x.estado === 'activa' && solapa(x, d));
      if (c) throw new Error(`${R[c.recurso].nombre} ya está reservado de ${c.inicio} a ${c.fin} por ${c.nombre}.`);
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
    dia(f, forzar) { return this.rango(f, f, forzar); },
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
    toastTimer = setTimeout(() => (t.hidden = true), err ? 6000 : 3500);
  }
  function modal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; }
  function cerrarModal() { $('#modal').hidden = true; }
  $('#modal').addEventListener('click', e => {
    if (e.target.id === 'modal' || e.target.closest('[data-close]')) cerrarModal();
  });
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
    const fn = { reservar: actualizarDisponibilidad, agenda: renderAgenda, panel: renderPanel }[tabActual];
    return fn().catch(err => toast('No se pudieron cargar las reservas: ' + err.message, true));
  }

  const opcionesHora = (desde, hasta) => {
    const o = [];
    for (let m = desde; m <= hasta; m += STEP) o.push(`<option value="${toHHMM(m)}">${toHHMM(m)}</option>`);
    return o.join('');
  };

  // ---------- línea de tiempo (reutilizable) ----------
  function timelineHTML(fecha, reservas, recursos, opts = {}) {
    const total = CI - AP;
    const pct = m => ((m - AP) / total * 100).toFixed(3) + '%';
    const horas = [];
    for (let m = Math.ceil(AP / 60) * 60; m <= CI; m += 60) horas.push(m);
    const esHoy = fecha === hoy();
    const pasado = fecha < hoy() ? total : esHoy ? Math.min(Math.max(ahoraMin() - AP, 0), total) : 0;
    const now = esHoy ? ahoraMin() : -1;

    let h = `<div class="tl" style="--hours:${total / 60}"><div class="tl-inner">`;
    h += `<div class="tl-row tl-head"><div class="tl-label"></div><div class="tl-track">${horas.map(m => `<span class="tl-hour" style="left:${pct(m)}">${toHHMM(m)}</span>`).join('')}</div></div>`;
    for (const rc of recursos) {
      const rs = reservas.filter(r => r.recurso === rc.id && r.fecha === fecha).sort((a, b) => a.inicio.localeCompare(b.inicio));
      const ocupadoAhora = esHoy && rs.some(r => toMin(r.inicio) <= now && now < toMin(r.fin));
      const luz = !esHoy || now < AP || now >= CI ? '' : `<span class="dot ${ocupadoAhora ? 'red' : 'green'}" title="${ocupadoAhora ? 'Ocupado ahora' : 'Libre ahora'}"></span>`;
      const bloques = rs.map(r => {
        const i = Math.max(toMin(r.inicio), AP), f = Math.min(toMin(r.fin), CI);
        const tip = `${r.inicio}–${r.fin} · ${r.nombre} · ${r.actividad}`;
        const sel = opts.resaltar && opts.resaltar.includes(r.id) ? ' sel' : '';
        return `<div class="tl-block${sel}" data-id="${esc(r.id)}" style="left:${pct(i)};width:calc(${pct(f)} - ${pct(i)})" title="${esc(tip)}">${esc(r.inicio)}–${esc(r.fin)} · ${esc(r.nombre)}</div>`;
      }).join('');
      const pick = opts.pick && opts.pick.recurso === rc.id
        ? `<div class="tl-pick" style="left:${pct(toMin(opts.pick.inicio))};width:calc(${pct(toMin(opts.pick.fin))} - ${pct(toMin(opts.pick.inicio))})"></div>` : '';
      h += `<div class="tl-row">
        <div class="tl-label">${luz}<span>${rc.icono || ''} ${esc(rc.nombre)}</span></div>
        <div class="tl-track" data-recurso="${esc(rc.id)}" data-fecha="${fecha}">
          ${pasado ? `<div class="tl-past" style="width:${(pasado / total * 100).toFixed(3)}%"></div>` : ''}
          ${bloques}${pick}
          ${now >= AP && now <= CI ? `<div class="tl-now" style="left:${pct(now)}" title="Ahora"></div>` : ''}
        </div></div>`;
    }
    return h + '</div></div>';
  }

  /** Clics en la línea de tiempo: bloque rojo = detalle; zona verde = reservar. */
  function activarTimeline(cont, reservas) {
    cont.onclick = e => {
      const blk = e.target.closest('.tl-block');
      if (blk) { const r = reservas.find(x => x.id === blk.dataset.id); if (r) mostrarDetalle(r); return; }
      const tr = e.target.closest('.tl-track[data-recurso]');
      if (!tr) return;
      const rect = tr.getBoundingClientRect();
      const m = AP + (e.clientX - rect.left) / rect.width * (CI - AP);
      let ini = Math.floor(m / STEP) * STEP;
      const fecha = tr.dataset.fecha;
      if (fecha < hoy() || (fecha === hoy() && ini < minInicioHoy())) { toast('Ese horario ya pasó.', true); return; }
      // ajusta el fin al siguiente bloque ocupado o a +1 h
      const sig = reservas.filter(r => r.recurso === tr.dataset.recurso && r.fecha === fecha && toMin(r.inicio) > ini)
        .map(r => toMin(r.inicio)).sort((a, b) => a - b)[0];
      const fin = Math.min(ini + 60, CI, sig ?? CI);
      if (fin <= ini) return;
      precargar(tr.dataset.recurso, fecha, toHHMM(ini), toHHMM(fin));
    };
  }

  // ---------- detalle y cancelación ----------
  function mostrarDetalle(r) {
    const rc = R[r.recurso] || { nombre: r.recurso };
    const terminada = r.fecha < hoy() || (r.fecha === hoy() && toMin(r.fin) <= ahoraMin());
    modal(`
      <h2>${rc.icono || ''} ${esc(rc.nombre)}</h2>
      <dl>
        <dt>Fecha</dt><dd>${esc(cap(fmtFecha(r.fecha, true)))}</dd>
        <dt>Horario</dt><dd>${esc(r.inicio)} – ${esc(r.fin)} (${fmtDur(toMin(r.fin) - toMin(r.inicio))})</dd>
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
      <p class="muted">${esc(R[r.recurso]?.nombre || r.recurso)} · ${esc(fmtFecha(r.fecha))} · ${esc(r.inicio)}–${esc(r.fin)}</p>
      <label>Código de cancelación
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
      ' · ' + d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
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
        // encadena reservas consecutivas para saber hasta cuándo sigue ocupado
        let hasta = toMin(actual.fin);
        for (const r of delDia) if (toMin(r.inicio) === hasta) hasta = toMin(r.fin);
        color = 'red'; txt = `Ocupado hasta ${toHHMM(hasta)} · ${actual.nombre}`;
      } else {
        const prox = delDia.find(r => toMin(r.inicio) > now);
        color = 'green'; txt = prox ? `Libre hasta ${prox.inicio}` : 'Libre el resto del día';
      }
      return `<div class="now-item" data-id="${rc.id}" title="${esc(txt)}">
        <span class="dot ${color}"></span>
        <div><div class="name">${rc.icono || ''} ${esc(rc.nombre)}</div><div class="st">${esc(txt)}</div></div></div>`;
    }).join('');
  }
  $('#nowStrip').addEventListener('click', e => {
    const it = e.target.closest('.now-item');
    if (!it) return;
    $('#fRecurso').value = it.dataset.id;
    irATab('reservar');
  });

  // ---------- Nueva reserva ----------
  const F = {
    recurso: $('#fRecurso'), fecha: $('#fFecha'), inicio: $('#fInicio'), fin: $('#fFin'),
    nombre: $('#fNombre'), correo: $('#fCorreo'), actividad: $('#fActividad'), desc: $('#fDesc')
  };
  F.recurso.innerHTML = `<option value="">— Selecciona —</option>` +
    TIPOS.map(t => `<optgroup label="${esc(t)}">${RECURSOS.filter(r => r.tipo === t).map(r => `<option value="${esc(r.id)}">${esc(r.nombre)}</option>`).join('')}</optgroup>`).join('');
  F.actividad.innerHTML = `<option value="">— Selecciona —</option>` + CFG.ACTIVIDADES.map(a => `<option>${esc(a)}</option>`).join('');
  F.inicio.innerHTML = opcionesHora(AP, CI - STEP);
  F.fin.innerHTML = opcionesHora(AP + STEP, CI);
  F.fecha.min = hoy();
  F.fecha.max = addDias(hoy(), MAX_DIAS);

  function horarioPorDefecto() {
    let f = hoy(), i = Math.max(AP, Math.ceil(ahoraMin() / STEP) * STEP);
    if (i + STEP > CI) { f = addDias(hoy(), 1); i = Math.max(AP, 8 * 60); }
    F.fecha.value = f;
    F.inicio.value = toHHMM(i);
    F.fin.value = toHHMM(Math.min(i + 60, CI));
  }
  horarioPorDefecto();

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
  [F.recurso, F.fecha, F.inicio, F.fin].forEach(el => el.addEventListener('change', () => actualizarDisponibilidad()));
  [F.nombre, F.correo, F.actividad].forEach(el => el.addEventListener('input', actualizarBoton));
  F.actividad.addEventListener('change', actualizarBoton);

  let dispoEstado = 'gris';
  let reqId = 0;

  function semaforoHTML(estado, titulo, texto) {
    const cls = estado === 'verde' ? 'ok' : estado === 'rojo' ? 'busy' : '';
    return `<div class="lights"><span class="lamp red ${estado === 'rojo' ? 'on' : ''}"></span><span class="lamp green ${estado === 'verde' ? 'on' : ''}"></span></div>
      <div><strong>${esc(titulo)}</strong><p>${texto}</p></div>`;
  }
  function pintarSemaforo(estado, titulo, texto) {
    const s = $('#semaforo');
    s.className = 'semaforo ' + (estado === 'verde' ? 'ok' : estado === 'rojo' ? 'busy' : '');
    s.innerHTML = semaforoHTML(estado, titulo, texto);
  }

  function actualizarBoton() {
    const faltan = validarDatos(leerForm());
    const btn = $('#btnReservar');
    btn.disabled = dispoEstado !== 'verde' || faltan.length > 0;
    $('#formHint').textContent = dispoEstado === 'rojo' ? 'No se puede reservar: el recurso está ocupado en ese horario.'
      : dispoEstado !== 'verde' ? '' : faltan.length ? faltan[0] : 'Todo listo. El horario está libre.';
  }

  async function actualizarDisponibilidad() {
    const d = leerForm();
    const id = ++reqId;
    const errHorario = validarHorario({ ...d, recurso: d.recurso || RECURSOS[0].id });
    let reservas = [];
    if (/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) {
      $('#dispoList').classList.add('loading');
      try { reservas = await store.dia(d.fecha); }
      catch (err) { pintarSemaforo('gris', 'Sin conexión', esc(err.message)); dispoEstado = 'gris'; actualizarBoton(); return; }
      finally { if (id === reqId) $('#dispoList').classList.remove('loading'); }
    }
    if (id !== reqId) return; // llegó una consulta más reciente

    // lista de todos los recursos para ese horario
    $('#dispoList').innerHTML = RECURSOS.map(rc => {
      const choques = errHorario.length ? [] : reservas.filter(r => solapa(r, { ...d, recurso: rc.id }));
      const color = errHorario.length ? 'gray' : choques.length ? 'red' : 'green';
      const tx = errHorario.length ? '—' : choques.length
        ? choques.map(c => esc(`Ocupado ${c.inicio}–${c.fin} · ${c.nombre}`)).join('<br>') : 'Disponible';
      return `<li data-id="${rc.id}" class="${rc.id === d.recurso ? 'sel' : ''}">
        <span class="dot ${color}"></span><span class="nm">${rc.icono || ''} ${esc(rc.nombre)}</span><span class="tx">${tx}</span></li>`;
    }).join('');

    // semáforo del recurso elegido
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
          choques.map(c => `Reservado de <b>${esc(c.inicio)}</b> a <b>${esc(c.fin)}</b> por ${esc(c.nombre)} (${esc(c.actividad)})`).join('<br>') +
          '<br>Elige otro horario o revisa los recursos libres a la derecha.');
      } else {
        dispoEstado = 'verde';
        pintarSemaforo('verde', `Disponible · ${R[d.recurso].nombre}`,
          `${esc(cap(fmtFecha(d.fecha, true)))}, de ${esc(d.inicio)} a ${esc(d.fin)} (${fmtDur(toMin(d.fin) - toMin(d.inicio))}).`);
      }
    }
    actualizarBoton();

    // agenda del día del recurso elegido (o de todos)
    const lista = d.recurso ? [R[d.recurso]] : RECURSOS;
    $('#dayTitle').textContent = /^\d{4}-\d{2}-\d{2}$/.test(d.fecha) ? `Agenda · ${cap(fmtFecha(d.fecha, true))}` : '';
    const cont = $('#miniDay');
    const choquesIds = reservas.filter(r => d.recurso && solapa(r, d)).map(r => r.id);
    cont.innerHTML = d.fecha ? timelineHTML(d.fecha, reservas, lista,
      { pick: !errHorario.length && d.recurso ? d : null, resaltar: choquesIds }) : '';
    activarTimeline(cont, reservas);
  }

  $('#dispoList').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    F.recurso.value = li.dataset.id;
    actualizarDisponibilidad();
  });

  function precargar(recurso, fecha, inicio, fin) {
    F.recurso.value = recurso;
    F.fecha.value = fecha;
    F.inicio.value = inicio;
    F.fin.value = fin;
    irATab('reservar');
    window.scrollTo({ top: $('#form').offsetTop - 10, behavior: 'smooth' });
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
          <dt>Horario</dt><dd>${esc(d.inicio)} – ${esc(d.fin)}</dd>
          <dt>Actividad</dt><dd>${esc(d.actividad)}</dd>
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

  // ---------- Agenda ----------
  const agFecha = $('#agFecha');
  agFecha.value = hoy();
  agFecha.addEventListener('change', () => renderAgenda());
  $('#agPrev').onclick = () => { agFecha.value = addDias(agFecha.value || hoy(), -1); renderAgenda(); };
  $('#agNext').onclick = () => { agFecha.value = addDias(agFecha.value || hoy(), 1); renderAgenda(); };
  $('#agHoy').onclick = () => { agFecha.value = hoy(); renderAgenda(); };

  async function renderAgenda() {
    const f = agFecha.value || hoy();
    $('#agTitulo').textContent = cap(fmtFecha(f, true));
    const cont = $('#agenda');
    cont.classList.add('loading');
    try {
      const rs = await store.dia(f);
      cont.innerHTML = timelineHTML(f, rs, RECURSOS);
      activarTimeline(cont, rs);
    } finally { cont.classList.remove('loading'); }
  }

  // ---------- Panel ----------
  const P = {
    desde: $('#pDesde'), hasta: $('#pHasta'), hIni: $('#pHIni'), hFin: $('#pHFin'), tipo: $('#pTipo'),
    recurso: $('#pRecurso'), estado: $('#pEstado'), minLibre: $('#pMinLibre'), buscar: $('#pBuscar')
  };
  P.hIni.innerHTML = opcionesHora(AP, CI - STEP);
  P.hFin.innerHTML = opcionesHora(AP + STEP, CI);
  P.hIni.value = toHHMM(AP);
  P.hFin.value = toHHMM(CI);
  P.tipo.innerHTML += TIPOS.map(t => `<option>${esc(t)}</option>`).join('');
  P.recurso.innerHTML += RECURSOS.map(r => `<option value="${esc(r.id)}">${esc(r.nombre)}</option>`).join('');
  P.desde.value = hoy();
  P.hasta.value = addDias(hoy(), 6);

  let pTimer;
  Object.values(P).forEach(el => el.addEventListener(el.tagName === 'INPUT' && el.type !== 'date' ? 'input' : 'change', () => {
    clearTimeout(pTimer);
    pTimer = setTimeout(() => renderPanel().catch(err => toast(err.message, true)), 200);
  }));
  $('#pSemana').onclick = () => {
    const d = new Date(); const dow = (d.getDay() + 6) % 7; // lunes = 0
    P.desde.value = addDias(hoy(), -dow); P.hasta.value = addDias(P.desde.value, 6); renderPanel();
  };
  $('#pMes').onclick = () => { P.desde.value = hoy(); P.hasta.value = addDias(hoy(), 29); renderPanel(); };

  let filasPanel = [];

  async function renderPanel() {
    let desde = P.desde.value || hoy();
    let hasta = P.hasta.value || desde;
    if (hasta < desde) [desde, hasta] = [hasta, desde];
    if (diasEntre(desde, hasta) > 92) { hasta = addDias(desde, 92); P.hasta.value = hasta; toast('El rango máximo es de 93 días.'); }
    let wIni = toMin(P.hIni.value), wFin = toMin(P.hFin.value);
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

    // filas reservadas
    const filas = [];
    if (estado !== 'libre') {
      for (const r of enVentana) {
        const texto = `${r.nombre} ${r.actividad} ${r.descripcion || ''} ${R[r.recurso]?.nombre || ''}`.toLowerCase();
        if (q && !texto.includes(q)) continue;
        filas.push({ tipo: 'reservado', ...r, dur: toMin(r.fin) - toMin(r.inicio) });
      }
    }
    // filas libres: huecos entre reservas dentro de la franja, desde ahora en adelante
    if (estado !== 'reservado') {
      for (let f = desde; f <= hasta; f = addDias(f, 1)) {
        if (f < hoy()) continue;
        for (const rc of recursos) {
          if (q && !rc.nombre.toLowerCase().includes(q) && !rc.tipo.toLowerCase().includes(q)) continue;
          let cursor = f === hoy() ? Math.max(wIni, minInicioHoy()) : wIni;
          const ocup = rs.filter(r => r.recurso === rc.id && r.fecha === f)
            .map(r => [toMin(r.inicio), toMin(r.fin)]).sort((a, b) => a[0] - b[0]);
          const push = (a, b) => {
            if (b - a >= Math.max(STEP, minLibre)) filas.push({ tipo: 'libre', recurso: rc.id, fecha: f, inicio: toHHMM(a), fin: toHHMM(b), dur: b - a });
          };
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

    // estadísticas (sobre la franja y recursos filtrados, sin texto de búsqueda)
    const dias = diasEntre(desde, hasta) + 1;
    const capacidad = dias * recursos.length * (wFin - wIni);
    const minRes = enVentana.reduce((s, r) => s + Math.min(toMin(r.fin), wFin) - Math.max(toMin(r.inicio), wIni), 0);
    const porRecurso = {};
    enVentana.forEach(r => { porRecurso[r.recurso] = (porRecurso[r.recurso] || 0) + toMin(r.fin) - toMin(r.inicio); });
    const top = Object.entries(porRecurso).sort((a, b) => b[1] - a[1])[0];
    const ocup = capacidad ? Math.round(minRes / capacidad * 100) : 0;
    const libresHoy = recursos.filter(rc => {
      const now = ahoraMin();
      return now >= AP && now < CI && !rs.some(r => r.recurso === rc.id && r.fecha === hoy() && toMin(r.inicio) <= now && now < toMin(r.fin));
    }).length;
    $('#pStats').innerHTML = `
      <div class="stat"><div class="v">${enVentana.length}</div><div class="l">Reservas en el periodo</div></div>
      <div class="stat"><div class="v">${fmtDur(minRes) || '0 h'}</div><div class="l">Tiempo reservado</div></div>
      <div class="stat"><div class="v">${ocup}%</div><div class="l">Ocupación (${dias} día${dias > 1 ? 's' : ''} · ${recursos.length} recurso${recursos.length !== 1 ? 's' : ''})</div><div class="bar"><i style="width:${ocup}%"></i></div></div>
      <div class="stat"><div class="v">${top ? esc(R[top[0]].nombre) : '—'}</div><div class="l">Recurso más reservado${top ? ` · ${fmtDur(top[1])}` : ''}</div></div>
      <div class="stat"><div class="v">${libresHoy}/${recursos.length}</div><div class="l">Libres en este momento</div></div>`;

    const ahoraF = hoy(), ahoraM = ahoraMin();
    $('#pTabla tbody').innerHTML = filas.map((r, idx) => {
      const rc = R[r.recurso];
      const terminado = r.fecha < ahoraF || (r.fecha === ahoraF && toMin(r.fin) <= ahoraM);
      const estadoHTML = r.tipo === 'reservado'
        ? `<span class="pill busy"><span class="dot red"></span>Reservado</span>`
        : `<span class="pill free"><span class="dot green"></span>Libre</span>`;
      const accion = r.tipo === 'reservado'
        ? `<button class="btn sm" data-ver="${idx}">Ver${terminado ? '' : ' / cancelar'}</button>`
        : `<button class="btn sm primary" data-reservar="${idx}">Reservar</button>`;
      return `<tr>
        <td>${estadoHTML}</td>
        <td class="nowrap">${esc(cap(fmtFecha(r.fecha)))}</td>
        <td class="nowrap">${rc?.icono || ''} ${esc(rc?.nombre || r.recurso)}</td>
        <td class="nowrap">${esc(r.inicio)} – ${esc(r.fin)}</td>
        <td class="nowrap">${fmtDur(r.dur)}</td>
        <td>${r.tipo === 'reservado' ? esc(r.nombre) : '<span class="muted">—</span>'}</td>
        <td>${r.tipo === 'reservado' ? `${esc(r.actividad)}${r.descripcion ? `<div class="desc">${esc(r.descripcion)}</div>` : ''}` : '<span class="muted">Disponible</span>'}</td>
        <td>${accion}</td></tr>`;
    }).join('');
    $('#pVacio').hidden = filas.length > 0;
  }

  $('#pTabla').addEventListener('click', e => {
    const v = e.target.closest('[data-ver]');
    if (v) { mostrarDetalle(filasPanel[+v.dataset.ver]); return; }
    const rsv = e.target.closest('[data-reservar]');
    if (rsv) {
      const f = filasPanel[+rsv.dataset.reservar];
      const fin = Math.min(toMin(f.inicio) + 60, toMin(f.fin));
      precargar(f.recurso, f.fecha, f.inicio, toHHMM(fin));
    }
  });

  $('#pExport').addEventListener('click', () => {
    if (!filasPanel.length) { toast('No hay filas para exportar.'); return; }
    const cols = ['Estado', 'Fecha', 'Recurso', 'Tipo', 'Inicio', 'Fin', 'Duración (min)', 'Responsable', 'Actividad', 'Descripción'];
    const q = v => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmulas al abrir en Excel
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const lineas = [cols.map(q).join(';')].concat(filasPanel.map(r => [
      r.tipo === 'reservado' ? 'Reservado' : 'Libre', r.fecha, R[r.recurso]?.nombre, R[r.recurso]?.tipo,
      r.inicio, r.fin, r.dur, r.nombre || '', r.actividad || '', r.descripcion || ''
    ].map(q).join(';')));
    const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `reservas_${P.desde.value}_a_${P.hasta.value}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // ---------- arranque ----------
  async function refrescarTodo() {
    await Promise.all([renderAhora(), refrescarTab()]);
  }

  $('#labName').textContent = 'Reservas · ' + CFG.NOMBRE_LAB;
  $('#footLab').textContent = CFG.NOMBRE_LAB;
  document.title = 'Reservas · ' + CFG.NOMBRE_LAB;
  const badge = $('#modeBadge');
  if (DEMO) {
    badge.className = 'badge demo';
    badge.textContent = 'Modo demostración · datos solo en este navegador';
    badge.title = 'Configura API_URL en config.js para compartir las reservas (ver README).';
  } else {
    badge.className = 'badge live';
    badge.textContent = '● Conectado';
  }

  refrescarTodo();
  // refresco automático cada minuto (semáforos, "ahora", reservas de otras personas)
  setInterval(() => {
    if (!$('#modal').hidden) return;
    store.limpiar();
    refrescarTodo();
  }, 60000);
})();
