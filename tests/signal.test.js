const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeRep, classify, createFilter, generateIdealCurve, demoSamples } = require('../signal.js');

test('el filtro conserva el promedio de las últimas siete salidas del paso bajo', () => {
    const input = Array(8).fill(10);
    const expected = input.map((_, i) => 10 * (1 - 0.88 ** (i + 1)));
    const output = input.map(createFilter());
    assert.equal(output[0], 1.2);
    assert.ok(Math.abs(output[7] - expected.slice(1).reduce((a, b) => a + b) / 7) < 1e-12);
    assert.equal(createFilter()('10'), output[0]);
});

test('una lectura inválida no contamina el estado del filtro', () => {
    const filter = createFilter();
    for (const value of [null, true, [], '', ' ', '0x10', '1.5°', undefined, NaN, Infinity]) {
        assert.throws(() => filter(value), TypeError);
    }
    assert.equal(filter(10), 1.2);
});

test('nueve muestras se rechazan y diez se remuestrean a cien puntos', () => {
    const ramp = Array.from({ length: 10 }, (_, i) => i);
    assert.throws(() => analyzeRep(ramp.slice(1)), RangeError);
    assert.deepEqual(analyzeRep(ramp).scaled, ramp.flatMap(value => Array(10).fill(value)));
});

test('se validan incluso los índices que omite el remuestreo', () => {
    const values = Array(200).fill(0);
    values[1] = NaN;
    assert.throws(() => analyzeRep(values), TypeError);
});

test('la referencia recorre los dos extremos y coincide consigo misma', () => {
    assert.deepEqual(generateIdealCurve(3), [-30, 30, -30]);
    assert.equal(analyzeRep(generateIdealCurve()).error, 0);
});

test('el error absoluto no cancela desvíos de signo opuesto', () => {
    const shifted = generateIdealCurve().map((v, i) => v + (i % 2 ? 12 : -12));
    assert.equal(analyzeRep(shifted).error, 12);
});

test('los límites usan el valor sin redondear', () => {
    for (const [error, expected] of [
        [9.999, 'Baja'], [10, 'Baja'], [10.001, 'Media'],
        [19.999, 'Media'], [20, 'Media'], [20.001, 'Alta']
    ]) {
        assert.equal(classify(error), expected);
        const shifted = generateIdealCurve().map(v => v + error);
        assert.equal(analyzeRep(shifted).deviation, expected);
    }
});

test('la demo produce la misma repetición con un filtro nuevo en cada captura', () => {
    assert.equal(demoSamples().length, 125);
    const run = () => analyzeRep(demoSamples().map(createFilter()));
    const result = run();
    assert.deepEqual(result, run());
    assert.equal(result.error.toFixed(2), '11.13');
    assert.equal(result.deviation, 'Media');
});
