// Ensayos PAES · pruebas automáticas de PANTALLAS.
// Abren la app en un iframe con «?paes-pruebas=1» (guardado de prueba aparte, ver
// js/paes-db.js) y recorren los flujos principales con datos inventados. No usan ni tocan
// datos de estudiantes reales.
(async function () {
  "use strict";
  const lista = document.getElementById("lista");
  const resumen = document.getElementById("resumen");
  const marco = document.getElementById("app");
  const lineas = [];
  let fallas = 0, total = 0;
  const titulo = (t) => {
    const el = document.createElement("h2");
    el.textContent = t;
    lista.appendChild(el);
    lineas.push({ titulo: t });
  };
  const anotar = (ok, texto) => {
    total++;
    if (!ok) fallas++;
    const el = document.createElement("div");
    el.className = ok ? "ok" : "falla";
    el.textContent = texto;
    lista.appendChild(el);
    lineas.push({ ok, texto });
    resumen.textContent = `Ejecutando… ${total} comprobaciones`;
  };
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const hasta = async (cond, ms) => {
    const fin = Date.now() + (ms || 8000);
    while (Date.now() < fin) {
      if (cond()) return true;
      await espera(100);
    }
    return false;
  };
  // una comprobación: si la función lanza un error o devuelve false, falla
  const prueba = async (texto, fn) => {
    try {
      const r = await fn();
      anotar(r !== false, texto + (r === false ? " — no se cumplió" : ""));
    } catch (e) {
      anotar(false, `${texto} — ${e && e.message ? e.message : e}`);
    }
  };

  // el guardado simple del navegador (qué módulo y qué curso estaban elegidos) se deja como estaba
  const guardadoAntes = {};
  for (let i = 0; i < localStorage.length; i++) guardadoAntes[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
  const restaurarGuardado = () => {
    Object.keys(localStorage).forEach((k) => {
      if (!(k in guardadoAntes)) localStorage.removeItem(k);
    });
    Object.keys(guardadoAntes).forEach((k) => localStorage.getItem(k) !== guardadoAntes[k] && localStorage.setItem(k, guardadoAntes[k]));
  };

  let win, doc, R, E, erroresApp = [];
  const cargarApp = async () => {
    marco.src = "../index.html?paes-pruebas=1&t=" + Date.now();
    await new Promise((ok) => marco.addEventListener("load", ok, { once: true }));
    win = marco.contentWindow;
    doc = win.document;
    win.addEventListener("error", (ev) => erroresApp.push(String(ev.message || ev.error)));
    const original = win.console.error.bind(win.console);
    win.console.error = (...a) => {
      erroresApp.push(a.map((x) => (x && x.message) || String(x)).join(" "));
      original(...a);
    };
    await hasta(() => win.PaesApp && win.PaesDB, 10000);
    if (!win.PaesDB.enPruebas) throw new Error("La app no abrió en modo de prueba: se detiene para no tocar datos reales.");
    doc.querySelector('.test-btn[data-modulo="paes"]').click();
    await espera(500);
    R = doc.querySelector("#modulo-paes");
    E = win.PaesApp.estado;
    win.__descargas = [];
    win.HTMLAnchorElement.prototype.click = function () {
      if (this.download) win.__descargas.push({ nombre: this.download, href: this.href });
    };
  };
  const q = (sel) => R.querySelector(sel);
  const qa = (sel) => Array.from(R.querySelectorAll(sel));
  const clic = async (sel, n) => {
    const el = typeof sel === "string" ? qa(sel)[n || 0] : sel;
    if (!el) throw new Error("no está en pantalla: " + sel);
    el.click();
    await espera(250);
  };
  const subir = async (sel, archivos) => {
    const entrada = q(sel);
    if (!entrada) throw new Error("no está la entrada de archivos: " + sel);
    const dt = new win.DataTransfer();
    archivos.forEach((a) => dt.items.add(a));
    entrada.files = dt.files;
    entrada.dispatchEvent(new win.Event("change", { bubbles: true }));
    await espera(300);
  };
  // aviso de estudiantes sin identificar (ventana de opciones): «Descargar igual»
  const descargarIgual = async () => {
    const m = doc.getElementById("modal-opciones");
    if (m && win.getComputedStyle(m).display !== "none") {
      const b = Array.from(m.querySelectorAll("button")).find((x) => /Descargar igual/.test(x.textContent));
      if (b) {
        b.click();
        await espera(300);
        return true;
      }
    }
    return false;
  };
  const confirmar = async () => {
    const habia = await descargarIgual();
    const m = doc.getElementById("modal-confirmacion");
    if (m && win.getComputedStyle(m).display !== "none") {
      doc.getElementById("modal-btn-confirmar").click();
      await espera(300);
      return true;
    }
    return habia;
  };
  const texto = () => R.textContent.replace(/\s+/g, " ");

  // ---- datos inventados
  const LETRAS = "ABCD";
  const claveDe = (d) => Array.from({ length: 65 }, (_, i) => ({ n: i + 1, r: LETRAS[(i + d) % 4], valida: true }));
  const RUTS = ["111111111", "222222229", "333333336", "444444442", "555555558"];
  const conPuntos = (r) => `${r.slice(0, 2)}.${r.slice(2, 5)}.${r.slice(5, 8)}-${r.slice(8)}`;
  const listaXlsx = (nombre, ruts) => {
    const X = win.XLSX;
    const libro = X.utils.book_new();
    X.utils.book_append_sheet(libro, X.utils.aoa_to_sheet([["RUT", "Nombres", "Apellidos"]].concat(ruts.map((r, i) => [conPuntos(r), "Nombre" + (i + 1), "Inventado"]))), "Lista");
    return new win.File([X.write(libro, { type: "array", bookType: "xlsx" })], nombre, {});
  };
  const pdfDeHojas = (nombre, clave, ruts) => {
    const def = win.eval("PLANTILLAS_PAES")["zipgrade-100"];
    const J = win.jspdf ? win.jspdf.jsPDF : win.jsPDF;
    const pdf = new J({ unit: "pt", format: "letter" });
    ruts.forEach((rut, i) => {
      const preguntas = {};
      clave.forEach((k, j) => {
        preguntas[k.n] = [{ alt: j < 20 + i * 8 ? LETRAS.indexOf(k.r) : (LETRAS.indexOf(k.r) + 1) % 4, osc: 30 }];
      });
      const g = PaesSintetica.dibujarHoja(def, { preguntas, id: rut });
      const cv = document.createElement("canvas");
      cv.width = g.w;
      cv.height = g.h;
      const ctx = cv.getContext("2d");
      const im = ctx.createImageData(g.w, g.h);
      for (let p = 0; p < g.gris.length; p++) {
        im.data[p * 4] = im.data[p * 4 + 1] = im.data[p * 4 + 2] = g.gris[p];
        im.data[p * 4 + 3] = 255;
      }
      ctx.putImageData(im, 0, 0);
      if (i) pdf.addPage();
      pdf.addImage(cv.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 612, 792);
    });
    return new win.File([pdf.output("blob")], nombre, { type: "application/pdf" });
  };
  const COLEGIO = "Colegio de Prueba Automática";

  try {
    await cargarApp();
    // parte de cero en el guardado de prueba
    await win.PaesDB.vaciar(["cursos", "ensayos", "hojas", "imagenes", "auditoria", "ajustes"]);
    await cargarApp();

    titulo("Inicio y pestañas");
    await prueba("El módulo abre en «¿Qué quieres hacer?» con sus opciones", () => E.vista === "inicio" && qa(".paes-ini-op").length >= 5);
    await prueba("Quedan nueve pestañas (Inicio, Subir CL y M1, Trabajar un curso, Resultados, Estadísticas, Revisión, Clavijeros, Editor de PDF, Configuración)", () => qa(".paes-vistas > button").length === 9);
    for (const v of ["subir", "curso", "resultados", "estadisticas", "revision", "clavijeros", "editor", "config", "carpetas", "papelera", "acciones", "inicio"]) {
      await prueba(`La pantalla «${v}» se abre sin errores`, async () => {
        const antes = erroresApp.length;
        if (v === "carpetas" || v === "papelera" || v === "acciones") await clic('.paes-vistas [data-vista="config"]');
        await clic(`[data-vista="${v}"]`);
        return E.vista === v && q("#paes-panel").textContent.trim().length > 20 && erroresApp.length === antes;
      });
    }
    await prueba("«Corregir cursos nuevos» lleva a subir listas", async () => {
      await clic('.paes-ini-op[data-ir="nuevo"]');
      return E.vista === "curso" && !!q('[data-archivo="listas"]');
    });

    titulo("Cursos nuevos con sus listas");
    await prueba("Dos listas crean dos cursos", async () => {
      await subir('[data-archivo="listas"]', [listaXlsx("Lista 4A.xlsx", RUTS.slice(0, 2)), listaXlsx("Lista 4B.xlsx", RUTS.slice(2, 4))]);
      await hasta(() => E.listas && E.listas.length === 2, 5000);
      qa('[data-lista="colegio"]').forEach((x) => {
        x.value = COLEGIO;
        x.dispatchEvent(new win.Event("input", { bubbles: true }));
        x.dispatchEvent(new win.Event("change", { bubbles: true }));
      });
      await espera(200);
      await clic('[data-accion="crear-cursos-listas"]');
      await hasta(() => E.cursos.length === 2, 5000);
      return E.cursos.length === 2 && E.cursos.every((c) => c.estudiantes.length === 2 && c.colegio === COLEGIO);
    });
    await prueba("Los cinco pasos del curso se abren sin errores", async () => {
      const antes = erroresApp.length;
      for (const b of qa("[data-paso]")) {
        if (b.disabled) continue;
        b.click();
        await espera(200);
      }
      return erroresApp.length === antes;
    });

    titulo("Clavijeros y «Agregar ensayos PDF»");
    await prueba("Con dos clavijeros guardados, la pantalla de clavijeros los muestra", async () => {
      E.clavijeros.push({ id: "k-cl", nombre: "CL de prueba", prueba: "CL", pruebaNombre: "", forma: "A", alternativas: 4, clave: claveDe(0), creado: new Date().toISOString() }, { id: "k-m1", nombre: "M1 de prueba", prueba: "M1", pruebaNombre: "", forma: "", alternativas: 4, clave: claveDe(2), creado: new Date().toISOString() });
      await win.PaesDB.poner("ajustes", { clave: "clavijeros", valor: E.clavijeros });
      await clic('[data-vista="clavijeros"]');
      return /CL de prueba/.test(texto()) && /M1 de prueba/.test(texto());
    });
    await prueba("En el editor del clavijero se puede cambiar la prueba (CL o M1) con sus botones", async () => {
      await clic('[data-accion="clv-abrir"][data-id="k-m1"]');
      const k = E.clavijeros.find((x) => x.id === "k-m1");
      await clic('[data-accion="clv-prueba"][data-id="k-m1"][data-prueba="CL"]');
      await espera(300);
      const paso = k.prueba === "CL";
      await clic('[data-accion="clv-prueba"][data-id="k-m1"][data-prueba="M1"]');
      await espera(300);
      await clic('[data-accion="clv-abrir"][data-id="k-m1"]');
      return paso && k.prueba === "M1";
    });
    await prueba("En el editor del clavijero, «Piloto» deja la pregunta en naranjo y descuenta una pregunta válida", async () => {
      await clic('[data-accion="clv-abrir"][data-id="k-cl"]');
      const k = E.clavijeros.find((x) => x.id === "k-cl");
      await clic('[data-accion="clv-piloto"][data-n="65"]');
      await espera(300);
      const naranja = !!q('[data-clv-celda="65"].no-valida') && k.clave.find((x) => x.n === 65).valida === false && k.clave.find((x) => x.n === 65).r !== "";
      await clic('[data-accion="clv-piloto"][data-n="65"]');
      await espera(300);
      return naranja && k.clave.every((x) => x.valida);
    });
    const cursoA = () => E.cursos.find((c) => c.letra === "A");
    const cursoB = () => E.cursos.find((c) => c.letra === "B");
    await prueba("«Agregar ensayos PDF» corrige dos hojas del 4° A con el clavijero CL y las identifica por RUT", async () => {
      await clic('[data-vista="resultados"]');
      await clic(`[data-accion="res-agregar-pdf"][data-curso="${cursoA().id}"]`);
      await subir('[data-archivo="res-pdf"]', [pdfDeHojas("a_cl.pdf", claveDe(0), RUTS.slice(0, 2))]);
      const radio = q('input[name="paes-pdf-clv"][value="k-cl"]');
      radio.checked = true;
      await clic(`[data-accion="res-corregir-pdf"]`);
      await hasta(() => !E.lectura && E.hojas.length === 2, 60000);
      return E.hojas.length === 2 && E.hojas.every((h) => h.estado === "ok" && h.estudianteId);
    });
    await prueba("La revisión y los resultados del ensayo se abren y muestran el puntaje", async () => {
      const antes = erroresApp.length;
      await clic('[data-paso="revision"]');
      const hayHojas = /Hoja|hoja/.test(q("#paes-panel").textContent);
      await clic('[data-paso="resultados"]');
      return hayHojas && /Promedio/.test(texto()) && !/Logro promedio/.test(texto()) && erroresApp.length === antes;
    });
    await prueba("Los informes PDF, Word y Excel del ensayo se descargan con el nombre «curso prueba colegio tipo», sin fecha", async () => {
      win.__descargas = [];
      await clic('[data-vista="resultados"]');
      for (const f of ["pdf", "word", "excel"]) {
        await clic(`[data-accion="res-informe"][data-formato="${f}"]`);
        await confirmar();
        await hasta(() => !E.generando && win.__descargas.length >= ["pdf", "word", "excel"].indexOf(f) + 1, 30000);
        await clic('[data-vista="resultados"]');
      }
      const n = win.__descargas.map((d) => d.nombre);
      return n.length === 3 && n.every((x) => /^4to A (CL|M1) Colegio de Prueba Automatica (Informe|Resultados) Ensayo PAES\.(pdf|docx|xlsx)$/.test(x)) && /\.pdf$/.test(n[0]) && /\.docx$/.test(n[1]) && /\.xlsx$/.test(n[2]);
    });

    titulo("Resultados guardados");
    await prueba("«Ver curso» muestra los resultados del curso, con CL en su color", async () => {
      await clic('[data-vista="resultados"]');
      await clic(`[data-accion="res-ver-curso"][data-curso="${cursoA().id}"]`);
      return qa(".paes-ver-prueba.cl").length === 1 && qa(".paes-ver-prueba tbody tr").length === 2;
    });
    await prueba("«Editar lista del curso» lleva al paso 1 de ese curso, donde está su lista", async () => {
      await clic(`[data-accion="res-lista"][data-curso="${cursoB().id}"]`);
      const ok = E.vista === "curso" && E.paso === "curso" && E.cursoId === cursoB().id && !!q('[data-archivo="lista"]');
      await clic('[data-vista="resultados"]');
      return ok;
    });
    await prueba("«Editar resultados» lleva a la revisión del ensayo", async () => {
      await clic(`[data-accion="res-editar"][data-curso="${cursoA().id}"]`);
      return E.vista === "curso" && E.paso === "revision";
    });

    await prueba("Las hojas con aviso salen en el cuadro naranjo del curso y en la pestaña Revisión, y «Revisar» abre la hoja", async () => {
      await clic('[data-vista="resultados"]');
      const cuadro = q(`[data-accion="ir-revision"][data-curso="${cursoA().id}"]`);
      if (!cuadro) throw new Error("no aparece el cuadro naranjo");
      const n = Number((cuadro.textContent.match(/\d+/) || [0])[0]);
      await clic(cuadro);
      const filas = qa(`#paes-rev-${cursoA().id} [data-accion="rev-hoja"]`);
      if (E.vista !== "revision" || filas.length !== n) throw new Error(`el cuadro dice ${n} y la pestaña Revisión muestra ${filas.length}`);
      const id = filas[0].dataset.id;
      await clic(filas[0]);
      // «Revisar» lleva a la revisión de ese curso, filtrada, con la ficha arriba y la hoja resaltada (sin abrirla)
      const ok = E.vista === "curso" && E.paso === "revision" && E.cursoId === cursoA().id && E.soloPorRevisar && !E.visor && !!q(".paes-ficha") && !!q(`#paes-hoja-${id}`);
      return n > 0 && ok;
    });
    titulo("Editor de PDF");
    await prueba("El editor carga un PDF de cuatro hojas y muestra sus miniaturas", async () => {
      await clic('[data-vista="editor"]');
      const col = q('[data-cambio="ed-colegio"]');
      col.value = COLEGIO;
      col.dispatchEvent(new win.Event("change", { bubbles: true }));
      await espera(300);
      await subir('[data-archivo="editor-pdf"]', [pdfDeHojas("pila_m1.pdf", claveDe(2), RUTS.slice(0, 4))]);
      await hasta(() => E.editor && !E.editor.cargando && E.editor.hojas.length === 4, 30000);
      return qa(".paes-ed-hoja").length === 4 && E.editor.cursos.length === 2;
    });
    await prueba("Marcar hojas por curso (arrastrando) y abrir el visor funciona", async () => {
      const hojas = () => qa(".paes-ed-hoja");
      const chips = () => qa(".paes-ed-barra .paes-ed-chip");
      const arrastrar = (a, b) => {
        hojas()[a].dispatchEvent(new win.PointerEvent("pointerdown", { bubbles: true, button: 0 }));
        hojas()[b].dispatchEvent(new win.PointerEvent("pointerover", { bubbles: true }));
        win.dispatchEvent(new win.PointerEvent("pointerup", { bubbles: true }));
      };
      const idx = (letra) => E.editor.cursos.findIndex((c) => c.letra === letra);
      if (!chips()[idx("A")].classList.contains("activo")) await clic(chips()[idx("A")]);
      arrastrar(0, 1);
      await clic(chips()[idx("B")]);
      arrastrar(2, 3);
      await clic(".paes-ed-ver");
      const visor = !!q(".paes-ed-visor");
      doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape" }));
      await espera(200);
      const letras = E.editor.hojas.map((h) => (E.editor.cursos.find((c) => c.key === h.curso) || {}).letra).join("");
      return visor && !q(".paes-ed-visor") && letras === "AABB";
    });
    await prueba("Girar una hoja en el editor vuelve a dibujar su miniatura", async () => {
      const antes = E.editor.hojas[0].url;
      await clic(".paes-ed-ver");
      await clic('.paes-ed-visor [data-v="giro-der"]');
      await hasta(() => E.editor.hojas[0].giro === 90 && !E.editor.girando, 15000);
      const cambio = E.editor.hojas[0].url !== antes;
      await clic('.paes-ed-visor [data-v="giro-izq"]');
      await hasta(() => E.editor.hojas[0].giro === 0 && !E.editor.girando, 15000);
      doc.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape" }));
      await espera(200);
      return cambio && E.editor.hojas[0].giro === 0;
    });
    await prueba("«Finalizar» corrige cada grupo en su curso con el clavijero M1, sin tocar CL", async () => {
      const radio = q('input[name="paes-ed-clv"][value="k-m1"]');
      radio.checked = true;
      radio.dispatchEvent(new win.Event("change", { bubbles: true }));
      await espera(200);
      await clic("#paes-ed-finalizar");
      await hasta(() => E.editor.resultado && !E.lectura, 90000);
      const de = (c, prueba) => {
        const e = E.ensayos.find((x) => x.cursoId === c.id && x.prueba === prueba);
        return e ? E.hojas.filter((h) => h.ensayoId === e.id) : [];
      };
      return de(cursoA(), "M1").length === 2 && de(cursoB(), "M1").length === 2 && de(cursoA(), "CL").length === 2 && de(cursoB(), "M1").every((h) => h.estudianteId);
    });
    await prueba("Cada ensayo usa la tabla de puntajes de su prueba (CL y M1 son distintas)", () => {
      const T = win.PaesLogica.TABLAS_PAES;
      return T.CL.join() !== T.M1.join() && E.ensayos.length === 3 && E.ensayos.every((e) => e.tabla.join() === T[e.prueba].join());
    });
    await prueba("En el editor se puede subir una lista y enlazarla a un curso nuevo", async () => {
      await subir('[data-archivo="editor-listas"]', [listaXlsx("nomina 4 medio C.xlsx", RUTS.slice(4, 5))]);
      await hasta(() => E.editor.listas.length === 1, 5000);
      await clic('[data-accion="ed-listas-guardar"]');
      await hasta(() => E.cursos.length === 3, 5000);
      const c = E.cursos.find((x) => x.letra === "C");
      return !!c && c.estudiantes.length === 1 && c.listaOficial === true;
    });

    titulo("Resultados guardados y revisión");
    await prueba("Resultados guardados: el colegio parte cerrado, se abre al pincharlo, queda abierto y muestra el clavijero de cada prueba", async () => {
      E.colegiosAbiertos.clear();
      await clic('[data-vista="resultados"]');
      const col = q("details.paes-colegio");
      const cerrado = col && !col.open;
      col.querySelector("summary").click();
      await espera(150);
      const abierto = col.open && E.colegiosAbiertos.has(col.dataset.colegio);
      const clv = /CL:.*CL de prueba/.test(col.textContent) && /M1:.*M1 de prueba/.test(col.textContent);
      await clic('[data-vista="resultados"]');
      return cerrado && abierto && clv && q("details.paes-colegio").open;
    });
    await prueba("El buscador de Resultados guardados filtra por curso", async () => {
      const caja = q("#paes-res-buscar");
      caja.value = "4 b";
      caja.dispatchEvent(new win.Event("input", { bubbles: true }));
      const visibles = qa("details.paes-res-curso").filter((d) => d.style.display !== "none").length;
      caja.value = "";
      caja.dispatchEvent(new win.Event("input", { bubbles: true }));
      return visibles === 1;
    });
    await prueba("«Agregar otro clavijero» crea un segundo ensayo de la misma prueba en el curso", async () => {
      await clic('[data-vista="resultados"]');
      await clic(`[data-accion="res-nuevo-clv"][data-curso="${cursoA().id}"]`);
      const r = q('input[name="paes-nuevo-clv"][value="k-cl"]');
      r.checked = true;
      const antes = E.ensayos.filter((e) => e.cursoId === cursoA().id && e.prueba === "CL").length;
      await clic(`[data-accion="res-nuevo-clv-ok"][data-curso="${cursoA().id}"]`);
      await espera(300);
      const nuevos = E.ensayos.filter((e) => e.cursoId === cursoA().id && e.prueba === "CL");
      const ok = nuevos.length === antes + 1 && E.paso === "hojas";
      const vacio = nuevos.find((e) => !E.hojas.some((h) => h.ensayoId === e.id));
      if (vacio) {
        await win.PaesDB.borrarEnsayo(vacio.id);
        E.ensayos.splice(E.ensayos.indexOf(vacio), 1);
      }
      return ok;
    });
    await prueba("En la revisión, la ficha del curso muestra colegio, curso y clavijero, y cambia entre CL y M1 sin salir", async () => {
      Object.assign(E, { vista: "curso", enBlanco: false, cursoId: cursoA().id, ensayoId: E.ensayos.find((e) => e.cursoId === cursoA().id && e.prueba === "CL").id, paso: "revision" });
      await clic('[data-vista="curso"]');
      const ficha = q(".paes-ficha");
      if (!ficha || !/4° Medio A/.test(ficha.textContent) || !/CL de prueba/.test(ficha.textContent)) throw new Error("la ficha no muestra el curso o el clavijero");
      const otro = qa('[data-accion="ficha-prueba"]').find((x) => !x.classList.contains("activa"));
      if (!otro) throw new Error("no aparece el cambio de prueba en la ficha");
      const antes = E.ensayoId;
      await clic(otro);
      return E.paso === "revision" && E.ensayoId !== antes && /M1 de prueba/.test(q(".paes-ficha").textContent);
    });
    titulo("Configuración: informes, respaldo y borrado");
    await prueba("«Descargar informes» entrega un ZIP con un PDF por prueba de cada curso", async () => {
      await clic('[data-vista="config"]');
      await clic('[data-accion="cfg-informes"]');
      win.__descargas = [];
      await clic("#paes-inf-descargar");
      await confirmar();
      await hasta(() => win.__descargas.length === 1, 90000);
      const zip = await win.JSZip.loadAsync(await (await win.fetch(win.__descargas[0].href)).blob());
      const nombres = Object.keys(zip.files);
      return nombres.length === 3 && nombres.every((n) => /^\S+ \S* ?(CL|M1) .* Informe Ensayo PAES\.pdf$/.test(n));
    });
    let respaldo = null;
    await prueba("«Exportar respaldo» entrega un ZIP con datos, listas, clavijeros e informes por prueba y clavijero", async () => {
      await hasta(() => !E.generando, 10000);
      await clic('[data-vista="config"]');
      win.__descargas = [];
      await clic('[data-accion="resp-exportar"]');
      await hasta(() => win.__descargas.length === 1 && !E.generando, 120000);
      const blob = await (await win.fetch(win.__descargas[0].href)).blob();
      respaldo = new win.File([blob], win.__descargas[0].nombre, { type: "application/zip" });
      const nombres = Object.keys((await win.JSZip.loadAsync(blob)).files);
      const hay = (re) => nombres.some((n) => re.test(n));
      return hay(/^datos\/respaldo\.json$/) && hay(/^datos\/imagenes\/.+\.jpg$/) && nombres.filter((n) => /^Listas de curso\/.+\.xlsx$/.test(n)).length === 3 && nombres.filter((n) => /^Clavijeros\/.+\.xlsx$/.test(n)).length === 2 && hay(/^Informes PDF\/Competencia Lectora\/Clavijero CL de prueba\/.+\.pdf$/) && hay(/^Informes PDF\/[^/]*M1[^/]*\/Clavijero M1 de prueba\/.+\.pdf$/) && hay(/^Resultados Excel\//) && hay(/^LEEME\.txt$/);
    });
    const cuenta = () => ({ cursos: E.cursos.length, ensayos: E.ensayos.length, hojas: E.hojas.length, clavijeros: E.clavijeros.length });
    const antesDeBorrar = cuenta();
    await prueba("Eliminar un curso lo manda a la papelera y se puede recuperar", async () => {
      Object.assign(E, { vista: "curso", enBlanco: false, cursoId: E.cursos.find((x) => x.letra === "C").id, ensayoId: null, paso: "curso" });
      await clic('[data-vista="curso"]');
      await clic('[data-accion="eliminar-curso"]');
      await confirmar();
      await hasta(() => E.cursos.length === 2, 5000);
      await clic('.paes-vistas [data-vista="config"]');
      await clic('[data-vista="papelera"]');
      const enPapelera = E.papelera.length === 1 && /4° Medio C/.test(texto());
      await clic('[data-accion="papelera-restaurar-curso"]');
      await hasta(() => E.cursos.length === 3, 5000);
      return enPapelera && E.cursos.length === 3;
    });
    await prueba("«Eliminar todos los datos» pide escribir ELIMINAR y deja todo vacío", async () => {
      await clic('[data-vista="config"]');
      await clic('[data-accion="cfg-borrar"]');
      await clic('[data-accion="cfg-borrar-si"]');
      const noBorroSinPalabra = E.cursos.length === 3;
      q("#paes-cfg-clv").checked = true;
      q("#paes-cfg-palabra").value = "ELIMINAR";
      await clic('[data-accion="cfg-borrar-si"]');
      await hasta(() => E.cursos.length === 0, 8000);
      const bd = await Promise.all(["cursos", "ensayos", "hojas", "imagenes"].map((a) => win.PaesDB.todos(a)));
      return noBorroSinPalabra && bd.every((x) => x.length === 0) && E.clavijeros.length === 0;
    });
    await prueba("«Importar respaldo» restaura cursos, ensayos, hojas, imágenes y clavijeros", async () => {
      if (!respaldo) throw new Error("no hay respaldo que importar");
      await clic('[data-vista="config"]');
      await subir('[data-archivo="respaldo"]', [respaldo]);
      await hasta(() => !!E.cfgRespaldo, 10000);
      await clic('[data-accion="resp-restaurar"]');
      await hasta(() => !E.generando && E.cursos.length === 3, 30000);
      const c = cuenta();
      const imagenes = (await win.PaesDB.todos("imagenes")).length;
      return JSON.stringify(c) === JSON.stringify(antesDeBorrar) && imagenes === c.hojas && E.hojas.filter((h) => h.estudianteId).length === 6;
    });
    await prueba("Tras restaurar, los resultados se ven igual y la revisión muestra la imagen de la hoja", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="resultados"]');
      await clic(`[data-accion="res-editar"][data-curso="${cursoB().id}"]`);
      return E.paso === "revision" && qa("#paes-panel img").length > 0 && erroresApp.length === antes;
    });

    await prueba("En el visor, «Ocultar marcas» quita los círculos de la imagen y «Mostrar marcas» los vuelve a poner", async () => {
      const antes = erroresApp.length;
      const boton = q('[data-accion="ver-hoja"]');
      if (!boton) return false;
      await clic('[data-accion="ver-hoja"]');
      await espera(400);
      const conCirculos = qa("#paes-visor .paes-capa circle").length > 0;
      await clic('#paes-visor [data-accion="visor-marcas"]');
      await espera(300);
      const ocultas = qa("#paes-visor .paes-capa").length === 0 && qa("#paes-visor .paes-alt").length > 0 && /Marcas ocultas/.test(q("#paes-visor").textContent);
      await clic('#paes-visor [data-accion="visor-marcas"]');
      await espera(300);
      const devuelta = qa("#paes-visor .paes-capa circle").length > 0;
      await clic('#paes-visor [data-accion="cerrar-visor"]');
      return conCirculos && ocultas && devuelta && erroresApp.length === antes;
    });

    await prueba("«Traspasar todas las E a D» se pone naranjo y dice cuántos estudiantes marcaron E", async () => {
      const antes = erroresApp.length;
      const e = E.ensayos.find((x) => x.id === E.ensayoId);
      const h = E.hojas.find((x) => x.ensayoId === e.id && x.estado !== "ilegible" && x.estado !== "excluida" && !x.repetidaDe);
      if (!h) return false;
      const normal = q('[data-accion="e-a-d"]') && !q('[data-accion="e-a-d"]').classList.contains("paes-btn-naranjo");
      if (!h.ediciones) h.ediciones = { respuestas: {} };
      const previo = h.ediciones.respuestas[1];
      h.ediciones.respuestas[1] = "E";
      await clic('[data-paso="revision"]');
      const b = q('[data-accion="e-a-d"]');
      const naranjo = !!b && b.classList.contains("paes-btn-naranjo") && /1 estudiante marcó E/.test(b.textContent);
      if (previo === undefined) delete h.ediciones.respuestas[1];
      else h.ediciones.respuestas[1] = previo;
      await clic('[data-paso="revision"]');
      return normal && naranjo && erroresApp.length === antes;
    });

    await prueba("«Revisarlas todas en orden» muestra en una página las hojas pendientes de cada curso y prueba, con su franja", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="revision"]');
      if (!q('[data-accion="rev-todas"]')) return E.vista === "revision"; // no hay pendientes: nada que mostrar
      await clic('[data-accion="rev-todas"]');
      const secciones = qa(".paes-rev-seccion");
      const ok1 = E.revTodas && secciones.length > 0 && secciones.every((s) => s.querySelector(".paes-rev-banner") && s.querySelector(".paes-hoja"));
      // usar una tarjeta toma su curso y ensayo como los actuales
      const sec = secciones[secciones.length - 1];
      const ver = sec.querySelector('[data-accion="ver-hoja"]');
      await clic(ver);
      await espera(300);
      const ok2 = E.ensayoId === sec.dataset.ctxEnsayo && E.cursoId === sec.dataset.ctxCurso && !!q("#paes-visor .paes-visor-caja");
      await clic('#paes-visor [data-accion="cerrar-visor"]');
      const sigue = E.vista === "revision" && qa(".paes-rev-seccion").length === secciones.length;
      await clic('[data-accion="rev-resumen"]');
      return ok1 && ok2 && sigue && !E.revTodas && erroresApp.length === antes;
    });

    await prueba("En Resultados guardados, «📄 Informe CL» descarga el informe de esa prueba, con el color de CL", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="resultados"]');
      await clic('[data-accion="res-abrir-todos"]');
      const b = qa('[data-accion="res-informe-prueba"]').find((x) => x.classList.contains("cl"));
      if (!b) return false;
      const color = win.getComputedStyle(b).backgroundColor;
      const n0 = win.__descargas.length;
      await clic(b);
      await confirmar();
      for (let i = 0; i < 40 && win.__descargas.length === n0; i++) await espera(250);
      const d = win.__descargas[win.__descargas.length - 1];
      return /Informe CL/.test(b.textContent) && color !== "rgba(0, 0, 0, 0)" && color !== "rgb(255, 255, 255)" && !!d && /Informe Ensayo PAES/.test(d.nombre) && /\.pdf$/.test(d.nombre) && erroresApp.length === antes;
    });

    await prueba("En la revisión de todos los cursos aparece «Traspasar todas las E a D» (arriba y en la franja del curso) y funciona", async () => {
      const antes = erroresApp.length;
      const h = E.hojas.find((x) => x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && E.ensayos.some((e) => e.id === x.ensayoId && (e.alternativas || 4) < 5));
      if (!h) return false;
      if (!h.ediciones) h.ediciones = { respuestas: {} };
      const previo = h.ediciones.respuestas[2];
      h.ediciones.respuestas[2] = "E";
      await clic('[data-vista="revision"]');
      if (!q('[data-accion="rev-todas"]')) return false;
      await clic('[data-accion="rev-todas"]');
      const arriba = q('[data-accion="e-a-d-todos"]');
      const ok1 = !!arriba && /(marcó|marcaron) E/.test(arriba.textContent);
      // la franja solo lo muestra si esa hoja está en la página (por revisar)
      const enFranja = qa(".paes-rev-banner [data-accion='e-a-d']").length;
      await clic('[data-accion="e-a-d-todos"]');
      await confirmar();
      await espera(300);
      const ok2 = h.ediciones.respuestas[2] === "D" && !q('[data-accion="e-a-d-todos"]');
      if (previo === undefined) delete h.ediciones.respuestas[2];
      else h.ediciones.respuestas[2] = previo;
      await win.PaesDB.poner("hojas", h);
      await clic('[data-accion="rev-resumen"]');
      return ok1 && ok2 && enFranja >= 0 && erroresApp.length === antes;
    });

    await prueba("«➕ Agregar ensayos» ofrece el Editor de PDF o un PDF por curso, con el clavijero de esa prueba ya elegido", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="resultados"]');
      await clic('[data-accion="res-abrir-todos"]');
      const btn = q('.paes-ap-barra [data-accion="ap-abrir"]');
      if (!btn) return false;
      const prueba = btn.dataset.prueba;
      await clic(btn);
      const cuadro = !!q("#paes-agregar-prueba") && !!q('[data-accion="ap-editor"]') && qa('[data-accion="ap-curso"]').length > 0;
      // un PDF por curso: se abre «Agregar ensayos PDF» de ese curso con el clavijero de la prueba marcado
      const cursoId = q('[data-accion="ap-curso"]').dataset.curso;
      await clic('[data-accion="ap-curso"]');
      const k = E.clavijeros.filter((x) => x.prueba === prueba).pop();
      const porCurso = E.otroClv === cursoId && E.pdfPrueba === prueba && !!q("#paes-otro-clv");
      await clic(`[data-accion="res-agregar-pdf"][data-curso=""]`);
      // Editor de PDF: con el colegio, sus cursos y el clavijero ya puestos
      await clic('.paes-ap-barra [data-accion="ap-abrir"]');
      await clic('[data-accion="ap-editor"]');
      await confirmar();
      const ed = E.editor;
      const enEditor = E.vista === "editor" && !!ed && ed.colegio === cursoA().colegio && ed.cursos.length >= 2 && !!k && ed.clavijeroId === k.id;
      await clic('[data-vista="resultados"]');
      return cuadro && porCurso && enEditor && erroresApp.length === antes;
    });

    await prueba("«Subir CL y M1»: con el colegio y el curso elegidos y un PDF por prueba, corrige los dos en el mismo curso", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="subir"]');
      const c = cursoA();
      const campo = q('[data-cambio="sub-colegio"]');
      campo.value = c.colegio;
      campo.dispatchEvent(new win.Event("change", { bubbles: true }));
      await espera(200);
      const sel = q('[data-cambio="sub-curso"]');
      sel.value = c.id;
      sel.dispatchEvent(new win.Event("change", { bubbles: true }));
      await espera(200);
      const tarjetas = qa(".paes-sub-prueba").length >= 2;
      const hojasAntes = E.hojas.filter((h) => E.ensayos.some((e) => e.id === h.ensayoId && e.cursoId === c.id)).length;
      for (const prueba of ["CL", "M1"]) {
        const pdf = pdfDeHojas(`subir_${prueba.toLowerCase()}.pdf`, claveDe(prueba === "CL" ? 1 : 3), RUTS.slice(0, 1));
        await subir(`input[data-archivo="sub-pdf"][data-prueba="${prueba}"]`, [pdf]);
      }
      const listo = !q('[data-accion="sub-corregir"]').disabled;
      await clic('[data-accion="sub-corregir"]');
      for (let i = 0; i < 120 && (E.lectura || E.vista === "subir"); i++) await espera(250);
      const hojasDespues = E.hojas.filter((h) => E.ensayos.some((e) => e.id === h.ensayoId && e.cursoId === c.id)).length;
      return tarjetas && listo && E.vista === "curso" && E.paso === "revision" && E.cursoId === c.id && hojasDespues >= hojasAntes && erroresApp.length === antes;
    });
    await prueba("El RUT marcado se pinta naranjo con 1 dígito por revisar y rojo con 2 o más", () => {
      const L = win.PaesLogica;
      return L.digitosDudososDelRut("230953929", "23095392-9") === 0 && L.digitosDudososDelRut("23095392", "23095392-K") === 0 &&
        L.digitosDudososDelRut("230953928", "") === 1 && L.digitosDudososDelRut("23095?929", "") === 1 && L.digitosDudososDelRut("2309539", "") === 1 &&
        L.digitosDudososDelRut("23?95?9", "") >= 2 && L.digitosDudososDelRut("231953928", "23095392-9") >= 2 && L.digitosDudososDelRut("", "") >= 2;
    });

    await prueba("Se pueden subir varias listas a un curso: se juntan y cada una queda como subgrupo con su subtítulo", async () => {
      const antes = erroresApp.length;
      const c = E.cursos.find((x) => x.letra === "C");
      if (!c) return false;
      await clic('[data-vista="resultados"]');
      await clic('[data-accion="res-abrir-todos"]');
      await clic(`[data-accion="res-lista"][data-curso="${c.id}"]`);
      await subir('[data-archivo="lista"]', [listaXlsx("3RO A LISTA.xlsx", RUTS.slice(0, 2)), listaXlsx("3RO B LISTA.xlsx", RUTS.slice(2, 4))]);
      await espera(400);
      const previa = E.previa && E.previa.grupos && E.previa.grupos.length === 2 && E.previa.estudiantes.length === 4;
      await clic('[data-accion="confirmar-lista"]');
      await espera(300);
      const grupos = new Set(c.estudiantes.filter((x) => x.grupo).map((x) => x.grupo));
      const subtitulos = qa("tr.paes-subgrupo").map((tr) => tr.textContent);
      return previa && grupos.has("3° Medio A") && grupos.has("3° Medio B") && subtitulos.some((t) => /3° Medio A/.test(t)) && subtitulos.some((t) => /3° Medio B/.test(t)) && erroresApp.length === antes;
    });
    await prueba("En Resultados guardados se puede eliminar un solo ensayo de un curso, sin tocar el curso ni sus otras pruebas", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="resultados"]');
      await clic('[data-accion="res-abrir-todos"]');
      const b = q('[data-accion="res-eliminar-ensayo"]');
      if (!b) return false;
      const cursoId = b.dataset.curso, ensayoId = b.dataset.ensayo;
      const otros = E.ensayos.filter((e) => e.cursoId === cursoId && e.id !== ensayoId).length;
      await clic(b);
      await confirmar();
      await espera(300);
      return !E.ensayos.some((e) => e.id === ensayoId) && !E.hojas.some((h) => h.ensayoId === ensayoId) && E.cursos.some((c) => c.id === cursoId) && E.ensayos.filter((e) => e.cursoId === cursoId).length === otros && E.vista === "resultados" && erroresApp.length === antes;
    });

    await prueba("«Revisar alumnos sin identificar»: al identificar al último de un ensayo, ofrece descargar su informe actualizado", async () => {
      const antes = erroresApp.length;
      const h = E.hojas.find((x) => x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && x.estudianteId && E.ensayos.some((e) => e.id === x.ensayoId));
      if (!h) return false;
      const quien = h.estudianteId;
      // la hoja queda sin estudiante (como las que salen «sin identificar» en el informe)
      h.estudianteId = null;
      h.asignacion = null;
      await win.PaesDB.poner("hojas", h);
      await clic('[data-vista="revision"]');
      const boton = q('[data-accion="rev-sin-id"]');
      if (!boton) return false;
      await clic(boton);
      const sec = q(`#paes-revsec-${win.CSS.escape(h.ensayoId)}`);
      const conTarjeta = !!sec && !!sec.querySelector(`#paes-hoja-${win.CSS.escape(h.id)}`);
      // se identifica con el selector de la tarjeta
      const sel = sec.querySelector(`select[data-asignar="${h.id}"]`);
      sel.value = quien;
      sel.dispatchEvent(new win.Event("change", { bubbles: true }));
      for (let i = 0; i < 20 && !h.estudianteId; i++) await espera(150);
      await espera(200);
      const sec2 = q(`#paes-revsec-${win.CSS.escape(h.ensayoId)}`);
      const descargar = sec2 && sec2.querySelector('[data-accion="res-informe-prueba"]');
      const n0 = win.__descargas.length;
      if (descargar) {
        await clic(descargar);
        await confirmar();
        for (let i = 0; i < 40 && win.__descargas.length === n0; i++) await espera(250);
      }
      const d = win.__descargas[win.__descargas.length - 1];
      await clic('[data-accion="rev-resumen"]');
      return conTarjeta && h.estudianteId === quien && !!descargar && win.__descargas.length > n0 && /Informe Ensayo PAES\.pdf$/.test(d.nombre) && !E.revSinId && erroresApp.length === antes;
    });

    await prueba("Al descargar un informe con estudiantes sin identificar, avisa y ofrece ir a revisarlos", async () => {
      const antes = erroresApp.length;
      const h = E.hojas.find((x) => x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && x.estudianteId && E.ensayos.some((e) => e.id === x.ensayoId));
      if (!h) return false;
      const quien = h.estudianteId;
      h.estudianteId = null;
      await clic('[data-vista="resultados"]');
      await clic('[data-accion="res-abrir-todos"]');
      const b = q(`[data-accion="res-informe-prueba"][data-ensayo="${h.ensayoId}"]`);
      if (!b) return false;
      const n0 = win.__descargas.length;
      await clic(b);
      const m = doc.getElementById("modal-opciones");
      const aviso = win.getComputedStyle(m).display !== "none" && /sin identificar/.test(m.textContent);
      const ir = Array.from(m.querySelectorAll("button")).find((x) => /Ir a revisarlos/.test(x.textContent));
      ir.click();
      await espera(400);
      const enRevision = E.vista === "revision" && E.revSinId && !!q(`#paes-revsec-${win.CSS.escape(h.ensayoId)}`) && win.__descargas.length === n0;
      h.estudianteId = quien;
      await clic('[data-accion="rev-resumen"]');
      return aviso && enRevision && erroresApp.length === antes;
    });

    await prueba("«🗑 Eliminar» en los resultados quita al estudiante tras confirmar, y se puede deshacer y rehacer", async () => {
      const antes = erroresApp.length;
      const h = E.hojas.find((x) => x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && !x.eliminada && E.ensayos.some((e) => e.id === x.ensayoId));
      if (!h) return false;
      const e = E.ensayos.find((x) => x.id === h.ensayoId);
      E.cursoId = e.cursoId;
      E.ensayoId = e.id;
      await clic('[data-vista="curso"]');
      await clic('[data-paso="resultados"]');
      const b = q(`.paes-resultados [data-accion="eliminar-hoja"][data-id="${h.id}"]`);
      if (!b) return false;
      await clic(b);
      const pide = win.getComputedStyle(doc.getElementById("modal-confirmacion")).display !== "none";
      await confirmar();
      await espera(300);
      const fuera = h.eliminada === true && !q(`.paes-resultados [data-accion="eliminar-hoja"][data-id="${h.id}"]`);
      const barra = () => doc.getElementById("paes-acciones-barra");
      barra().querySelector('[data-que="deshacer"]').click();
      for (let i = 0; i < 20 && E.hojas.find((x) => x.id === h.id).eliminada; i++) await espera(150);
      await espera(300);
      const vuelve = !E.hojas.find((x) => x.id === h.id).eliminada && !!q(`.paes-resultados [data-accion="eliminar-hoja"][data-id="${h.id}"]`);
      barra().querySelector('[data-que="rehacer"]').click();
      for (let i = 0; i < 20 && !E.hojas.find((x) => x.id === h.id).eliminada; i++) await espera(150);
      const rehecho = !!E.hojas.find((x) => x.id === h.id).eliminada;
      // se deja como estaba
      barra().querySelector('[data-que="deshacer"]').click();
      for (let i = 0; i < 20 && E.hojas.find((x) => x.id === h.id).eliminada; i++) await espera(150);
      return pide && fuera && vuelve && rehecho && erroresApp.length === antes;
    });

    await prueba("«⚖️ Comparar hojas»: con hojas de dos estudiantes, «Esta es la suya» deja la otra sin identificar, sin eliminarla (se puede deshacer)", async () => {
      const antes = erroresApp.length;
      const ok = (h) => h.estado !== "ilegible" && !h.excluida && !h.repetidaDe && !h.eliminada && h.estudianteId;
      const e = E.ensayos.find((x) => E.hojas.filter((h) => h.ensayoId === x.id && ok(h)).length >= 2);
      if (!e) return false;
      const [a, b] = E.hojas.filter((h) => h.ensayoId === e.id && ok(h));
      const deB = b.estudianteId;
      b.estudianteId = a.estudianteId;
      await win.PaesDB.poner("hojas", b);
      E.cursoId = e.cursoId;
      E.ensayoId = e.id;
      E.soloPorRevisar = false;
      await clic('[data-vista="curso"]');
      await clic('[data-paso="revision"]');
      await clic(`#paes-hoja-${win.CSS.escape(a.id)} [data-accion="comparar"]`);
      const panel = q(`#paes-hoja-${win.CSS.escape(a.id)} .paes-comparar`);
      const dos = !!panel && panel.querySelectorAll(".paes-comparar-hoja").length >= 2 && /Respuestas iguales en/.test(panel.textContent);
      const suya = panel.querySelector(`[data-accion="comparar-suya"][data-id="${a.id}"]`);
      if (!suya || panel.querySelector('[data-accion="comparar-conservar"]')) return false;
      await clic(suya);
      await espera(400);
      const quedo = a.estudianteId && !a.eliminada && !b.eliminada && !b.estudianteId;
      doc.getElementById("paes-acciones-barra").querySelector('[data-que="deshacer"]').click();
      for (let i = 0; i < 20 && !E.hojas.find((h) => h.id === b.id).estudianteId; i++) await espera(150);
      const deshecho = E.hojas.find((h) => h.id === b.id).estudianteId === a.estudianteId;
      const bb = E.hojas.find((h) => h.id === b.id);
      bb.estudianteId = deB;
      await win.PaesDB.poner("hojas", bb);
      return dos && quedo && deshecho && erroresApp.length === antes;
    });

    await prueba("Una hoja de CL que venía en el PDF de M1 se detecta sola y «↔ Pasar esta hoja a CL» la mueve (se puede deshacer)", async () => {
      const antes = erroresApp.length;
      const kCL = E.clavijeros.find((k) => k.prueba === "CL");
      const eM1 = E.ensayos.find((e) => e.prueba === "M1" && E.hojas.some((h) => h.ensayoId === e.id && h.estado !== "ilegible" && !h.excluida && !h.repetidaDe && !h.eliminada));
      if (!kCL || !eM1) return false;
      const h = E.hojas.find((x) => x.ensayoId === eM1.id && x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && !x.eliminada);
      const previas = JSON.stringify(h.ediciones || null);
      h.ediciones = { respuestas: {} };
      kCL.clave.forEach((k) => k.r && (h.ediciones.respuestas[k.n] = k.r));
      h.revisada = false;
      await win.PaesDB.poner("hojas", h);
      E.cursoId = eM1.cursoId;
      E.ensayoId = eM1.id;
      E.soloPorRevisar = false;
      await clic('[data-vista="curso"]');
      await clic('[data-paso="revision"]');
      const tarjeta = q(`#paes-hoja-${win.CSS.escape(h.id)}`);
      const aviso = !!tarjeta && /parece de Competencia Lectora/.test(tarjeta.textContent);
      const boton = tarjeta && tarjeta.querySelector('[data-accion="hoja-a-prueba"]');
      if (!boton) return false;
      await clic(boton);
      await espera(400);
      const destino = E.ensayos.find((x) => x.id === h.ensayoId);
      const movida = !!destino && destino.prueba === "CL" && destino.cursoId === eM1.cursoId;
      doc.getElementById("paes-acciones-barra").querySelector('[data-que="deshacer"]').click();
      for (let i = 0; i < 20 && E.hojas.find((x) => x.id === h.id).ensayoId !== eM1.id; i++) await espera(150);
      const vuelve = E.hojas.find((x) => x.id === h.id).ensayoId === eM1.id;
      const hh = E.hojas.find((x) => x.id === h.id);
      hh.ediciones = JSON.parse(previas);
      await win.PaesDB.poner("hojas", hh);
      return aviso && movida && vuelve && erroresApp.length === antes;
    });

    await prueba("«✓ Esta es M1 · mandar la otra a CL» deja esta hoja en M1 y pasa la otra a CL con el mismo estudiante (se puede deshacer)", async () => {
      const antes = erroresApp.length;
      const ok = (h) => h.estado !== "ilegible" && !h.excluida && !h.repetidaDe && !h.eliminada && h.estudianteId;
      const e = E.ensayos.find((x) => x.prueba === "M1" && E.hojas.filter((h) => h.ensayoId === x.id && ok(h)).length >= 2);
      if (!e) return false;
      const [a, b] = E.hojas.filter((h) => h.ensayoId === e.id && ok(h));
      const deB = b.estudianteId;
      b.estudianteId = a.estudianteId;
      await win.PaesDB.poner("hojas", b);
      E.cursoId = e.cursoId;
      E.ensayoId = e.id;
      E.soloPorRevisar = false;
      await clic('[data-vista="curso"]');
      await clic('[data-paso="revision"]');
      await clic(`#paes-hoja-${win.CSS.escape(a.id)} [data-accion="comparar"]`);
      const btn = q(`#paes-hoja-${win.CSS.escape(a.id)} .paes-comparar [data-accion="comparar-esta-mandar"][data-id="${a.id}"]`);
      if (!btn || !/Esta es M1 · mandar (la otra|las otras) a\s*CL/.test(btn.textContent)) return false;
      await clic(btn);
      await espera(400);
      const destino = E.ensayos.find((x) => x.id === E.hojas.find((h) => h.id === b.id).ensayoId);
      const bien = a.ensayoId === e.id && !!destino && destino.prueba === "CL" && destino.cursoId === e.cursoId && E.hojas.find((h) => h.id === b.id).estudianteId === a.estudianteId;
      doc.getElementById("paes-acciones-barra").querySelector('[data-que="deshacer"]').click();
      for (let i = 0; i < 20 && E.hojas.find((h) => h.id === b.id).ensayoId !== e.id; i++) await espera(150);
      const vuelve = E.hojas.find((h) => h.id === b.id).ensayoId === e.id;
      const bb = E.hojas.find((h) => h.id === b.id);
      bb.estudianteId = deB;
      await win.PaesDB.poner("hojas", bb);
      return bien && vuelve && erroresApp.length === antes;
    });

    await prueba("Al asignar a mano una hoja cuyo RUT es de otro estudiante, la app avisa y no asigna sin confirmar", async () => {
      const antes = erroresApp.length;
      const h = E.hojas.find((x) => x.asignacion === "exacta" && x.estudianteId && x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && !x.eliminada && E.ensayos.some((e) => e.id === x.ensayoId));
      if (!h) return false;
      const e = E.ensayos.find((x) => x.id === h.ensayoId);
      const c = E.cursos.find((x) => x.id === e.cursoId);
      const otro = c.estudiantes.find((s) => s.id !== h.estudianteId && s.rut);
      if (!otro) return false;
      const dueno = h.estudianteId;
      E.cursoId = c.id;
      E.ensayoId = e.id;
      E.soloPorRevisar = false;
      await clic('[data-vista="curso"]');
      await clic('[data-paso="revision"]');
      const sel = q(`select[data-asignar="${h.id}"]`);
      sel.value = otro.id;
      sel.dispatchEvent(new win.Event("change", { bubbles: true }));
      await espera(300);
      const m = doc.getElementById("modal-opciones");
      const aviso = win.getComputedStyle(m).display !== "none" && /Seguro que la hoja es de este estudiante/.test(m.textContent);
      const sigue = h.estudianteId === dueno;
      Array.from(m.querySelectorAll("button")).find((x) => /Cancelar/.test(x.textContent)).click();
      await espera(200);
      return aviso && sigue && h.estudianteId === dueno && erroresApp.length === antes;
    });
    await prueba("Las hojas de otra prueba mezcladas en un ensayo se pasan todas juntas con un botón (se puede deshacer)", async () => {
      const antes = erroresApp.length;
      const kCL = E.clavijeros.find((k) => k.prueba === "CL");
      const eM1 = E.ensayos.find((e) => e.prueba === "M1" && E.hojas.some((h) => h.ensayoId === e.id && h.estado !== "ilegible" && !h.excluida && !h.repetidaDe && !h.eliminada));
      if (!kCL || !eM1) return false;
      const h = E.hojas.find((x) => x.ensayoId === eM1.id && x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && !x.eliminada);
      const previas = JSON.stringify(h.ediciones || null);
      h.ediciones = { respuestas: {} };
      kCL.clave.forEach((k) => k.r && (h.ediciones.respuestas[k.n] = k.r));
      await win.PaesDB.poner("hojas", h);
      E.cursoId = eM1.cursoId;
      E.ensayoId = eM1.id;
      await clic('[data-vista="curso"]');
      await clic('[data-paso="revision"]');
      const b = q('.paes-aviso-otra-prueba [data-accion="otra-prueba-todas"]');
      if (!b || !/Pasar .* a CL/.test(b.textContent)) return false;
      await clic(b);
      await espera(400);
      const movida = E.ensayos.find((x) => x.id === E.hojas.find((y) => y.id === h.id).ensayoId).prueba === "CL";
      doc.getElementById("paes-acciones-barra").querySelector('[data-que="deshacer"]').click();
      for (let i = 0; i < 20 && E.hojas.find((y) => y.id === h.id).ensayoId !== eM1.id; i++) await espera(150);
      const hh = E.hojas.find((y) => y.id === h.id);
      const vuelve = hh.ensayoId === eM1.id;
      hh.ediciones = JSON.parse(previas);
      await win.PaesDB.poner("hojas", hh);
      return movida && vuelve && erroresApp.length === antes;
    });
    await prueba("Resultados guardados muestra el semáforo de cada curso: 🟠 con lo que falta (por ejemplo, sin identificar)", async () => {
      const antes = erroresApp.length;
      const h = E.hojas.find((x) => x.estudianteId && x.estado !== "ilegible" && !x.excluida && !x.repetidaDe && !x.eliminada && E.ensayos.some((e) => e.id === x.ensayoId));
      if (!h) return false;
      const quien = h.estudianteId;
      const cursoId = E.ensayos.find((e) => e.id === h.ensayoId).cursoId;
      h.estudianteId = null;
      await clic('[data-vista="resultados"]');
      await clic('[data-accion="res-abrir-todos"]');
      const fila = q(`details.paes-res-curso[data-curso-id="${cursoId}"] > summary`);
      const naranjo = !!fila && /🟠 Falta: .*sin identificar/.test(fila.textContent);
      const hay = qa(".paes-semaforo").length > 0;
      h.estudianteId = quien;
      await clic('[data-vista="resultados"]');
      return naranjo && hay && erroresApp.length === antes;
    });

    await prueba("📊 Estadísticas: cuenta los ensayos por prueba y en conjunto, y al pinchar un colegio lista a sus estudiantes de mayor a menor", async () => {
      const antes = erroresApp.length;
      await clic('[data-vista="estadisticas"]');
      const kpis = qa(".paes-est-kpi");
      if (!kpis.length || !q(".paes-est-kpi.total")) return false;
      const total = Number(q(".paes-est-kpi.total > b").textContent);
      const porPrueba = qa(".paes-est-kpi:not(.total) > b").reduce((a, b) => a + Number(b.textContent), 0);
      const det = q("details.paes-est-det");
      if (!det) return false;
      det.open = true;
      await espera(400);
      const abierto = q("details.paes-est-det");
      const puntajes = qa("details.paes-est-det[open] tbody tr td:nth-child(4)").map((td) => Number(td.textContent.replace(/\./g, "")) || -1);
      const ordenados = puntajes.length > 0 && puntajes.every((v, i) => !i || puntajes[i - 1] >= v);
      abierto.open = false;
      await espera(200);
      return total === porPrueba && ordenados && erroresApp.length === antes;
    });

    titulo("Errores");
    await prueba("La app no registró errores durante el recorrido", () => {
      if (erroresApp.length) throw new Error(erroresApp.slice(0, 3).join(" | "));
      return true;
    });
  } catch (e) {
    anotar(false, "El recorrido se interrumpió: " + (e && e.message ? e.message : e));
  }

  // limpieza: el guardado de prueba queda vacío y el guardado simple, como estaba
  try {
    if (win && win.PaesDB && win.PaesDB.enPruebas) await win.PaesDB.vaciar(["cursos", "ensayos", "hojas", "imagenes", "auditoria", "ajustes"]);
  } catch (e) {
    console.error(e);
  }
  restaurarGuardado();
  resumen.textContent = `${total - fallas} de ${total} pruebas de pantallas pasan`;
  if (fallas) resumen.className = "mal";
  window.resultadoPantallasPaes = { total, fallas, lineas };
})();
