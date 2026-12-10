/* builds ring layouts off the main thread */
const v = self.location.search;   // the app's version, so a new version never mixes with cached old files
importScripts('clipper.js' + v, 'geom.js' + v, 'tabs.js' + v);
onmessage = e => {
  const {id, shape, rod, size, blend, spin} = e.data;
  try { postMessage({id, r: rod === 'custom' ? Geom.buildForSize(shape, size, TABS.centre.ext, blend, spin)
                                             : Geom.buildForRod(shape, rod, TABS.centre.ext, blend, spin)}); }
  catch (err) { postMessage({id, error: String(err)}); }
};
