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
