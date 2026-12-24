import * as THREE from './vendor/three/three.module.js';
import {OrbitControls} from './vendor/three/OrbitControls.js';
import {acquireBuilding, configureBuildingLighting} from './building-model-assets.js?v=3';

export async function mountPreview(frame, model) {
  const asset = await acquireBuilding(model.src);
  if (!frame.isConnected) { asset.release(); throw Error('Preview closed'); }
  let disposeLighting, renderer, controls, resizeObserver, removalObserver, animation;
  let disposed = false;
  const scene = new THREE.Scene();
  const gridObjects = [];
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animation);
    resizeObserver?.disconnect();
    removalObserver?.disconnect();
    controls?.dispose();
    for (const object of gridObjects) { object.geometry.dispose(); object.material.dispose(); }
    asset.release();
    disposeLighting?.();
    renderer?.dispose();
  };
  try {
    scene.add(asset.scene);
    const ground = new THREE.Box3().setFromObject(asset.scene).min.y - 0.004;
    for (const [divisions, color] of [[80, 0xa8adb3], [16, 0x8d939a]]) {
      const grid = new THREE.GridHelper(8, divisions, color, color);
      grid.position.y = ground;
      scene.add(grid); gridObjects.push(grid);
    }
    for (const [points, color] of [
      [[[-4, ground + 0.001, 0], [4, ground + 0.001, 0]], 0xa16464],
      [[[0, ground + 0.001, -4], [0, ground + 0.001, 4]], 0x688e71]
    ]) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({color}));
      scene.add(line); gridObjects.push(line);
    }
    renderer = new THREE.WebGLRenderer({antialias: true, alpha: false});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(0xc4c7cb);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    disposeLighting = configureBuildingLighting(renderer, scene);
    const canvas = renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', model.alt || 'Interactive 3D building reconstruction');
    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.rotateSpeed = 0.65;
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.minDistance = 0.85;
    controls.maxDistance = 4.5;
    controls.minPolarAngle = THREE.MathUtils.degToRad(10);
    controls.maxPolarAngle = Math.PI / 2;
    let interacting = false, lastInteraction = 0, previous = performance.now();
    const autoRotating = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    controls.addEventListener('start', () => { interacting = true; lastInteraction = performance.now(); });
    controls.addEventListener('end', () => { interacting = false; lastInteraction = performance.now(); });
    const reset = () => {
      controls.enableDamping = false;
      controls.update();
      const [azimuth, polar, radius] = (model.cameraOrbit || '315deg 55deg 2.25m').split(' ').map(parseFloat);
      controls.target.set(0, 0, 0);
      camera.position.setFromSpherical(new THREE.Spherical(radius, THREE.MathUtils.degToRad(polar), THREE.MathUtils.degToRad(azimuth)));
      controls.update();
      controls.enableDamping = true;
      lastInteraction = performance.now();
    };
    canvas.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(event.key)) return;
      event.preventDefault();
      const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      if (event.key === 'ArrowLeft') spherical.theta -= Math.PI / 18;
      if (event.key === 'ArrowRight') spherical.theta += Math.PI / 18;
      if (event.key === 'ArrowUp') spherical.phi -= Math.PI / 36;
      if (event.key === 'ArrowDown') spherical.phi += Math.PI / 36;
      if (event.key === '+' || event.key === '=') spherical.radius *= 0.9;
      if (event.key === '-') spherical.radius /= 0.9;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi, controls.minPolarAngle, controls.maxPolarAngle);
      spherical.radius = THREE.MathUtils.clamp(spherical.radius, controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
      lastInteraction = performance.now(); controls.update();
    });
    frame.replaceChildren(canvas);
    const resize = () => {
      const width = frame.clientWidth, height = frame.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height; camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resizeObserver = new ResizeObserver(resize); resizeObserver.observe(frame);
    removalObserver = new MutationObserver(() => { if (!frame.isConnected) dispose(); });
    removalObserver.observe(frame.closest('.building-panel') || document.body, {childList: true, subtree: true});
    reset(); resize();
    renderer.render(scene, camera);
    const animate = now => {
      if (disposed) return;
      if (!frame.isConnected) { dispose(); return; }
      const delta = Math.min((now - previous) / 1000, 0.1); previous = now;
      if (frame.checkVisibility() && !document.hidden) {
        if (autoRotating && !interacting && now - lastInteraction > 2500) {
          camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(5) * delta).add(controls.target);
        }
        controls.update(); renderer.render(scene, camera);
      }
      animation = requestAnimationFrame(animate);
    };
    animation = requestAnimationFrame(animate);
    return {reset, dispose};
  } catch (error) { dispose(); throw error; }
}
