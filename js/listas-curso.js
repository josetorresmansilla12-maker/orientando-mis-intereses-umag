// =====================================================================
// Listas de curso: traspaso rápido (solo con el teclado) de las listas de los colegios.
// Módulo aparte de los tests: se muestra al elegir «Listas de curso» arriba.
// Guardado propio en este navegador (localStorage). Descarga en Excel y en PDF.
//
// Teclado: Tab pasa al campo siguiente · Enter agrega al alumno, limpia y vuelve al
// primer campo · Esc limpia la fila (o cancela la edición).
//
// El formato de salida está aislado en filasDeSalida() / descargarExcel() / descargarPdf()
// para ajustarlo fácil cuando llegue el formato definitivo.
// =====================================================================
(function (global) {
  "use strict";

  const CLAVE = "umag_listas_curso_v1";
  const CLAVE_MODULO = "orientando_intereses_modulo_activo"; // la misma que usa Ensayos PAES

  // campos posibles de cada alumno, en el orden en que se muestran y se descargan
  const CAMPOS = [
    { id: "nombre", titulo: "Nombre y apellido", placeholder: "Ej: Ana Pérez Soto", ancho: 34 },
    { id: "rut", titulo: "RUT", placeholder: "Ej: 12345678-9", ancho: 15 },
    { id: "correo", titulo: "Correo", placeholder: "Ej: ana@correo.cl", ancho: 30 },
    { id: "telefono", titulo: "Teléfono", placeholder: "Ej: 912345678", ancho: 16 },
  ];
  const CURSOS_SUGERIDOS = ["7° Básico", "8° Básico", "1° Medio", "2° Medio", "3° Medio", "4° Medio"];

  const L = () => global.PaesLogica || null;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nuevoId = () => "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const toast = (m) => typeof mostrarToast === "function" && mostrarToast(m);

  const est = {
    activo: false,
    datos: { listas: [], actual: null },
    editando: null, // id del alumno que se está editando en la fila de ingreso
    pendiente: null, // aviso que espera un segundo Enter: { firma, texto }
    deshacer: [], // copias de los alumnos de la lista antes de cada cambio (por sesión)
  };
  let raiz = null;

  // ------------------------------------------------------------ guardado

  function cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE) || "null");
      if (d && Array.isArray(d.listas)) est.datos = d;
    } catch (e) {
      console.error("No se pudieron leer las listas de curso guardadas.", e);
    }
  }
  function guardar() {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(est.datos));
    } catch (e) {
      console.error(e);
      toast("⚠ No se pudo guardar: el espacio del navegador está lleno. Descarga la lista en Excel.");
    }
    pintarConteo();
  }

  const listaActual = () => est.datos.listas.find((l) => l.id === est.datos.actual) || null;

  function crearLista(base) {
    const l = {
      id: nuevoId(),
      colegio: base ? base.colegio : "",
      curso: base ? base.curso : "",
      letra: "",
      anio: String(new Date().getFullYear()),
      campos: base ? Object.assign({}, base.campos) : { nombre: true, rut: true, correo: false, telefono: false },
      alumnos: [],
      creada: new Date().toISOString(),
      actualizada: new Date().toISOString(),
    };
    est.datos.listas.push(l);
    est.datos.actual = l.id;
    est.editando = null;
    est.pendiente = null;
    est.deshacer = [];
    guardar();
    return l;
  }

  const camposActivos = (l) => CAMPOS.filter((c) => l.campos[c.id]);

  // ------------------------------------------------------------ limpieza de lo escrito

  function limpiarNombre(t) {
    const s = String(t || "").replace(/\s+/g, " ").trim();
    if (!s) return "";
    // escrito todo en mayúsculas o todo en minúsculas: queda «Nombre Apellido»
    const todoIgual = s === s.toUpperCase() || s === s.toLowerCase();
    return todoIgual && L() ? L().tituloNombre(s) : s;
  }
  function leerRut(t) {
    const s = String(t || "").trim();
    if (!s) return { texto: "", valido: true, vacio: true };
    if (!L()) return { texto: s, valido: true };
    const r = L().leerRut(s);
    return { texto: r.vacio ? s : L().formatearRutPaes(r.rut), valido: r.valido, vacio: r.vacio };
  }
  function limpiarCorreo(t) {
    return String(t || "").replace(/\s+/g, "").toLowerCase();
  }
  // «912345678», «+56 9 1234 5678» o «12345678» → «+56 9 1234 5678»; si no se reconoce, queda tal cual
  function limpiarTelefono(t) {
    const s = String(t || "").trim();
    let d = s.replace(/[^0-9]/g, "");
    if (d.startsWith("56") && d.length === 11) d = d.slice(2);
    if (d.length === 8 && /^[2-9]/.test(d) && !s.includes("+")) d = "9" + d;
    if (d.length === 9 && d[0] === "9") return `+56 9 ${d.slice(1, 5)} ${d.slice(5)}`;
    return s;
  }

  // ------------------------------------------------------------ pantalla

  function htmlCampoCurso(l, id, etiqueta, extra) {
    return `<div><label for="lc-${id}">${etiqueta}</label><input type="text" id="lc-${id}" data-curso="${id}" value="${esc(l[id] || "")}" autocomplete="off" ${extra || ""} /></div>`;
  }

  function colegiosConocidos() {
    const s = new Set(est.datos.listas.map((l) => l.colegio).filter(Boolean));
    try {
      if (typeof storeKuder !== "undefined") storeKuder.listar().forEach((e) => e.colegio && s.add(e.colegio));
    } catch (e) {
      /* sin datos de Kuder */
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, "es"));
  }

  function nombreLista(l) {
    const curso = [l.curso, l.letra].filter(Boolean).join(" ");
    return [l.colegio || "Sin colegio", curso || "sin curso", l.anio].filter(Boolean).join(" · ");
  }

  function pintar() {
    if (!raiz) return;
    let l = listaActual();
    if (!l) l = est.datos.listas.length ? (est.datos.actual = est.datos.listas[est.datos.listas.length - 1].id, listaActual()) : crearLista();
    const listas = est.datos.listas.slice().sort((a, b) => (b.actualizada || "").localeCompare(a.actualizada || ""));
    raiz.innerHTML = `
      <div class="tarjeta lc-cabecera">
        <div>
          <h2>📋 Generación de listas de curso</h2>
          <p class="ayuda" style="margin:4px 0 0;">Traspasa la lista de un curso solo con el teclado: <kbd>Tab</kbd> pasa al campo siguiente y <kbd>Enter</kbd> agrega al alumno y vuelve al primer campo. Todo queda guardado en este computador.</p>
        </div>
        <div class="lc-listas">
          <label for="lc-elegir">Lista</label>
          <select id="lc-elegir">${listas.map((x) => `<option value="${esc(x.id)}" ${x.id === l.id ? "selected" : ""}>${esc(nombreLista(x))} (${x.alumnos.length})</option>`).join("")}</select>
          <button type="button" class="chico" data-lc="nueva">➕ Nueva lista</button>
          <button type="button" class="chico secundario" data-lc="nueva-igual" title="Nueva lista con el mismo colegio, curso y campos (por ejemplo, para la letra siguiente)">➕ Otra letra del mismo curso</button>
          <button type="button" class="chico secundario lc-peligro" data-lc="eliminar-lista">🗑 Eliminar lista</button>
        </div>
      </div>

      <div class="tarjeta">
        <h3 class="lc-paso"><span>1</span> Datos del curso</h3>
        <div class="lc-datos-curso">
          ${htmlCampoCurso(l, "colegio", "Colegio", 'list="lc-colegios" placeholder="Nombre del colegio"')}
          ${htmlCampoCurso(l, "curso", "Curso", 'list="lc-cursos" placeholder="Ej: 4° Medio"')}
          ${htmlCampoCurso(l, "letra", "Letra <small>(opcional)</small>", 'maxlength="3" placeholder="Ej: A" class="lc-corto"')}
          ${htmlCampoCurso(l, "anio", "Año / generación", 'inputmode="numeric" maxlength="9" class="lc-corto"')}
        </div>
        <datalist id="lc-colegios">${colegiosConocidos().map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>
        <datalist id="lc-cursos">${CURSOS_SUGERIDOS.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>

        <h3 class="lc-paso" style="margin-top:16px;"><span>2</span> Campos de cada alumno</h3>
        <div class="lc-campos">${CAMPOS.map((c) => `<label class="lc-chip${l.campos[c.id] ? " activo" : ""}"><input type="checkbox" data-campo="${c.id}" ${l.campos[c.id] ? "checked" : ""} /> ${esc(c.titulo)}</label>`).join("")}</div>
      </div>

      <div class="tarjeta">
        <h3 class="lc-paso"><span>3</span> Alumnos <small id="lc-cuenta"></small></h3>
        <div id="lc-tabla"></div>
        <p class="lc-teclas"><kbd>Tab</kbd> campo siguiente · <kbd>Enter</kbd> agregar y volver al nombre · <kbd>Esc</kbd> limpiar la fila</p>
      </div>

      <div class="tarjeta lc-descargas">
        <h3 class="lc-paso" style="margin:0;"><span>4</span> Descargar</h3>
        <button type="button" data-lc="excel">⬇ Excel</button>
        <button type="button" data-lc="pdf">📄 PDF</button>
        <button type="button" class="secundario chico" data-lc="ordenar" title="Ordena la lista por nombre, de la A a la Z">🔤 Ordenar A–Z</button>
        <button type="button" class="secundario chico" data-lc="deshacer" id="lc-btn-deshacer">↩ Deshacer</button>
      </div>`;
    pintarTabla(!!l.colegio);
    if (!l.colegio) raiz.querySelector("#lc-colegio").focus({ preventScroll: true });
  }

  // solo la tabla y la fila de ingreso (así lo escrito en «Datos del curso» no pierde el foco)
  function pintarTabla(enfocar) {
    const l = listaActual();
    const caja = raiz && raiz.querySelector("#lc-tabla");
    if (!l || !caja) return;
    const campos = camposActivos(l);
    const cuenta = raiz.querySelector("#lc-cuenta");
    if (cuenta) cuenta.textContent = `· ${l.alumnos.length} ${l.alumnos.length === 1 ? "alumno" : "alumnos"}`;
    const bDes = raiz.querySelector("#lc-btn-deshacer");
    if (bDes) bDes.disabled = !est.deshacer.length;
    if (!campos.length) {
      caja.innerHTML = `<p class="lc-aviso">Marca al menos un campo en el paso 2.</p>`;
      return;
    }
    const ed = est.editando ? l.alumnos.find((a) => a.id === est.editando) : null;
    const filas = l.alumnos
      .map((a, i) => {
        if (ed && a.id === ed.id) return "";
        const dudoso = a.rut && l.campos.rut && a.rutValido === false;
        return `<tr class="${a.id === est.ultimo ? "lc-nueva" : ""}"><td class="lc-n">${i + 1}</td>${campos.map((c) => `<td class="${c.id === "rut" && dudoso ? "lc-dudoso" : ""}" ${c.id === "rut" && dudoso ? 'title="El dígito verificador de este RUT no calza"' : ""}>${esc(a[c.id] || "")}</td>`).join("")}
          <td class="lc-acc"><button type="button" class="secundario mini" data-lc="editar" data-id="${esc(a.id)}" title="Editar" tabindex="-1">✏️</button><button type="button" class="secundario mini lc-peligro" data-lc="quitar" data-id="${esc(a.id)}" title="Quitar de la lista" tabindex="-1">🗑</button></td></tr>`;
      })
      .join("");
    const n = ed ? l.alumnos.indexOf(ed) + 1 : l.alumnos.length + 1;
    const sumaAnchos = campos.reduce((a, c) => a + c.ancho, 0);
    caja.innerHTML = `<div class="lc-scroll"><table class="lc-tabla">
      <colgroup><col style="width:46px">${campos.map((c) => `<col style="width:${((c.ancho / sumaAnchos) * 80).toFixed(1)}%">`).join("")}<col style="width:84px"></colgroup>
      <thead><tr><th>N°</th>${campos.map((c) => `<th>${esc(c.titulo)}</th>`).join("")}<th></th></tr></thead>
      <tbody>${filas}</tbody>
      <tfoot><tr class="lc-ingreso${ed ? " editando" : ""}"><td class="lc-n">${n}</td>${campos.map((c) => `<td><input type="${c.id === "correo" ? "email" : "text"}" data-alumno="${c.id}" placeholder="${esc(c.placeholder)}" value="${esc(ed ? ed[c.id] || "" : "")}" autocomplete="off" spellcheck="false" ${c.id === "telefono" || c.id === "rut" ? 'inputmode="text"' : ""} /></td>`).join("")}
        <td class="lc-acc"><button type="button" class="mini" data-lc="agregar" title="Agregar (Enter)">${ed ? "✔" : "↵"}</button>${ed ? `<button type="button" class="secundario mini" data-lc="cancelar" title="Cancelar (Esc)">✕</button>` : ""}</td></tr>
      <tr><td></td><td colspan="${campos.length + 1}"><div id="lc-mensaje" class="lc-mensaje">${est.pendiente ? esc(est.pendiente.texto) : ed ? "Editando al alumno N° " + n + ": Enter guarda los cambios, Esc cancela." : ""}</div></td></tr></tfoot>
    </table></div>`;
    if (enfocar) {
      const primero = caja.querySelector("[data-alumno]");
      if (primero) {
        primero.focus({ preventScroll: true });
        const fila = caja.querySelector(".lc-ingreso");
        if (fila && fila.scrollIntoView) fila.scrollIntoView({ block: "nearest" });
      }
    }
  }

  function mensaje(texto, tipo) {
    const m = raiz.querySelector("#lc-mensaje");
    if (m) {
      m.textContent = texto || "";
      m.className = "lc-mensaje" + (tipo ? " " + tipo : "");
    }
  }

  function pintarConteo() {
    const el = document.getElementById("conteo-modulo-listas");
    if (!el) return;
    const n = est.datos.listas.filter((l) => l.alumnos.length).length;
    el.textContent = n ? `${n} ${n === 1 ? "lista" : "listas"}` : "";
  }

  // ------------------------------------------------------------ agregar / editar

  function recordar(l) {
    est.deshacer.push({ listaId: l.id, alumnos: JSON.parse(JSON.stringify(l.alumnos)) });
    if (est.deshacer.length > 50) est.deshacer.shift();
  }

  function agregar() {
    const l = listaActual();
    if (!l) return;
    const campos = camposActivos(l);
    const leido = {};
    raiz.querySelectorAll("[data-alumno]").forEach((i) => (leido[i.dataset.alumno] = i.value));
    if (!campos.some((c) => String(leido[c.id] || "").trim())) return; // fila vacía: no hace nada
    const a = {};
    if (l.campos.nombre) a.nombre = limpiarNombre(leido.nombre);
    let rut = null;
    if (l.campos.rut) {
      rut = leerRut(leido.rut);
      a.rut = rut.texto;
      a.rutValido = rut.vacio ? undefined : rut.valido;
    }
    if (l.campos.correo) a.correo = limpiarCorreo(leido.correo);
    if (l.campos.telefono) a.telefono = limpiarTelefono(leido.telefono);

    // avisos que se saltan con un segundo Enter (sin tocar nada)
    const avisos = [];
    if (l.campos.nombre && !a.nombre) avisos.push("Falta el nombre.");
    if (rut && !rut.vacio && !rut.valido) avisos.push(`El RUT ${a.rut} no es válido (el dígito verificador no calza).`);
    if (rut && !rut.vacio && L()) {
      const cuerpo = L().leerRut(a.rut).cuerpo;
      const otro = l.alumnos.find((x) => x.id !== est.editando && x.rut && L().leerRut(x.rut).cuerpo === cuerpo);
      if (otro) avisos.push(`Ese RUT ya está en la lista: N° ${l.alumnos.indexOf(otro) + 1}, ${otro.nombre || "sin nombre"}.`);
    }
    if (l.campos.correo && a.correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.correo)) avisos.push(`El correo «${a.correo}» parece incompleto.`);
    const firma = JSON.stringify(a);
    if (avisos.length && !(est.pendiente && est.pendiente.firma === firma)) {
      est.pendiente = { firma, texto: "⚠ " + avisos.join(" ") + " Corrígelo, o presiona Enter otra vez para agregarlo igual." };
      mensaje(est.pendiente.texto, "alerta");
      return;
    }
    est.pendiente = null;
    recordar(l);
    if (est.editando) {
      const x = l.alumnos.find((y) => y.id === est.editando);
      if (x) Object.assign(x, a);
      est.ultimo = est.editando;
      est.editando = null;
    } else {
      a.id = nuevoId();
      l.alumnos.push(a);
      est.ultimo = a.id;
    }
    l.actualizada = new Date().toISOString();
    guardar();
    pintarTabla(true);
    actualizarSelectorListas();
  }

  function actualizarSelectorListas() {
    const sel = raiz.querySelector("#lc-elegir");
    const l = listaActual();
    if (!sel || !l) return;
    const op = sel.querySelector(`option[value="${l.id}"]`);
    if (op) op.textContent = `${nombreLista(l)} (${l.alumnos.length})`;
  }

  // ------------------------------------------------------------ salida (formato fácil de ajustar)

  // { titulo, datos: [[etiqueta, valor]], columnas: [títulos], filas: [[valores]] }
  function filasDeSalida(l) {
    const campos = camposActivos(l);
    return {
      titulo: "Lista de curso",
      datos: [
        ["Colegio", l.colegio || ""],
        ["Curso", [l.curso, l.letra].filter(Boolean).join(" ")],
        ["Año", l.anio || ""],
        ["Total de alumnos", String(l.alumnos.length)],
      ],
      columnas: ["N°"].concat(campos.map((c) => c.titulo)),
      anchos: [5].concat(campos.map((c) => c.ancho)),
      filas: l.alumnos.map((a, i) => [i + 1].concat(campos.map((c) => a[c.id] || ""))),
    };
  }

  // «4° Medio» → «4to», «8° Básico» → «8vo»; si no se reconoce, queda tal cual
  function cursoCorto(curso) {
    const m = String(curso || "").match(/^\s*([1-8])\s*°?\s*(medio|básico|basico)?/i);
    if (!m) return String(curso || "").trim();
    const suf = { 1: "ro", 2: "do", 3: "ro", 4: "to", 5: "to", 6: "to", 7: "mo", 8: "vo" };
    return m[1] + suf[m[1]];
  }
  function nombreArchivo(l, ext) {
    const partes = [cursoCorto(l.curso), l.letra, l.colegio, "Lista de curso", l.anio].map((x) => String(x || "").trim()).filter(Boolean);
    return partes.join(" ").replace(/[\\/:*?"<>|]+/g, "-") + "." + ext;
  }

  function puedeDescargar(l) {
    if (!l.alumnos.length) {
      toast("La lista aún no tiene alumnos");
      return false;
    }
    if (!camposActivos(l).length) {
      toast("Marca al menos un campo en el paso 2");
      return false;
    }
    return true;
  }

  function descargarExcel() {
    const l = listaActual();
    if (!l || !puedeDescargar(l)) return;
    if (typeof XLSX === "undefined") return toast("No se pudo cargar la librería de Excel");
    const s = filasDeSalida(l);
    const aoa = [[s.titulo]].concat(s.datos, [[]], [s.columnas], s.filas);
    const hoja = XLSX.utils.aoa_to_sheet(aoa);
    hoja["!cols"] = s.anchos.map((a, i) => ({ wch: i === 0 ? 6 : Math.max(12, Math.round(a * 1.1)) }));
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Lista");
    XLSX.writeFile(libro, nombreArchivo(l, "xlsx"));
    toast("Lista descargada en Excel");
  }

  function descargarPdf() {
    const l = listaActual();
    if (!l || !puedeDescargar(l)) return;
    if (!global.jspdf) return toast("No se pudo cargar la librería de PDF");
    const s = filasDeSalida(l);
    const { jsPDF } = global.jspdf;
    const pdf = new jsPDF({ unit: "pt", format: "letter" });
    const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight();
    const M = 40, ancho = W - 2 * M, alto = 20;
    const total = s.anchos.reduce((a, b) => a + b, 0);
    const xs = [];
    s.anchos.reduce((x, a) => (xs.push(x), x + (a / total) * ancho), M);
    const anchoCol = (i) => (s.anchos[i] / total) * ancho;
    const recortar = (t, w) => {
      let x = String(t);
      while (x.length > 1 && pdf.getTextWidth(x) > w - 8) x = x.slice(0, -1);
      return x === String(t) ? x : x.slice(0, -1) + "…";
    };
    const cabeceraTabla = (y) => {
      pdf.setFillColor(91, 59, 140);
      pdf.rect(M, y, ancho, alto, "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9.5);
      s.columnas.forEach((c, i) => pdf.text(recortar(c, anchoCol(i)), xs[i] + 4, y + 13.5));
      return y + alto;
    };
    // encabezado de la primera página
    pdf.setFillColor(91, 59, 140);
    pdf.rect(0, 0, W, 64, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(18);
    pdf.text(s.titulo, M, 32);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text("Unidad de Admisión y Marketing · UMAG", M, 49);
    let y = 88;
    pdf.setTextColor(40, 36, 56);
    s.datos.forEach(([k, v]) => {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.text(k + ":", M, y);
      pdf.setFont("helvetica", "normal");
      pdf.text(String(v || "—"), M + 110, y);
      y += 16;
    });
    y = cabeceraTabla(y + 8);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    s.filas.forEach((f, n) => {
      if (y + alto > H - 40) {
        pdf.addPage();
        y = cabeceraTabla(40);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10);
      }
      if (n % 2) {
        pdf.setFillColor(244, 241, 250);
        pdf.rect(M, y, ancho, alto, "F");
      }
      pdf.setTextColor(40, 36, 56);
      f.forEach((v, i) => pdf.text(recortar(v, anchoCol(i)), xs[i] + 4, y + 13.5));
      pdf.setDrawColor(225, 220, 235);
      pdf.line(M, y + alto, M + ancho, y + alto);
      y += alto;
    });
    const paginas = pdf.internal.getNumberOfPages();
    const pie = nombreLista(l);
    for (let p = 1; p <= paginas; p++) {
      pdf.setPage(p);
      pdf.setFontSize(8.5);
      pdf.setTextColor(120, 115, 135);
      pdf.text(pie, M, H - 20);
      pdf.text(`Página ${p} de ${paginas}`, W - M, H - 20, { align: "right" });
    }
    pdf.save(nombreArchivo(l, "pdf"));
    toast("Lista descargada en PDF");
  }

  // ------------------------------------------------------------ eventos

  function alClic(ev) {
    const b = ev.target.closest("[data-lc]");
    if (!b) return;
    const l = listaActual();
    switch (b.dataset.lc) {
      case "agregar":
        agregar();
        break;
      case "cancelar":
        est.editando = null;
        est.pendiente = null;
        pintarTabla(true);
        break;
      case "editar":
        est.editando = b.dataset.id;
        est.pendiente = null;
        pintarTabla(true);
        break;
      case "quitar": {
        const i = l.alumnos.findIndex((a) => a.id === b.dataset.id);
        if (i < 0) return;
        recordar(l);
        const [x] = l.alumnos.splice(i, 1);
        if (est.editando === x.id) est.editando = null;
        l.actualizada = new Date().toISOString();
        guardar();
        pintarTabla(true);
        actualizarSelectorListas();
        toast(`Se quitó a ${x.nombre || "el alumno N° " + (i + 1)} · puedes deshacerlo`);
        break;
      }
      case "deshacer": {
        const paso = est.deshacer.pop();
        const destino = paso && est.datos.listas.find((x) => x.id === paso.listaId);
        if (!destino) return;
        destino.alumnos = paso.alumnos;
        est.datos.actual = destino.id;
        est.editando = null;
        est.pendiente = null;
        guardar();
        pintar();
        toast("Se deshizo el último cambio");
        break;
      }
      case "ordenar":
        if (!l.alumnos.length) return;
        recordar(l);
        l.alumnos.sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"));
        guardar();
        pintarTabla(true);
        toast("Lista ordenada de la A a la Z");
        break;
      case "nueva":
        crearLista();
        pintar();
        raiz.querySelector("#lc-colegio").focus();
        break;
      case "nueva-igual":
        crearLista(l);
        pintar();
        raiz.querySelector("#lc-letra").focus();
        break;
      case "eliminar-lista": {
        const quitar = () => {
          est.datos.listas = est.datos.listas.filter((x) => x.id !== l.id);
          est.datos.actual = null;
          est.deshacer = est.deshacer.filter((p) => p.listaId !== l.id);
          guardar();
          pintar();
          toast("Lista eliminada");
        };
        if (!l.alumnos.length) return quitar();
        const opciones = { titulo: "Eliminar lista", texto: `Se eliminará la lista «${nombreLista(l)}» con sus ${l.alumnos.length} alumnos. No se puede deshacer: si la necesitas, descárgala antes en Excel.`, textoBoton: "Eliminar lista", onConfirmar: quitar };
        if (typeof confirmarAccion === "function") confirmarAccion(opciones);
        else if (global.confirm(opciones.texto)) quitar();
        break;
      }
      case "excel":
        descargarExcel();
        break;
      case "pdf":
        descargarPdf();
        break;
    }
  }

  function alEscribir(ev) {
    const t = ev.target;
    const l = listaActual();
    if (!l) return;
    if (t.dataset.curso) {
      l[t.dataset.curso] = t.dataset.curso === "letra" ? t.value.toUpperCase() : t.value;
      if (t.dataset.curso === "letra" && t.value !== l.letra) t.value = l.letra;
      l.actualizada = new Date().toISOString();
      guardar();
      actualizarSelectorListas();
      return;
    }
    if (t.dataset.alumno && est.pendiente) {
      est.pendiente = null; // al corregir, el aviso deja de valer
      mensaje("");
    }
  }

  function alCambiar(ev) {
    const t = ev.target;
    const l = listaActual();
    if (t.id === "lc-elegir") {
      est.datos.actual = t.value;
      est.editando = null;
      est.pendiente = null;
      guardar();
      pintar();
      return;
    }
    if (t.dataset.campo && l) {
      l.campos[t.dataset.campo] = t.checked;
      t.closest(".lc-chip").classList.toggle("activo", t.checked);
      guardar();
      pintarTabla(false);
    }
  }

  function alTeclear(ev) {
    const t = ev.target;
    if (t.dataset.alumno) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        agregar();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        if (est.editando) {
          est.editando = null;
          est.pendiente = null;
          pintarTabla(true);
        } else {
          raiz.querySelectorAll("[data-alumno]").forEach((i) => (i.value = ""));
          est.pendiente = null;
          mensaje("");
          raiz.querySelector("[data-alumno]").focus();
        }
      }
      return;
    }
    // Enter en «Datos del curso»: pasa al campo siguiente y, desde el último, a la fila de alumnos
    if (t.dataset.curso && ev.key === "Enter") {
      ev.preventDefault();
      const orden = ["colegio", "curso", "letra", "anio"];
      const sig = orden[orden.indexOf(t.dataset.curso) + 1];
      const el = sig ? raiz.querySelector(`[data-curso="${sig}"]`) : raiz.querySelector("[data-alumno]");
      if (el) el.focus();
    }
  }

  // ------------------------------------------------------------ entrar y salir del módulo

  function marcarBoton(activo) {
    document.querySelectorAll('.test-btn[data-modulo="listas"]').forEach((b) => b.classList.toggle("activo", activo));
  }

  function activar() {
    if (global.PaesApp && global.PaesApp.estado && global.PaesApp.estado.activo) global.PaesApp.desactivar();
    est.activo = true;
    document.body.classList.add("modulo-listas");
    document.querySelectorAll(".test-btn[data-test], .test-btn[data-modulo='paes']").forEach((b) => b.classList.remove("activo"));
    marcarBoton(true);
    try {
      localStorage.setItem(CLAVE_MODULO, "listas");
    } catch (e) {
      console.error(e);
    }
    pintar();
  }

  function desactivar() {
    if (!est.activo) return;
    est.activo = false;
    document.body.classList.remove("modulo-listas");
    marcarBoton(false);
    const testActual = typeof estado !== "undefined" ? estado.test : null;
    document.querySelectorAll(".test-btn[data-test]").forEach((b) => b.classList.toggle("activo", b.dataset.test === testActual));
    try {
      if (localStorage.getItem(CLAVE_MODULO) === "listas") localStorage.removeItem(CLAVE_MODULO);
    } catch (e) {
      console.error(e);
    }
  }

  function iniciar() {
    raiz = document.getElementById("modulo-listas");
    if (!raiz) return;
    cargar();
    pintarConteo();
    document.querySelectorAll('.test-btn[data-modulo="listas"]').forEach((b) => b.addEventListener("click", activar));
    // al elegir un test o Ensayos PAES, este módulo se cierra antes
    document.querySelectorAll(".test-btn[data-test], .test-btn[data-modulo='paes']").forEach((b) => b.addEventListener("click", desactivar, true));
    raiz.addEventListener("click", alClic);
    raiz.addEventListener("input", alEscribir);
    raiz.addEventListener("change", alCambiar);
    raiz.addEventListener("keydown", alTeclear);
    let guardado = null;
    try {
      guardado = localStorage.getItem(CLAVE_MODULO);
    } catch (e) {
      console.error(e);
    }
    if (guardado === "listas") activar();
  }

  global.ListasCurso = { iniciar, activar, desactivar, estado: est, filasDeSalida };
  document.addEventListener("DOMContentLoaded", iniciar);
})(window);
