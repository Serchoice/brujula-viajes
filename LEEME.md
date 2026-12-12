# Brújula Viajes 2.4 — app de escritorio para Windows 10/11

## Instalar
- **BrujulaViajes-Instalador-2.4.0.exe**: doble clic → Siguiente → Instalar. Crea acceso directo en el escritorio y en el menú Inicio. No necesita permisos de administrador. Se desinstala desde *Configuración → Aplicaciones*.
- **BrujulaViajes-Portable-2.4.0.exe**: no se instala; doble clic y funciona (útil para probar o llevar en un USB).

Como la app no está firmada digitalmente, Windows SmartScreen puede avisar la primera vez: pulsa **"Más información" → "Ejecutar de todas formas"**.

## Qué hace
1. **Cuestionario de viaje** (5 pasos): nombre, fechas, personas, origen, temática, transporte, uno o varios destinos, nacional/internacional, detalles, tipo de alojamiento y servicios, precios mín./máx., estancia mínima, habitaciones, rutas por la naturaleza, restaurantes y presupuesto.
2. **Buscadores** con tus datos ya rellenados (alojamiento, trenes, vuelos, coche de alquiler, actividades). Se abren en un navegador dentro de la app para reservar; el botón **"➕ Guardar en mi viaje"** apunta la opción y su precio.
3. **Ruta y gasolina**: km y tiempo por tramo, mapa de Google Maps, y coste de combustible con el precio medio real del día (Ministerio).
4. **Viaje temático** (terror, misterio, medieval, cine, gastronomía, vino, naturaleza, Navidad, arte u otra): imprescindibles, rutas con guía, dónde comer, y en terror: escape rooms, pasajes del terror y espectáculos.
5. **Rutas y naturaleza**: cascadas, monumentos naturales, miradores, senderos… con distancia, longitud máxima, a pie/coche y dificultad.
6. **Restaurantes y bares**: distancia, teléfono, carta/web, vegano/vegetariano/sin gluten/sin lactosa, aptos para niños, y búsquedas por precio.
7. **Presupuesto** y **informes** (resumen, detallado y para agente de viajes) en **PDF o Word**, o impresos.
8. **Cupones**: busca códigos y promociones del destino en foros, webs de cupones, blogs y redes.
9. **Chollos e ideas**: ofertas recientes y buscadores "a cualquier lugar".
10. Lista de equipaje editable (con informe para imprimir y tachar), tiempo en destino, copia de seguridad.

## Cómo instalar esta versión
- **Instalador**: doble clic en **UNIR-E-INSTALAR.bat**. Une las 5 partes y abre el instalador, que actualiza la versión que ya tienes (tus viajes se conservan).
- **Portátil**: doble clic en **UNIR-Y-ABRIR-PORTATIL.bat**.

## Novedades 2.4
- **Fotos de los alojamientos sin clave de SerpApi**: los resultados de OpenStreetMap no traen fotos, así que la app busca la foto de portada de la web de cada alojamiento (o la de Wikidata o Wikimedia Commons). Mientras la busca, y si no tiene, se ve un mapa con su ubicación en lugar del icono. Las fotos se guardan 30 días para no volver a buscarlas. Con la clave de SerpApi siguen saliendo las fotos de Google Hoteles.
- **Booking siempre rellenado**: si Booking no reconoce el nombre exacto de un alojamiento, borraba el destino, las fechas y los niños. Ahora la app lo detecta y vuelve a buscar sola con un nombre simplificado y, si tampoco, con la localidad, siempre con tus fechas, adultos, niños y edades. Te avisa abajo cuando el alojamiento no está en Booking (por ejemplo, los Paradores).
- Los tipos de OpenStreetMap salen en español (“Casa de huéspedes / pensión” en vez de “Guest_house”).

## Novedades 2.3
- **Informe detallado como el itinerario de Tragacete**: en Informes, el “Informe detallado” se exporta ahora en PDF con el mismo diseño: portada con el título, las fechas y los viajeros; “Tu escapada de un vistazo” (fechas, alojamiento, viaje y presupuesto, el tiempo en una frase y la agenda de cada día); “El tiempo” con la previsión por franjas y qué significa para el plan; una página por día con su horario (trayectos, paradas, visitas, excursiones, comidas, hotel), amanecer y atardecer; “Dónde comer”; “Qué ver” con el plan B; y “Antes de salir” con equipaje, mini-retos para los niños, presupuesto, comprobaciones, teléfonos útiles y enlaces. Lleva pie con el título y el número de página. También en Word, Ver e Imprimir.
- **La app te pregunta lo necesario**: botón “🧭 Preparar itinerario” (y se abre solo la primera vez que exportas). Pregunta el título, los nombres de los viajeros, desde dónde y a qué hora salís y volvéis, las paradas del camino, las horas de entrada y salida del alojamiento y de las comidas, qué comen los niños o si hay alergias, el plan B si hace mal tiempo, mini-retos y otras comprobaciones o teléfonos. Con eso propone el horario de cada día con lo que has elegido, y puedes cambiar horas, textos, añadir o quitar cosas. Lo que dejes en blanco se rellena con valores habituales.
- **El tiempo**: si faltan 14 días o menos, se consulta la previsión al exportar; si falta más, se muestran como referencia los datos reales de esas fechas del año pasado.

## Novedades 2.2
- **Reservar con todo ya rellenado**: el botón “🛎️ Reservar ahora” (ahora también en la tabla de alojamiento del Resumen) abre Booking con la localidad, el nombre del alojamiento, las fechas (las de su parada si la ruta tiene varias), adultos, niños con sus edades y habitaciones. Los enlaces de ofertas de Booking y Airbnb que vienen de Google Hoteles también se completan con tus fechas y viajeros. Comprobado en Booking: aparecen el destino, las fechas y “2 adultos · 2 niños” ya puestos.
- **Niños y sus edades**: en el primer paso del cuestionario indicas cuántos de los viajeros son niños y la edad de cada uno. Se usan para rellenar Booking, Airbnb, Kayak, Google Hoteles, Skyscanner y los vuelos, y en las búsquedas automáticas de hoteles y vuelos (los precios dependen de la edad). Aparecen también en los informes.
- **Resultados de alojamiento al estilo Booking**: cada resultado de “Búscalo por mí” se ve como una ficha de Booking: foto, nombre y estrellas, nota sobre 10 con su texto (“Muy bien 8,2”) y número de comentarios, localidad con enlace al mapa y distancia al centro, servicios, tipo de alojamiento y lo que incluye (dormitorios, baños, camas, para cuántas personas), precio total para tus noches y tu grupo, con el precio habitual tachado cuando hay oferta, y el botón “Ver disponibilidad”, que abre ese alojamiento en Booking ya rellenado. Los datos vienen de Google Hoteles (Booking no ofrece sus datos a otras apps).

## Novedades 2.1
- **Informes corregidos**:
  - En el informe detallado, en Traslados solo aparece la opción que has elegido (antes salían todas). En el resto de categorías también sale solo lo elegido o reservado; si en alguna aún no has elegido nada, se muestran las opciones guardadas. El informe para la agencia sigue mostrando todas las alternativas.
  - Coche de alquiler a 0 €: pasaba porque las agencias que encuentra “Búscalo por mí” no traen precio y se guardaban con 0 €. Ahora, al pulsar “⭐ Elegir” en una opción sin precio, la app te pregunta cuánto cuesta (con el botón “Comparar precios” a mano). Las que siguen sin precio aparecen como “Precio pendiente”, nunca como 0 €, con un botón “💶 Poner precio”.
  - Traslados a 0 €: al elegir el coche de alquiler como traslado se guardaba un gasto de 0 € porque la gasolina ya estaba en otra partida. Ahora el traslado muestra su importe real (alquiler + gasolina, p. ej. 378 € + gasolina) y explica en qué partidas se suma, sin contarlo dos veces. Si el coche elegido aún no tiene precio, la app te lo pide. Los viajes que ya tenías se corrigen solos al abrir la app.
- **Ideas de actividades investigadas** (pestaña Viaje temático, para cualquier temática): con el botón “🔎 Investigar ideas” la app busca a fondo en eventos, webs de entradas (GetYourGuide, Civitatis, Tiqets, Fever, Atrápalo, Viator), foros (Reddit, Tripadvisor, Los Viajeros, Minube), redes sociales (Instagram, TikTok, Facebook), noticias, blogs de todo el mundo (también en inglés) y YouTube. Lee las páginas más prometedoras para sacar precios y te muestra cada idea con precio (o aproximado, convertido a euros), botón de entradas, imágenes, vídeos y la fuente. “➕ Añadir al viaje” la guarda en Actividades con su precio. Usa unas 8 búsquedas de SerpApi y el resultado se guarda en el viaje.
- **Nueva temática “🕵️ Misterio y enigmas”**: imprescindibles por destino, escape rooms, cenas con misterio, juegos de detectives y rutas de leyendas. Todas las temáticas tienen además enlaces a foros, redes, noticias y recomendaciones internacionales.
- **Alojamiento → servicios**: elige si los servicios son **preferentes** (salen primero los alojamientos que los tienen) u **obligatorios** (solo alojamientos con todos ellos). “Personas por habitación” ahora dice “Personas por habitación, si buscas un hotel”.
- **Cuestionario**: puedes pinchar en los botones de arriba (1. El viaje, 2. Destino y transporte…) para ir a cualquier paso sin usar Siguiente/Anterior. Al guardar se revisan todos los pasos.
- **Viajes en avión**: la pestaña “Ruta y gasolina” pasa a ser “✈️ Distancia y vuelo”, con solo los km en avión y el tiempo de vuelo habitual (y la duración del vuelo elegido). Si alquilas coche en destino, ahí sigue el cálculo de su gasolina.
- **“O búscalo tú en las webs”** es ahora un desplegable (cerrado por defecto) en Alojamiento, Vuelos, Alquiler coche y Actividades. La app recuerda si lo dejas abierto.
- **Restaurantes y bares → 🎭 Locales temáticos**: filtro para buscar solo restaurantes, bares y cafés temáticos (terror, fantasía, cine, misterio u otra temática que escribas). Se marcan con la etiqueta “🎭 Temático” y salen primero.
- **Equipaje**: añade lo que quieras (también con Enter) y quita cualquier elemento con ✕ (se puede recuperar). La lista va por grupos (documentación, ropa, aseo, tecnología…).
- **Informe “🧳 Lista de equipaje”** (en Informes y en la pestaña Equipaje): para imprimir o exportar a PDF/Word, con casillas vacías para tachar a mano y líneas en blanco para añadir cosas.
- **Copia de seguridad y punto de restauración**: el código de la v2.0 está guardado en GitHub (repositorio privado brujula-viajes, rama v2.0-restauracion) y la v2.1 en la rama principal.

## Novedades 2.0
- **Ruta y gasolina con Google Maps**: el mapa de la ruta es ahora un mapa de Google Maps dentro de la app, con el recorrido (incluidas las paradas y la vuelta). Se puede mover, hacer zoom y ver en satélite. No necesita clave. Aparece en cuanto hay origen y destino. Si algún día Google no cargara, el botón "Ver mapa alternativo" muestra el mapa abierto de antes.
- **Nueva pestaña "🎟️ Cupones"** (junto a Restaurantes y bares). Con el botón "Buscar cupones" la app:
  - Busca en Google publicaciones del último año sobre cupones, códigos promocionales, 2x1 y descuentos del destino: alojamiento, actividades y entradas, restaurantes, tarjetas turísticas y bonos oficiales.
  - Mira en foros (Reddit, Forocoches, Los Viajeros, Tripadvisor, Mediavida, Minube), webs de cupones (Chollometro, Groupon, Atrápalo, Cuponation, Picodi), blogs, webs oficiales de turismo y publicaciones abiertas de Instagram, Facebook, X y TikTok.
  - Busca también cupones del alojamiento, actividades, restaurantes y coche que ya hayas elegido en el viaje.
  - Lee cada página a fondo (hasta 24), saca los códigos, el descuento y la fecha de caducidad, y los clasifica: **Vigente** (con fecha de caducidad aún válida), **Probable** (publicado en los últimos 3 meses o repetido en varias fuentes), **Dudoso** (antiguo, sin fecha, caduca antes del viaje o no menciona tu destino) y **Caducado**.
  - Te da un resumen con lo más prometedor, cada cupón con su fuente, tipo de fuente y fecha, botón para copiar el código, ver la fuente y "Guardar en mi viaje". Al final, la lista de todas las publicaciones revisadas.
  - Usa la clave de SerpApi de Ajustes. Cada búsqueda gasta entre 8 y 14 consultas (el plan gratis tiene 250 al mes).
  - Límites: Instagram, Facebook y TikTok no dejan leer sus páginas, así que de ellas solo se ve el texto que Google tiene indexado. Ningún buscador puede garantizar que un código siga activo: pruébalo al pagar.

## Novedades 1.9
- Rutas con varias paradas: en el cuestionario indicas cuántas noches duermes en cada parada (0 = solo de paso, sin pernoctar). En Alojamiento la búsqueda va parada a parada: primero la primera, con sus fechas y el precio de sus noches, luego la siguiente. Las paradas sin noche no piden alojamiento. El Resumen muestra cada alojamiento con su parada, fechas y noches.
- Nuevos tipos de alojamiento: pensión y hostal.
- Viajes en avión: ya no aparece la pestaña Trenes.
- Buscadores de webs externas (por ejemplo Sixt al teclear el lugar de recogida): no salían sugerencias porque el navegador de la app se identificaba como Chrome pero sus "señas" internas decían otra cosa, y los sistemas antirrobots de esas webs bloqueaban las sugerencias. Ahora se presenta como Chrome de forma coherente. Si alguna web siguiera fallando, en Ajustes puedes marcar "Abrir las webs en mi navegador normal".
- Traslados: nueva opción "Coche de alquiler (recogida en el aeropuerto o estación)" hasta el alojamiento, y "Tu coche + aparcamiento" para ir de casa al aeropuerto.
- Ruta y gasolina: en viajes en avión o tren, nuevo apartado "Gasolina del coche de alquiler" que calcula los km desde el aeropuerto o estación de destino hasta el alojamiento (y por todas las paradas) y la vuelta, más los km extra que pongas. Se suma al presupuesto.

## Novedades 1.8
- Al editar una opción (actividad, alojamiento, etc.) puedes poner el precio en otra moneda (yenes, dólares, libras…). La app lo convierte a euros con el cambio del día del Banco Central Europeo y guarda el precio original en las notas.
- Navegador de la app: menú "🇪🇸 Traducir al español" (o Ctrl+T, o clic derecho) para ver traducida cualquier página, por ejemplo en japonés. Pulsándolo otra vez vuelves al original. También puedes traducir solo el texto seleccionado.
- Vuelos: tiempo aproximado de vuelo entre los aeropuertos elegidos, y en cada vuelo encontrado el tiempo de vuelo y el total con escalas. Aparece también en el Resumen y en los informes.

## Novedades 1.7
- Corregida la localización de lugares: antes se tomaba el primer resultado del mundo y, si el servidor principal fallaba, el de respaldo podía dar otro país (p. ej. Granada de Nicaragua). Ahora, en viajes nacionales solo se buscan lugares de España y en internacionales se prioriza el más relevante. Al abrir la app se borran los lugares guardados con el método antiguo y se recalculan las rutas afectadas. Afecta a km, aeropuertos, distancias, tiempo y restaurantes de cualquier destino.
- Aeropuertos: en viajes nacionales solo se proponen aeropuertos españoles y los códigos se revisan al cambiar el destino.
- Resumen: cada alojamiento aparece una sola vez (con precio por noche y total) y no se cuenta dos veces en el presupuesto. Elegir de nuevo el mismo alojamiento ya no lo duplica.
- Resumen e informes: con coche propio no aparecen transporte ni traslados. Las actividades muestran los km desde el alojamiento.
- Km de ida, km de vuelta y total estimado en Resumen, Ruta e informes.
- Combustible por defecto: 8 l/100 km y 1,29 €/l (se cambia en Ajustes).
- Arreglado el tiempo en destino, que no se cargaba.

## Novedades 1.6
- Se quita la pestaña "Presupuesto": todo está en "Resumen", incluida la gestión de opciones y gastos (al final de la pestaña).
- Resumen: la gasolina se calcula sola (ruta por carretera y precio medio oficial del día) y se suma al total aproximado, con el detalle de km, litros y €/l.
- Con coche propio también desaparece "Alquiler coche".
- Restaurantes: la búsqueda empieza por Tripadvisor (resultados dentro de la app, completados con teléfono, dirección y distancia de Google Maps). Los enlaces a Tripadvisor se abren en tu navegador habitual, porque Tripadvisor bloquea los navegadores integrados.

## Novedades 1.5
- Alojamiento: opción "Solo en la localidad" o "Con alrededores" (10, 25 o 50 km), filtro por tipo (casas rurales, hoteles, cabañas, campings, apartamentos, pensiones y hostales), localidad y km al destino bajo cada foto, y resultados de Tripadvisor (con su valoración).
- Restaurantes: opción "Solo en la localidad" o "Incluir alrededores".
- Actividades: botón "Comprar entradas" (web oficial, GetYourGuide, Tiqets, Civitatis, Tripadvisor o teléfono) y "Ya tengo las entradas" para apuntar el precio como gasto fijo.
- Ficha de excursión: si al vídeo o blog le faltan datos, la app busca la excursión en otras webs y en el mapa, contrasta los datos y rellena la respuesta más probable (marcada como "≈ contrastado"). Incluye el aparcamiento más próximo.
- "Informes" pasa a ser la última pestaña, después de "Resumen". Si viajas en coche propio desaparecen Vuelos, Trenes y Traslados.

## Novedades 1.4
- Actividades: buscador por palabras o nombres ("castillo", "museo del Prado"…) y nuevo filtro "Lugares de interés" (monumentos, miradores, castillos, ruinas).
- Excursiones y rutas de naturaleza: los km y minutos en coche se calculan desde el alojamiento elegido o reservado. Al elegir otro alojamiento se recalculan solos (también hay un botón "Recalcular km desde mi alojamiento").
- Alojamiento: botón "Reservar alojamiento ahora" al aprobarlo, con las ofertas encontradas (precio por web), la web oficial, Booking.com, Google Hoteles y el teléfono. "Ya lo he reservado" lo marca como gasto fijo.
- Versión portátil (sin instalación) además del instalador.

## Novedades 1.3
- Alojamiento: filtros (precio máximo por noche primero, orden por precio/valoración/servicios, valoración mínima) y búsqueda por nombre con disponibilidad en las fechas o fines de semana más cercanos.
- Vídeos y blogs: botones "Ver" y "Elegir". "Elegir" crea una ficha de excursión (cómo llegar, distancia, duración, desnivel, dificultad, si es familiar, acceso) que va al resumen y al informe detallado.
- Plan de desayunos, comidas y cenas por día, con restaurantes asignados y estimación del resto.
- Resumen al final, con teléfonos, direcciones, distancias y gastos fijos/aproximados.
- Más robustez si OpenStreetMap está saturado: más servidores, reintentos, caché de 7 días y, con clave de SerpApi, Google Maps como alternativa.

## Novedades 1.2
- **🚗 Alquiler de coche automático**: la app busca agencias en el punto de recogida (aeropuerto, estación o ciudad) y compara precios totales.
- **✈️ Aeropuertos automáticos**: elige el aeropuerto más adecuado cerca del origen y del destino y te muestra alternativas.
- **🚕 Traslados**: de casa al aeropuerto/estación y de allí al alojamiento: distancia, opciones (taxi, tren, metro, autobús), tiempo y precio aproximado, con recomendación y tu visto bueno. Se suman al presupuesto y salen en el informe detallado.

## Novedades 1.1
- **🤖 Búscalo por mí**: la app busca alojamientos, vuelos, actividades y restaurantes con precios reales y tú los apruebas (✅ Aprobar / ⭐ Elegir).
- **🔎 Investigar**: busca rutas y lugares en YouTube, blogs y artículos.
- Requiere una clave gratuita de SerpApi (250 búsquedas/mes): Ajustes → "Clave de SerpApi". Sin clave, alojamientos y actividades se buscan en OpenStreetMap (sin precios).
- Varios tipos de alojamiento a la vez.
- En el navegador interno: clic derecho sobre un enlace → "Guardar este enlace en mi viaje", o "Guardar en mi viaje" en una página de Google para elegir el resultado concreto.
- Los informes incluyen nombre, teléfono y dirección de lo elegido.

## Datos
Todo se guarda en tu PC (`%APPDATA%\brujula-viajes\brujula-datos.json`). Ajustes → Copia de seguridad.

## Desarrollo
```
npm install
npm start              # ejecutar en modo desarrollo
npm run dist:win       # generar el ejecutable (en Windows)
```
