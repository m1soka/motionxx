// Compartido por la interfaz estática y las pruebas de Node.
const signal = (() => {
    const MIN_SAMPLES = 10;
    const MAX_SAMPLES = 200;

    function readPitch(value) {
        // Algunos firmwares serializan números como texto.
        if (typeof value === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) {
            value = Number(value);
        }
        if (!Number.isFinite(value)) {
            throw new TypeError('Se esperaba una lectura numérica de pitch.');
        }
        return value;
    }

    function createFilter() {
        let lastFiltered = 0;
        const movAvgBuffer = [];
        const alpha = 0.12;
        const windowSize = 7;

        return function applyFilters(raw) {
            const lowFiltered = alpha * readPitch(raw) + (1 - alpha) * lastFiltered;
            lastFiltered = lowFiltered;
            movAvgBuffer.push(lowFiltered);
            if (movAvgBuffer.length > windowSize) {
                movAvgBuffer.shift();
            }
            return movAvgBuffer.reduce((a, b) => a + b, 0) / movAvgBuffer.length;
        };
    }

    function generateIdealCurve(N = 100) {
        const maxPitch = 30;
        const minPitch = -30;
        const amplitude = maxPitch - minPitch;
        const ideal = [];
        for (let i = 0; i < N; i++) {
            const t = i / (N - 1);
            const angle = 2 * Math.PI * t;
            ideal.push((1 - Math.cos(angle)) * amplitude / 2 + minPitch);
        }
        return ideal;
    }

    function demoSamples() {
        // Una repetición determinista con variaciones suaves antes de filtrar.
        return generateIdealCurve(125).map((pitch, i) =>
            0.9 * pitch + 3 * Math.sin(i / 5) + 1.5 * Math.sin(i / 2)
        );
    }

    function classify(error) {
        if (error > 20) return 'Alta';
        if (error > 10) return 'Media';
        return 'Baja';
    }

    function analyzeRep(savedPitch) {
        if (!Array.isArray(savedPitch) || savedPitch.length < MIN_SAMPLES) {
            throw new RangeError('Se requieren al menos 10 muestras.');
        }

        // Validar incluso los puntos que no se seleccionan al remuestrear.
        const samples = Array.from(savedPitch, readPitch);
        const ideal = generateIdealCurve();
        const scaled = [];
        let sumError = 0;
        for (let i = 0; i < ideal.length; i++) {
            const index = Math.floor(i * (samples.length / ideal.length));
            scaled.push(samples[index]);
            sumError += Math.abs(scaled[i] - ideal[i]);
        }
        const error = sumError / ideal.length;
        return { ideal, scaled, error, deviation: classify(error) };
    }

    return { MIN_SAMPLES, MAX_SAMPLES, createFilter, generateIdealCurve, demoSamples, classify, analyzeRep };
})();

if (typeof module !== 'undefined') module.exports = signal;
