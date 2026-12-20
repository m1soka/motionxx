# Motion X · Press de banca

Panel web para visualizar la inclinación de un sensor durante una repetición y comparar su señal filtrada con una curva de referencia. Se puede probar con una señal generada en el navegador o recibir lecturas de un ESP32 por HTTP.

![Panel después de una repetición simulada con su curva de referencia y su historial](docs/demo.png)

## Probar sin hardware

Desde la raíz del repositorio, ejecuta `python3 -m http.server 8000 --bind 127.0.0.1` y abre `http://127.0.0.1:8000/` en un navegador moderno.

1. Con **Demo** seleccionada, pulsa **Iniciar demo**. La vista previa da paso a una captura de 125 muestras sintéticas.
2. Al terminar, pulsa **Guardar repetición**. Verás la curva filtrada junto a la referencia, el error medio y la entrada del historial marcada como Demo.
3. Repite la operación. La misma señal y el mismo estado inicial del filtro producen **11,13°** de error absoluto medio. Este valor caracteriza el ejemplo, sin evaluar a una persona.

El panel se dibuja con Canvas y recursos locales. La demo no consulta un sensor ni descarga bibliotecas externas. El historial vive en memoria y se pierde al recargar.

## Conectar un ESP32

Selecciona **ESP32**, indica la URL de un sensor de confianza y pulsa **Iniciar lectura**. El dispositivo debe aceptar peticiones GET y devolver JSON con la inclinación en grados. Por ejemplo, `{"pitch": -12.5}`. Si se sirve desde otro origen, debe permitir el origen del panel mediante CORS. Los permisos de acceso a la red local dependen del navegador.

Cada lectura espera a la anterior. Se intenta iniciar una petición cada 40 ms, pero la red y el navegador pueden reducir la frecuencia. Tras 4 s sin respuesta, un error HTTP o una lectura inválida, la captura se detiene. Si quedan al menos 10 muestras válidas, aún se pueden guardar. **Reiniciar captura** descarta la lectura actual y conserva el historial. Se puede cambiar de fuente después de guardar o reiniciar.

## Cómo se calcula la desviación

- [signal.js](signal.js) valida el campo `pitch`, aplica un filtro de paso bajo con α = 0,12 y estado inicial cero, y promedia sus últimas siete salidas. Al principio utiliza las disponibles.
- [app.js](app.js) conserva hasta 200 muestras filtradas. Ambas fuentes usan el mismo tratamiento. Cada nueva repetición empieza con un filtro independiente.
- Para comparar dos curvas se toman 100 puntos por índice. Si hay N muestras, el punto i usa el índice `floor(i × N / 100)`. La referencia sigue un coseno que empieza en −30°, alcanza aproximadamente 30° y vuelve a −30°.
- El resultado es la media de las diferencias absolutas entre ambos conjuntos de puntos. Se clasifica antes de redondear. Hasta 10° la desviación es baja, por encima de 10° y hasta 20° es media, y sobre 20° es alta.

Esta métrica depende de la orientación, el retardo del filtro, la frecuencia de muestreo y la selección manual de la repetición. El remuestreo por índice no corrige intervalos irregulares. Los umbrales del prototipo describen la distancia a una señal teórica y carecen de validación clínica o deportiva.

## Verificación

Para ejecutar los casos numéricos se requiere Node.js 24. Las pruebas de interfaz usan Python 3.12, Playwright y Chrome o Chromium. Ejecuta los comandos desde la raíz, con un entorno virtual de Python activo.

```sh
node --test tests/*.test.js
python -m pip install playwright==1.62.0
# Si no tienes Chrome ni Chromium en el PATH
python -m playwright install chromium
python tests/browser.py -v
```

Las pruebas cubren el filtro, entradas inválidas, el mínimo de muestras, el remuestreo, la referencia, los umbrales y la repetibilidad. Playwright levanta un servidor local temporal, ejecuta la demo y comprueba el historial en una página adaptable. También simula respuestas del ESP32 y comprueba que una respuesta tardía después del reinicio no altera la captura siguiente.

**Pendiente de validación física.** Medir la frecuencia efectiva, comprobar la orientación y el montaje del sensor y contrastar las lecturas con el ESP32 real.

## Asistencia de IA

La revisión asistida por IA señaló que una petición pendiente podía entregar datos después de reiniciar la captura. La prueba `test_late_read_after_reset` difiere la entrega de una lectura hasta después del reinicio y comprueba que el contador sigue en cero. La interfaz cancela la sesión y comprueba su estado al recibir la respuesta.

## Qué aprendí

Aprendí a separar el procesamiento de la señal en JavaScript de su representación en un lienzo HTML. Con una señal de entrada conocida puedo comprobar el filtro y la comparación entre curvas sin depender de la conexión al sensor. La desviación por sí sola no mide la calidad del ejercicio.

El código propio se distribuye con [licencia MIT](LICENSE).
