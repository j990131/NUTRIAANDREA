/* Interactividad del sitio: barra de progreso, aparición al hacer scroll,
   resaltado de la lista mientras se lee y formulario de solicitud de cita. */

document.addEventListener('DOMContentLoaded', () => {
    initScrollProgress();
    initReveal();
    initReadingHighlight();
    initFloatingCta();
    initBookingForm();
});

function initScrollProgress() {
    const bar = document.getElementById('scroll-progress');
    if (!bar) return;

    const update = () => {
        const scrollable = document.documentElement.scrollHeight - window.innerHeight;
        bar.style.width = scrollable > 0 ? `${(window.scrollY / scrollable) * 100}%` : '0';
    };

    let scheduled = false;
    const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        window.requestAnimationFrame(() => {
            update();
            scheduled = false;
        });
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
}

function initReveal() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add('in-view');
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

    document.querySelectorAll('.reveal, .reveal-stagger').forEach((el) => observer.observe(el));
}

function initReadingHighlight() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            entry.target.classList.toggle('highlighted', entry.isIntersecting);
        });
    }, { rootMargin: '-22% 0px -22% 0px', threshold: 0.1 });

    document.querySelectorAll('.reason-list li').forEach((li) => observer.observe(li));
}

function initFloatingCta() {
    const button = document.getElementById('floating-cta');
    const section = document.getElementById('agendar');
    if (!button || !section) return;

    new IntersectionObserver(([entry]) => {
        button.classList.toggle('is-hidden', entry.isIntersecting);
    }).observe(section);
}

function initBookingForm() {
    const form = document.getElementById('cita-form');
    if (!form) return;

    const status = document.getElementById('cita-estado');
    const submit = form.querySelector('button[type="submit"]');
    const dayOptions = document.getElementById('dias-no');
    const FALLBACK = 'No pudimos enviar tu solicitud. Inténtalo de nuevo o escríbenos a maria.otanez@uabc.edu.mx.';

    const showError = (message) => {
        status.textContent = message;
        status.hidden = false;
    };

    form.querySelectorAll('[name="restriccion"]').forEach((option) => {
        option.addEventListener('change', () => {
            const restricted = option.value === 'restringida';
            dayOptions.hidden = !restricted;
            dayOptions.disabled = !restricted;
        });
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        status.hidden = true;

        if (!dayOptions.disabled) {
            const selected = form.querySelectorAll('[name="dias_no"]:checked').length;
            const total = form.querySelectorAll('[name="dias_no"]').length;
            if (selected === 0) return showError('Marca los días en los que no puedes acudir.');
            if (selected === total) return showError('Deja al menos un día disponible.');
        }

        const endpoint = form.getAttribute('action');
        if (!/^https?:\/\//.test(endpoint)) return showError(FALLBACK);

        submit.disabled = true;
        submit.textContent = 'Enviando…';

        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                body: new URLSearchParams(new FormData(form))
            });
            const result = await response.json();
            if (!result.ok) throw new Error('Solicitud rechazada');

            const name = form.elements.nombre.value.trim().split(/\s+/)[0];
            const success = document.getElementById('cita-exito');
            document.getElementById('cita-nombre').textContent = name;
            document.getElementById('cita-formulario').hidden = true;
            success.hidden = false;
            success.focus();
        } catch {
            showError(FALLBACK);
            submit.disabled = false;
            submit.textContent = 'Enviar solicitud';
        }
    });
}
