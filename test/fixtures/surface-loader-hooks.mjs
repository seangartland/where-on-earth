// Node module-resolution hooks for the surface harness: maps the importmap
// specifiers index.html declares onto vendor/, and swaps the WebGL-owning
// scene.js for a stub. Everything else in src/ loads untouched.
const root = new URL('../../', import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') return { url: new URL('vendor/three/build/three.module.js', root).href, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: new URL(`vendor/three/examples/jsm/${specifier.slice('three/addons/'.length)}`, root).href, shortCircuit: true };
  if (specifier === 'topojson-client') return { url: new URL('vendor/topojson-client/src/index.js', root).href, shortCircuit: true };
  if (specifier === './scene.js' && context.parentURL?.includes('/src/globe/')) {
    return { url: new URL('test/fixtures/surface-scene-stub.mjs', root).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
