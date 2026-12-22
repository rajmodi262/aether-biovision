import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class WebGLScene {
  constructor(containerElement) {
    this.container = containerElement;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060a);
    this.scene.fog = new THREE.FogExp2(0x04060a, 0.15);

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      45,
      this.container.clientWidth / this.container.clientHeight,
      0.1,
      50
    );
    this.camera.position.set(0, 1.2, 3.2);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // Orbit Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.target.set(0, 0.9, 0);
    this.controls.maxPolarAngle = Math.PI / 2 + 0.05; // don't go below floor
    this.controls.minDistance = 0.8;
    this.controls.maxDistance = 8.0;

    this._setupLighting();
    this._setupCyberGrid();

    // Resize handler
    window.addEventListener('resize', () => this.onResize());
  }

  _setupLighting() {
    const ambient = new THREE.AmbientLight(0x223344, 1.2);
    this.scene.add(ambient);

    const dirLight1 = new THREE.DirectionalLight(0x00e5ff, 2.0);
    dirLight1.position.set(3, 4, 3);
    dirLight1.castShadow = true;
    this.scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x9d4edd, 1.2);
    dirLight2.position.set(-3, 2, -2);
    this.scene.add(dirLight2);

    const pointLight = new THREE.PointLight(0x00ff9d, 1.5, 6);
    pointLight.position.set(0, 0.2, 0);
    this.scene.add(pointLight);
  }

  _setupCyberGrid() {
    // Holographic Circular / Polar Cyber Grid
    const gridHelper = new THREE.GridHelper(6, 24, 0x00e5ff, 0x1a2638);
    gridHelper.position.y = 0;
    this.scene.add(gridHelper);

    // Sub-plane for soft shadows
    const planeGeo = new THREE.PlaneGeometry(10, 10);
    const planeMat = new THREE.ShadowMaterial({ opacity: 0.35 });
    const floorPlane = new THREE.Mesh(planeGeo, planeMat);
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.receiveShadow = true;
    this.scene.add(floorPlane);
  }

  setCameraPreset(viewName) {
    const target = new THREE.Vector3(0, 0.9, 0);
    this.controls.target.copy(target);

    switch (viewName) {
      case 'sagittal': // Side view (X axis)
        this.camera.position.set(3.0, 1.0, 0.0);
        break;
      case 'frontal': // Front view (Z axis)
        this.camera.position.set(0.0, 1.0, 3.2);
        break;
      case 'top': // Overhead 45 degrees
        this.camera.position.set(0.0, 3.5, 1.5);
        break;
      case 'orbit':
      default:
        this.camera.position.set(1.8, 1.4, 2.6);
        break;
    }
    this.camera.lookAt(target);
    this.controls.update();
  }

  onResize() {
    if (!this.container) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  render() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
