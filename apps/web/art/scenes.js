// The page in which art/render.mjs makes the still pictures of the models the app draws.
import * as THREE from 'three';
import { fit, light, studio } from '../src/components/scene/engine.js';
import { MODELS } from '../src/components/scene/models.js';

const [W, H, SS] = [1000, 840, 2];
const { r, scene } = studio({ preserveDrawingBuffer: true });
r.setSize(W * SS, H * SS, false);
light(scene, 4096);
window.names = Object.keys(MODELS);
window.draw = (name) => {
  const o = MODELS[name]();
  o.userData.tick?.(0);
  scene.add(o);
  const { c, d } = fit(o, W / H);
  const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 200);
  cam.position.copy(c).addScaledVector(new THREE.Vector3(0, 0.2, 1).normalize(), d);
  cam.lookAt(c);
  r.render(scene, cam);
  scene.remove(o);
  return r.domElement.toDataURL('image/png');
};
window.ready = true;
