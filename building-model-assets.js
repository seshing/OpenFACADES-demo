import * as THREE from './vendor/three/three.module.js';
import {GLTFLoader} from './vendor/three/GLTFLoader.js';

const assets = new Map();
function disposeAsset(scene) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of [object.material].flat().filter(Boolean)) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
}

// Recreate the original neutral studio HDR with three broad softboxes.
// Environment lighting restores the original GLB's PBR response and highlights.
export function configureBuildingLighting(renderer, scene) {
  const width = 512, height = 256;
  const data = new Float32Array(width * height * 4);
  const softboxes = [[35,55,3,.38,[1,.98,.94]],[-105,35,2.4,.55,[.94,.98,1]],[165,25,2,.45,[1,1,1]]].map(([az,el,power,spread,tint]) => {
    const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
    return {direction: [Math.cos(e)*Math.cos(a), Math.sin(e), Math.cos(e)*Math.sin(a)], power, spread, tint};
  });
  for (let y = 0; y < height; y++) {
    const theta = (y + .5) / height * Math.PI;
    for (let x = 0; x < width; x++) {
      const phi = (x + .5) / width * Math.PI * 2;
      const direction = [Math.sin(theta)*Math.cos(phi), Math.cos(theta), Math.sin(theta)*Math.sin(phi)];
      const offset = (y * width + x) * 4;
      data.set([.72,.74,.78,1], offset);
      for (const box of softboxes) {
        const dot = direction.reduce((sum, value, i) => sum + value * box.direction[i], 0);
        const strength = box.power * Math.exp((dot - 1) / box.spread ** 2);
        for (let c = 0; c < 3; c++) data[offset+c] += strength * box.tint[c];
      }
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromEquirectangular(texture);
  generator.dispose(); texture.dispose();
  scene.environment = environment.texture;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.65;
  renderer.resetState();
  return () => { scene.environment = null; environment.dispose(); };
}

export async function acquireBuilding(src) {
  let entry = assets.get(src);
  if (!entry) {
    entry = {refs: 0};
    entry.promise = new GLTFLoader().loadAsync(src).then(gltf => {
      entry.scene = gltf.scene;
      return gltf.scene;
    });
    assets.set(src, entry);
  }
  entry.refs++;
  let scene;
  try { scene = await entry.promise; }
  catch (error) {
    entry.refs--;
    if (assets.get(src) === entry) assets.delete(src);
    throw error;
  }
  const instance = scene.clone(true);
  let released = false;
  return {
    scene: instance,
    release() {
      if (released) return;
      released = true;
      instance.removeFromParent();
      if (--entry.refs === 0) {
        if (assets.get(src) === entry) assets.delete(src);
        disposeAsset(scene);
      }
    }
  };
}
