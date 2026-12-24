import * as THREE from './vendor/three/three.module.js';
import {acquireBuilding, configureBuildingLighting} from './building-model-assets.js?v=3';

export async function loadMapBuilding(model, id) {
  const response = await fetch(model.mapPlacement);
  if (!response.ok) throw Error('Model placement unavailable');
  const placement = await response.json();
  const asset = await acquireBuilding(model.src);
  const scene = new THREE.Scene();
  const placed = new THREE.Group();
  placed.add(asset.scene);
  placed.applyMatrix4(new THREE.Matrix4().set(...placement.model_matrix.flat()));
  scene.add(placed);
  const camera = new THREE.Camera();
  let renderer, disposeLighting;
  const layer = {
    id, type: 'custom', renderingMode: '3d',
    onAdd(map, gl) {
      const origin = maplibregl.MercatorCoordinate.fromLngLat(placement.origin, 0);
      const scale = origin.meterInMercatorCoordinateUnits();
      this.transform = new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z)
        .scale(new THREE.Vector3(scale, -scale, scale))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      renderer = new THREE.WebGLRenderer({canvas: map.getCanvas(), context: gl, antialias: true});
      renderer.autoClear = false;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      disposeLighting = configureBuildingLighting(renderer, scene);
      map.triggerRepaint();
    },
    render(gl, args) {
      const matrix = args.defaultProjectionData?.mainMatrix || args;
      camera.projectionMatrix.fromArray(matrix).multiply(this.transform);
      renderer.resetState();
      renderer.render(scene, camera);
      renderer.resetState();
    },
    onRemove() {
      asset.release();
      disposeLighting?.();
      renderer?.dispose();
    }
  };
  return {layer, placement, dispose: () => asset.release()};
}
