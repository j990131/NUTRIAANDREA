/* ==========================================================================
   INTERACTIVIDAD Y LÓGICA DEL SITIO WEB DE LA NUTRIÓLOGA
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    initMobileMenu();
    initFAQAccordion();
    initRevealLines();
    initDiagnosticoSeguridad();
    initCedula();
    initFormasScroll();
});

/*
 * Esta página puede correr dentro de un marco con una política de seguridad
 * que bloquee conexiones salientes. Cuando eso pasa, el navegador solo dice
 * "Failed to fetch", que no indica la causa. Aquí anotamos la regla concreta
 * para poder mostrarla si el envío falla.
 */
let ultimaReglaBloqueante = null;

function initDiagnosticoSeguridad() {
    document.addEventListener('securitypolicyviolation', evento => {
        ultimaReglaBloqueante = (evento.effectiveDirective || evento.violatedDirective) +
            ' bloquea ' + (evento.blockedURI || 'el destino');
    });
}

/* ==========================================================================
   1. NAVEGACIÓN Y MENÚ MÓVIL
   ========================================================================== */

function initMobileMenu() {
    const menuToggle = document.getElementById('menu-toggle');
    const navMenu = document.getElementById('nav-menu');
    const navLinks = document.querySelectorAll('.nav-link, .nav-btn-mobile');

    if (menuToggle && navMenu) {
        menuToggle.addEventListener('click', () => {
            menuToggle.classList.toggle('active');
            navMenu.classList.toggle('active');
            
            // Animación del botón hamburguesa
            const bars = menuToggle.querySelectorAll('.bar');
            if (menuToggle.classList.contains('active')) {
                bars[0].style.transform = 'rotate(45deg) translate(5px, 5px)';
                bars[1].style.opacity = '0';
                bars[2].style.transform = 'rotate(-45deg) translate(6px, -6px)';
            } else {
                bars[0].style.transform = 'none';
                bars[1].style.opacity = '1';
                bars[2].style.transform = 'none';
            }
        });

        // Cerrar menú al hacer clic en un enlace
        navLinks.forEach(link => {
            link.addEventListener('click', () => {
                menuToggle.classList.remove('active');
                navMenu.classList.remove('active');
                
                const bars = menuToggle.querySelectorAll('.bar');
                bars[0].style.transform = 'none';
                bars[1].style.opacity = '1';
                bars[2].style.transform = 'none';
            });
        });
    }
}

/* ==========================================================================
   2. LISTA DE ESPERA (ENVÍO A HOJA DE CÁLCULO + CORREO)
   ========================================================================== */

/*
 * Pega aquí la URL del Web App de Google Apps Script (termina en /exec).
 * El correo de destino vive dentro del script, nunca en esta página,
 * así que no queda expuesto en el código fuente del sitio.
 */
const WAITLIST_ENDPOINT = 'https://script.google.com/macros/s/AKfycbwb4EPCTvUcDIb_f2WVSxInA_wQH7dARBpYCdSuCaXHwdz6urTJ_EHJgRW2_AlJdD4r/exec';

function handleWaitlist(event) {
    event.preventDefault();

    const form = document.getElementById('waitlist-form');
    const successView = document.getElementById('waitlist-success');
    const successPatient = document.getElementById('success-patient');
    const errorBox = document.getElementById('waitlist-error');
    const submitBtn = document.getElementById('waitlist-submit');

    // La trampa anti-spam solo la rellenan los bots: cortamos en silencio.
    if (form.elements.website.value.trim() !== '') {
        return;
    }

    const payload = {
        // Identificador único del envío: si hay que reintentar, el servidor
        // reconoce el id repetido y no escribe la fila dos veces.
        id: nuevoIdDeEnvio(),
        nombre: form.elements.nombre.value.trim(),
        telefono: form.elements.telefono.value.trim(),
        tipo_consulta: form.elements.tipo_consulta.value,
        motivo: form.elements.motivo.value.trim(),
        origen: window.location.href
    };

    if (!payload.nombre || !payload.telefono || !payload.tipo_consulta || !payload.motivo) {
        return;
    }

    const originalLabel = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = 'Enviando&hellip;';
    errorBox.classList.add('hidden');

    sendWaitlistEntry(payload)
        .then(() => {
            successPatient.textContent = payload.nombre;
            form.classList.add('hidden');
            successView.classList.remove('hidden');
            successView.scrollIntoView({ behavior: 'smooth', block: 'center' });
        })
        .catch(error => {
            const motivo = error && (error.message || error.name) || 'error desconocido';
            const detalle = ' (' + motivo + (ultimaReglaBloqueante ? ' · ' + ultimaReglaBloqueante : '') + ')';
            errorBox.textContent = 'No pudimos guardar tu registro en este momento. ' +
                'Vuelve a intentarlo en unos minutos.' + detalle;
            errorBox.classList.remove('hidden');
        })
        .finally(() => {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalLabel;
        });
}

/** Identificador único por envío, para que un reintento no duplique la fila. */
function nuevoIdDeEnvio() {
    try {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
    } catch (error) { /* navegador sin crypto: seguimos con el respaldo */ }
    return 'r-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

/*
 * Envía el registro al Web App de Apps Script.
 *
 * Se intenta en dos pasos porque esta página puede correr dentro de un marco
 * aislado donde la respuesta del servidor no siempre se puede leer:
 *
 *   1. Petición normal. Es la única que permite leer la respuesta y detectar
 *      un rechazo del servidor (por ejemplo, campos inválidos).
 *   2. Si la primera falla por la política de origen cruzado, se reenvía sin
 *      leer la respuesta. El registro llega igual; el id del paso anterior
 *      evita que se escriba dos veces.
 *
 * Si el entorno bloquea toda conexión saliente (como la vista previa de un
 * editor), ambos pasos fallan y se muestra el error: nunca se confirma un
 * registro que no salió del navegador.
 *
 * En ambos casos usamos application/x-www-form-urlencoded a propósito: es una
 * "simple request", así el navegador no dispara el preflight OPTIONS que
 * Apps Script no responde.
 */
function sendWaitlistEntry(payload) {
    if (!WAITLIST_ENDPOINT || WAITLIST_ENDPOINT.indexOf('http') !== 0) {
        return Promise.reject(new Error('lista de espera sin configurar'));
    }

    const cuerpo = new URLSearchParams(payload);

    return enviarLeyendoRespuesta(cuerpo).catch(error => {
        // Un rechazo explícito del servidor no se reintenta: reenviar no lo arregla.
        if (error && error.rechazoDelServidor) {
            throw error;
        }
        return enviarSinLeerRespuesta(cuerpo);
    });
}

/** Paso 1: petición normal, con lectura de la respuesta. */
function enviarLeyendoRespuesta(cuerpo) {
    // window.fetch y no fetch a secas: garantiza el receptor correcto aunque
    // el entorno haya envuelto la función.
    return window.fetch(WAITLIST_ENDPOINT, { method: 'POST', body: cuerpo })
        .then(response => {
            if (!response.ok) {
                throw new Error('respuesta ' + response.status);
            }
            return response.json().catch(() => ({ ok: true }));
        })
        .then(resultado => {
            if (resultado && resultado.ok === false) {
                const fallo = new Error(resultado.error || 'registro rechazado');
                fallo.rechazoDelServidor = true;
                throw fallo;
            }
            return resultado;
        });
}

/** Paso 2: reenvío sin leer la respuesta, para saltar la política de origen cruzado. */
function enviarSinLeerRespuesta(cuerpo) {
    return window.fetch(WAITLIST_ENDPOINT, { method: 'POST', mode: 'no-cors', body: cuerpo })
        .then(() => ({ ok: true, sinConfirmar: true }));
}

function resetWaitlistForm() {
    const form = document.getElementById('waitlist-form');
    const successView = document.getElementById('waitlist-success');

    form.reset();
    form.classList.remove('hidden');
    successView.classList.add('hidden');
    document.getElementById('waitlist-error').classList.add('hidden');
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ==========================================================================
   3. ACORDEÓN DE PREGUNTAS FRECUENTES (FAQ)
   ========================================================================== */

function initFAQAccordion() {
    const faqItems = document.querySelectorAll('.faq-item');

    faqItems.forEach(item => {
        const question = item.querySelector('.faq-question');
        
        if (question) {
            question.addEventListener('click', () => {
                const isActive = item.classList.contains('active');
                
                // Cerrar todas las demás preguntas primero
                faqItems.forEach(otherItem => {
                    otherItem.classList.remove('active');
                });

                // Alternar el estado de la pregunta actual
                if (!isActive) {
                    item.classList.add('active');
                }
            });
        }
    });
}



/* ==========================================================================
   4. APARICIÓN AL HACER SCROLL (LÍNEA POR LÍNEA)
   ========================================================================== */

/*
 * Dos tipos de elementos aparecen al entrar en pantalla:
 *   - data-reveal-lines: el texto se parte en líneas, y cada línea sube y
 *     aparece después de la anterior.
 *   - data-reveal-block: la pieza completa (botones, tarjetas) aparece de una vez.
 * Todo pasa por una misma fila de espera, así que el orden es natural:
 * etiqueta → título → párrafo línea por línea → botones.
 */
const PASO_ENTRE_LINEAS = 240;   // ms entre una línea y la siguiente
const ESPERA_MAXIMA = 2000;      // tope de espera en la fila: al bajar rápido no se acumula retraso

let filaLibreEn = 0;

function initRevealLines() {
    const elementos = Array.from(document.querySelectorAll('[data-reveal-lines], [data-reveal-block]'));
    if (!elementos.length) return;

    const menosMovimiento = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (menosMovimiento || !('IntersectionObserver' in window)) return;

    elementos.forEach(el => {
        if (el.hasAttribute('data-reveal-lines')) partirEnPalabras(el);
    });
    // El estado oculto se aplica sin transición: si se animara, lo que ya está
    // en pantalla se desvanecería hacia afuera antes de volver a aparecer
    const raiz = document.documentElement;
    raiz.classList.add('rl-preparando', 'rl-activo');
    void raiz.offsetHeight;   // obliga al navegador a aplicar el estado oculto ya
    raiz.classList.remove('rl-preparando');

    const observador = new IntersectionObserver(entradas => {
        entradas
            .filter(entrada => entrada.isIntersecting)
            .map(entrada => entrada.target)
            // Orden del documento: lo que está antes aparece primero
            .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1)
            .forEach(el => {
                observador.unobserve(el);
                mostrar(el);
            });
    // Basta con que el elemento asome por encima del 92 % de la pantalla.
    // Con un umbral de porcentaje, un bloque pegado al borde inferior (como los
    // botones del hero en móvil) nunca llegaba a mostrarse sin hacer scroll.
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });

    // Las líneas dependen de la tipografía final: esperamos a que cargue
    esperarTipografia().then(() => elementos.forEach(el => observador.observe(el)));
}

/** Resuelve cuando cargó la tipografía, o a los 800 ms como máximo. */
function esperarTipografia() {
    const tope = new Promise(resolve => setTimeout(resolve, 800));
    const fuentes = document.fonts && document.fonts.ready ? document.fonts.ready : tope;
    return Promise.race([fuentes, tope]);
}

/** Programa la aparición de un elemento al final de la fila. */
function mostrar(el) {
    const ahora = performance.now();
    let inicio = Math.max(ahora, filaLibreEn);
    if (inicio - ahora > ESPERA_MAXIMA) inicio = ahora + ESPERA_MAXIMA;

    const lineas = el.hasAttribute('data-reveal-lines') ? agruparEnLineas(el) : [[el]];
    const espera = inicio - ahora;

    lineas.forEach((linea, k) => {
        const retraso = Math.round(espera + k * PASO_ENTRE_LINEAS) + 'ms';
        linea.forEach(nodo => { nodo.style.transitionDelay = retraso; });
    });

    filaLibreEn = inicio + lineas.length * PASO_ENTRE_LINEAS;
    el.classList.add('rl-visible');
}

/*
 * Agrupa las palabras por la línea visual en que quedaron. Compara el centro
 * vertical de cada palabra, con tolerancia de media línea, para que un ícono
 * más chico no se cuente como línea aparte.
 */
function agruparEnLineas(el) {
    const lineas = [];
    let centroLinea = null;
    let tolerancia = 0;

    el.querySelectorAll('.rw').forEach(palabra => {
        const caja = palabra.getBoundingClientRect();
        const centro = caja.top + caja.height / 2;
        if (centroLinea === null || Math.abs(centro - centroLinea) > tolerancia) {
            lineas.push([]);
            centroLinea = centro;
            tolerancia = Math.max(4, caja.height / 2);
        }
        lineas[lineas.length - 1].push(palabra);
    });
    return lineas;
}

/*
 * Envuelve cada palabra del elemento en <span class="rw">, respetando las
 * etiquetas internas (negritas, íconos). Los espacios quedan como texto,
 * así que copiar y leer con lector de pantalla no cambia.
 * Es idempotente: si el elemento ya se partió, devuelve lo que hay.
 */
function partirEnPalabras(el) {
    if (el.dataset.revealListo === '1') {
        return Array.from(el.querySelectorAll('.rw'));
    }

    const nodosTexto = [];
    const recorrido = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (recorrido.nextNode()) nodosTexto.push(recorrido.currentNode);

    nodosTexto.forEach(nodo => {
        if (!nodo.textContent.trim()) return;
        const fragmento = document.createDocumentFragment();
        nodo.textContent.split(/(\s+)/).forEach(parte => {
            if (!parte) return;
            if (/^\s+$/.test(parte)) {
                fragmento.appendChild(document.createTextNode(parte));
                return;
            }
            const palabra = document.createElement('span');
            palabra.className = 'rw';
            palabra.textContent = parte;
            fragmento.appendChild(palabra);
        });
        nodo.replaceWith(fragmento);
    });

    // Los íconos aparecen junto con las palabras
    el.querySelectorAll('i').forEach(icono => icono.classList.add('rw'));
    el.dataset.revealListo = '1';

    // querySelectorAll devuelve el orden del documento: el orden de lectura
    return Array.from(el.querySelectorAll('.rw'));
}


/* ==========================================================================
   5. CÉDULA PROFESIONAL (VISOR CON MARCA DE AGUA)
   ========================================================================== */

/*
 * El botón del pie es un enlace a la imagen: si el navegador no tiene
 * <dialog>, la abre directamente. Si lo tiene, la muestra en un visor
 * encima de la página. Tocar la imagen acerca justo donde se tocó, para
 * leer la letra chica en el celular; otro toque la vuelve a mostrar completa.
 */
function initCedula() {
    const boton = document.getElementById('cedula-btn');
    const dialogo = document.getElementById('cedula-dialog');
    if (!boton || !dialogo || typeof dialogo.showModal !== 'function') return;

    const visor = document.getElementById('cedula-visor');
    const imagen = document.getElementById('cedula-img');

    boton.addEventListener('click', evento => {
        evento.preventDefault();
        visor.classList.remove('ampliada');
        dialogo.showModal();
        visor.scrollTo(0, 0);
    });

    document.getElementById('cedula-cerrar').addEventListener('click', () => dialogo.close());

    // Un clic en el fondo oscuro (fuera del visor) también cierra
    dialogo.addEventListener('click', evento => {
        if (evento.target === dialogo) dialogo.close();
    });

    imagen.addEventListener('click', evento => {
        const caja = imagen.getBoundingClientRect();
        const x = (evento.clientX - caja.left) / caja.width;
        const y = (evento.clientY - caja.top) / caja.height;
        const ampliar = !visor.classList.contains('ampliada');

        visor.classList.toggle('ampliada', ampliar);
        if (ampliar) {
            // Centra en el visor el punto que se tocó
            visor.scrollLeft = x * imagen.clientWidth - visor.clientWidth / 2;
            visor.scrollTop = y * imagen.clientHeight - visor.clientHeight / 2;
        }
    });
}


/* ==========================================================================
   6. FORMAS DECORATIVAS: MÁS MOVIMIENTO AL HACER SCROLL
   ========================================================================== */

/*
 * Las formas flotan todo el tiempo con una animación CSS. Además, cada forma
 * con data-parallax se desplaza y gira según dónde está su sección en la
 * pantalla. El valor es la velocidad: positivo, la forma va más lento que la
 * página (parece estar al fondo); negativo, va más rápido.
 * El resultado se escribe en --deco-y y --deco-r, que el CSS aplica con las
 * propiedades translate y rotate: se suman a la flotación sin pisarla.
 * Con «reducir movimiento» activado en el dispositivo no se aplica.
 */
const PARALAJE_TOPE_PX = 200;     // desplazamiento máximo, hacia arriba o hacia abajo
const PARALAJE_TOPE_GRADOS = 12;  // giro máximo
const PARALAJE_GIRO = 0.05;       // grados por cada píxel que se aleja la sección del centro

function initFormasScroll() {
    const formas = Array.from(document.querySelectorAll('[data-parallax]'));
    if (!formas.length) return;

    const menosMovimiento = window.matchMedia ?
        window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    // Se mide la sección y no la forma: la forma se mueve, la sección no
    const secciones = formas.map(forma => forma.closest('section') || forma.parentElement);
    let pendiente = false;

    function actualizar() {
        pendiente = false;
        const quieto = menosMovimiento && menosMovimiento.matches;
        const centroPantalla = window.innerHeight / 2;
        // En pantallas angostas el recorrido es menor, para no tapar el texto
        const escala = Math.min(1, Math.max(0.45, window.innerWidth / 1200));

        formas.forEach((forma, i) => {
            if (quieto) {
                forma.style.removeProperty('--deco-y');
                forma.style.removeProperty('--deco-r');
                return;
            }
            const caja = secciones[i].getBoundingClientRect();
            // Positiva si la sección todavía está abajo; negativa si ya pasó
            const distancia = caja.top + caja.height / 2 - centroPantalla;
            const velocidad = parseFloat(forma.dataset.parallax) || 0;
            const y = limitar(-distancia * velocidad * escala, PARALAJE_TOPE_PX);
            const giro = limitar(distancia * velocidad * PARALAJE_GIRO, PARALAJE_TOPE_GRADOS);
            forma.style.setProperty('--deco-y', y.toFixed(1) + 'px');
            forma.style.setProperty('--deco-r', giro.toFixed(2) + 'deg');
        });
    }

    // Un cálculo por cuadro como máximo, aunque el scroll dispare muchos eventos
    function pedirCuadro() {
        if (pendiente) return;
        pendiente = true;
        requestAnimationFrame(actualizar);
    }

    window.addEventListener('scroll', pedirCuadro, { passive: true });
    window.addEventListener('resize', pedirCuadro);
    if (menosMovimiento && menosMovimiento.addEventListener) {
        menosMovimiento.addEventListener('change', pedirCuadro);
    }
    actualizar();
}

function limitar(valor, tope) {
    return Math.max(-tope, Math.min(tope, valor));
}
