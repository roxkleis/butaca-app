# Butaca · Guía de mantenimiento

## Rakuten Viki e iQIYI

Los dos carruseles comparten el selector Películas / Series. Viki usa el orden de vistas recientes que expone su catálogo público. La respuesta puede variar por región. iQIYI usa el ranking internacional de películas y el Top 10 global semanal de dramas chinos. El Worker actualiza los datos con caché de 12 horas. Los cuatro archivos de respaldo están en `public/platform-snapshots/`.

Al abrir una tarjeta, Butaca busca una coincidencia única por título y año cuando está disponible. La ficha habitual muestra la disponibilidad según JustWatch Argentina. Si la coincidencia no es inequívoca, la ficha ofrece una búsqueda directa del título en JustWatch Argentina.

[Commit de la integración](https://github.com/roxkleis/butaca-app/commit/d2c05db8ad641c36d7de208810ba5250bd0402fe)

## Versión publicada el 28 de noviembre de 2026

La portada conserva los dos carruseles generales y agrega cinco por servicio para Argentina. Un selector alterna películas y series. Cada fila muestra hasta diez títulos disponibles por suscripción, con portada, acceso a la ficha y puntuaciones cuando están disponibles. El orden refleja la popularidad según la fuente consultada.

| Entorno | Referencia |
|---|---|
| Producción | https://butaca-personal.pages.dev |
| Proyecto Cloudflare Pages | butaca-personal · Direct Upload · rama main |
| Despliegue verificado | c3a14e2b-f963-4239-802a-d0d90f3a9c45 |
| Commit publicado | [5654c40](https://github.com/roxkleis/butaca-app/commit/5654c40f6c000b2d1fec45983a8b5374d7db393d) |
| Preview validado | https://3b9ae1ec.butaca-personal.pages.dev |
| Historial del cambio | [PR 1](https://github.com/roxkleis/butaca-app/pull/1) |

## Dónde modificar

- `public/index.html` implementa el selector, la carga progresiva, las tarjetas y el respaldo local. Las puntuaciones se consultan en lotes de cinco.
- `public/_worker.js` atiende `GET /api/platform-trending?provider=netflix&type=movie`. Acepta netflix, disney, max, prime y paramount. El tipo admite movie o tv.
- TMDB resuelve los proveedores de Argentina y consulta Discover con región AR, modalidad flatrate y orden de popularidad descendente. El Worker intenta JustWatch si falla esa consulta o queda vacía. Usa popularTitles con país AR, orden POPULAR y modalidad FLATRATE. Los paquetes son nfx, dnp, mxx, prv y pmp respectivamente. La caché de rankings tiene una duración de 12 horas.
- `public/platform-snapshots/` contiene diez JSON con rankings reales, fecha, identificadores TMDB y portadas de JustWatch. Ante un fallo del endpoint, el navegador carga el archivo correspondiente y muestra su fecha. Para renovar este respaldo, tomar los diez resultados por servicio y tipo, comprobar región, IDs y portadas, y actualizar los JSON junto con el despliegue.
- `public/_routes.json` define el enrutamiento. El Worker deriva consultas anteriores al despliegue fijo `4139e6e9.butaca-personal.pages.dev`. Conservarlo mientras exista esa dependencia. `public/sw.js` gestiona la caché de la PWA.
- Los nombres de los secretos de Producción son `TMDB_READ_TOKEN`, `MDBLIST_API_KEY` y `OMDB_API_KEY`. Sus valores se administran en Cloudflare.

## Qué pasó y cómo comprobar futuros cambios

Las primeras dos versiones devolvían HTTP 502 en las listas por plataforma. Reintentar y admitir dos formatos de credencial resultó insuficiente. La causa exacta del error de TMDB quedó sin confirmar. JustWatch entregó diez títulos para cada combinación y se verificaron ambas fuentes de entrega de la app, el endpoint en vivo y los archivos estáticos.

1. Partir de main y comparar el commit con el que Cloudflare informa en el despliegue activo.
2. Ejecutar `node --test` desde la raíz. En esta entrega pasaron ocho pruebas.
3. Publicar todo el contenido de `public/` en Preview, con index.html y _worker.js en la raíz. Probar las diez combinaciones. Comprobar HTTP 200, región AR, títulos, IDs y portadas. Alternar el selector en el navegador. Simular un 502 del endpoint para comprobar los archivos de respaldo. En esta entrega se verificaron diez tarjetas por fila también con la API bloqueada en la prueba local.
4. Publicar los mismos archivos en Production y registrar el SHA del código. Un merge de GitHub por sí solo no despliega este proyecto. Para carga manual, usar Workers & Pages → butaca-personal → Deployments → Create a new deployment → Production. Para carga por API, obtener el JWT de upload-token del proyecto, usarlo en check-missing, upload y upsert-hashes, verificar los hashes y crear el deployment con manifest, _worker.js, _routes.json, rama y SHA. El 403 observado en check-missing se resolvió usando el JWT de carga del proyecto.
5. Verificar la URL canónica, las diez respuestas y el estado success. Si hace falta revertir, elegir el último despliegue funcional desde el historial de Pages.

## Documentación histórica anterior a esta entrega

# Butaca

Butaca permite buscar películas y series, consultar sus puntuaciones y ver en qué plataformas están disponibles en Argentina. [Abrir Butaca](https://butaca-personal.pages.dev/).

## Vista previa local

Desde esta carpeta, ejecutá `node preview.mjs` con Node.js 24 y abrí [Butaca](http://127.0.0.1:4310/). Buscá *VisionQuest* en **Series**.

La vista local cruza los archivos oficiales de episodios y puntuaciones de IMDb por identificador de episodio. Los archivos se descargan a la carpeta temporal y se renuevan cada 24 horas. La primera consulta puede demorar mientras se descargan. Los episodios recientes pueden aparecer sin nota hasta la próxima actualización. [Archivos de IMDb para uso personal](https://data.imdb.com/non-commercial-datasets/).

Para verificar el código del servidor, ejecutá `node --test`.

## Cloudflare Pages

El directorio **public** contiene la interfaz recuperada y la función que consulta las puntuaciones de IMDb por temporada vía OMDb. Configurá `OMDB_API_KEY` como secreto del entorno de vista previa en **butaca-personal**, y cargá **public** en ese entorno con **Direct Upload**. La clave se usa en el servidor. Probá el gráfico en la vista previa con la clave real antes de promover el cambio. [Clave de OMDb](https://www.omdbapi.com/apikey.aspx), [carga directa en Pages](https://developers.cloudflare.com/pages/get-started/direct-upload/).

El código original de las funciones de búsqueda, fichas y disponibilidad no estaba disponible. El nuevo despliegue depende de que se conserve el despliegue `b96bba2f`, al que delega esas consultas. Podés revertir la actualización desde el historial de Cloudflare Pages. [Despliegue de referencia](https://b96bba2f.butaca-personal.pages.dev), [reversión en Pages](https://developers.cloudflare.com/pages/configuration/rollbacks/).


## Más populares por plataforma (Argentina)

La rama de esta función se basa en la interfaz recuperada del despliegue de producción del **17/11/2026** para preservar los carruseles genéricos y las puntuaciones compactas actuales.

La portada incorpora cinco carruseles horizontales con **hasta 10 títulos cada uno**: Netflix, Disney+, HBO Max, Prime Video y Paramount+. Un control común permite alternar entre películas y series; las listas se cargan cuando se aproximan a la pantalla para mantener buena velocidad.

### API de popularidad

La ruta nueva es \`GET /api/platform-trending?provider=netflix&type=movie\`.

- \`provider\`: \`netflix\`, \`disney\`, \`max\`, \`prime\` o \`paramount\`.
- \`type\`: \`movie\` o \`tv\`.
- Utiliza el secreto **TMDB_READ_TOKEN** desde el servidor, nunca desde el navegador.
- Resuelve los identificadores de proveedores en TMDB por **Argentina (AR)**; Paramount+ puede tener múltiples variantes.
- Consulta \`discover/movie\` o \`discover/tv\` con \`watch_region=AR\`, \`with_watch_monetization_types=flatrate\` y \`sort_by=popularity.desc\`.
- Cache HTTP/edge **12 horas**. Las calificaciones compactas se obtienen de \`/api/trending-ratings\` en lotes de 5 títulos.
- Se trata de **popularidad según TMDB**, no del ranking oficial de reproducciones de cada proveedor.

### Advertencias antes de desplegar

El proyecto Cloudflare Pages es de **Direct Upload**, por lo que los commits en GitHub **no publican el sitio automáticamente**.

La versión actual en GitHub no contenía los últimos cambios publicados en Cloudflare. El HTML de esta rama sí parte de la versión publicada del 17/11/2026. El Worker de esta rama delega los endpoints existentes a esa versión inmutable, con el objetivo de preservar su comportamiento. El secreto \`TMDB_READ_TOKEN\` está configurado en **producción**, pero debe configurarse también en **preview** para probar los listados antes de publicar.

No promover a producción sin comprobar las APIs heredadas, las puntuaciones y el nuevo listado con el token de TMDB. La rama es apta para revisión; \`main\` permanece sin cambios.
