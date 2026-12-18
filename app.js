'use strict';

const byId = id => document.getElementById(id);
const modes = document.querySelectorAll('input[name="mode"]');
const demo = signal.demoSamples();
const preview = demo.map(signal.createFilter());
const dataPitch = [];
let capture = null;
let lastAnalysis = null;
let repCount = 0;

function drawGraph(canvas, samples, reference = []) {
    // Dibujar localmente permite abrir la demo sin servidor ni CDN.
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    const theme = getComputedStyle(document.documentElement);
    const color = name => theme.getPropertyValue(name).trim();
    const limit = Math.max(50, Math.ceil(Math.max(...samples.map(Math.abs)) / 10) * 10);
    const startX = 44;
    const endX = width - 8;
    const middle = height / 2;
    const y = value => middle - value / limit * (middle - 10);
    ctx.font = '12px Arial';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color('--muted');

    for (const tick of [-limit, -limit / 2, 0, limit / 2, limit]) {
        ctx.fillText(tick + '°', startX - 10, y(tick));
        ctx.fillStyle = tick ? color('--line') : color('--muted');
        ctx.fillRect(startX, y(tick), endX - startX, 1);
        ctx.fillStyle = color('--muted');
    }

    function plot(values, stroke, dashed) {
        if (!values.length) return;
        ctx.beginPath();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = dashed ? 2 : 3;
        ctx.lineJoin = 'round';
        ctx.setLineDash(dashed ? [6, 6] : []);
        values.forEach((value, i) => {
            const x = startX + i / Math.max(values.length - 1, 1) * (endX - startX);
            ctx.lineTo(x, y(value));
        });
        ctx.stroke();
        if (!dashed) {
            const fill = ctx.createLinearGradient(0, 0, 0, height);
            fill.addColorStop(0, stroke + '50');
            fill.addColorStop(1, stroke + '00');
            ctx.lineTo(endX, height - 10);
            ctx.lineTo(startX, height - 10);
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(values.length === 1 ? startX : endX, y(values.at(-1)), 4, 0, 2 * Math.PI);
            ctx.fillStyle = stroke;
            ctx.fill();
        }
    }
    plot(samples, color('--accent'), false);
    plot(reference, color('--reference'), true);
}

function demoMode() {
    return document.querySelector('input[name="mode"]:checked').value === 'demo';
}

function renderSignal() {
    const isPreview = demoMode() && !capture && !dataPitch.length;
    drawGraph(byId('graph'), isPreview ? preview : dataPitch);
    byId('count').textContent = dataPitch.length;
    byId('pitch').textContent = dataPitch.length ? dataPitch.at(-1).toFixed(1) + '°' : '—';
    byId('source').textContent = isPreview
        ? 'Vista previa de una señal sintética'
        : demoMode() ? 'Muestras simuladas' : 'Últimas 200 muestras del ESP32';
    byId('save').disabled = dataPitch.length < signal.MIN_SAMPLES || (demoMode() && !!capture);
}

function resetRep() {
    capture?.abort();
    capture = null;
    dataPitch.length = 0;
    modes.forEach(mode => mode.disabled = false);
    byId('device').hidden = demoMode();
    byId('ip').disabled = false;
    byId('start').disabled = false;
    byId('start').textContent = demoMode() ? 'Iniciar demo' : 'Iniciar lectura';
    byId('reset').disabled = true;
    byId('state').textContent = demoMode() ? 'Vista previa' : 'En espera';
    byId('status').textContent = demoMode()
        ? 'Prueba una repetición de 125 muestras simuladas sin conectar un sensor.'
        : 'Conecta tu sensor. Puedes guardar la repetición a partir de 10 muestras.';
    renderSignal();
}

function start() {
    if (capture) return;
    const simulated = demoMode();
    let endpoint;
    if (!simulated) {
        try {
            endpoint = new URL(byId('ip').value);
            if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
                throw new Error();
            }
        } catch {
            byId('status').textContent = 'Introduce una URL HTTP o HTTPS sin credenciales.';
            return;
        }
    }
    modes.forEach(mode => mode.disabled = true);
    byId('ip').disabled = true;
    byId('start').disabled = true;
    byId('reset').disabled = false;
    byId('state').textContent = simulated ? 'Simulando' : 'Conectando';
    byId('status').textContent = simulated
        ? 'Simulación en curso. Espera a que termine para guardar.'
        : 'Esperando datos del ESP32…';

    const session = new AbortController();
    capture = session;
    const applyFilters = signal.createFilter();
    renderSignal();

    // Una sola lectura en vuelo. Una respuesta tardía no entra en otra captura.
    async function sample() {
        if (session.signal.aborted) return;
        const started = performance.now();
        try {
            let raw;
            if (simulated) {
                raw = demo[dataPitch.length];
            } else {
                const response = await fetch(endpoint, {
                    signal: AbortSignal.any([session.signal, AbortSignal.timeout(4000)]),
                    cache: 'no-store',
                    credentials: 'omit'
                });
                if (!response.ok) throw new Error();
                raw = (await response.json())?.pitch;
                if (session.signal.aborted) return;
                byId('state').textContent = 'En directo';
                byId('status').textContent = 'Recibiendo datos. Guarda al terminar la repetición.';
            }
            dataPitch.push(applyFilters(raw));
            if (dataPitch.length > signal.MAX_SAMPLES) dataPitch.shift();
        } catch {
            if (session.signal.aborted) return;
            if (dataPitch.length >= signal.MIN_SAMPLES) {
                capture = null;
                byId('state').textContent = 'Interrumpida';
                byId('status').textContent = 'Lectura interrumpida. Guarda las muestras válidas o reinicia la captura.';
            } else {
                resetRep();
                byId('status').textContent = 'Lectura interrumpida. Comprueba la conexión y el campo pitch.';
            }
            return;
        }
        if (simulated && dataPitch.length === demo.length) {
            capture = null;
            byId('state').textContent = 'Demo completa';
            byId('status').textContent = 'Guarda la repetición para ver el análisis.';
        } else {
            setTimeout(sample, Math.max(0, 40 - (performance.now() - started)));
        }
        renderSignal();
    }
    sample();
}

function saveRep() {
    const source = demoMode() ? 'Demo' : 'ESP32';
    lastAnalysis = signal.analyzeRep(dataPitch);
    const error = lastAnalysis.error.toFixed(2) + '°';
    byId('analysisText').hidden = true;
    byId('comparison').hidden = false;
    byId('repSource').textContent = source;
    byId('error').textContent = error;
    byId('deviation').textContent = lastAnalysis.deviation;
    drawGraph(byId('analysisGraph'), lastAnalysis.scaled, lastAnalysis.ideal);
    byId('emptyHistory').hidden = true;
    byId('historyTable').hidden = false;
    const row = byId('historyTable').tBodies[0].insertRow(0);
    for (const value of [++repCount, source, error, lastAnalysis.deviation]) {
        row.insertCell().textContent = value;
    }
    resetRep();
    byId('status').textContent = 'Repetición guardada. Consulta el análisis y el historial más abajo.';
}

byId('start').addEventListener('click', start);
byId('save').addEventListener('click', saveRep);
byId('reset').addEventListener('click', resetRep);
byId('help').addEventListener('click', () => byId('guideTitle').parentElement.showModal());
modes.forEach(mode => mode.addEventListener('change', resetRep));
window.addEventListener('resize', () => {
    renderSignal();
    if (lastAnalysis) drawGraph(byId('analysisGraph'), lastAnalysis.scaled, lastAnalysis.ideal);
});
resetRep();
