import * as THREE from 'three';

export class ParametricMeshRenderer {
  constructor(scene) {
    this.scene = scene;
    this.geometry = new THREE.BufferGeometry();
    this.mesh = null;
    this.wireframeMesh = null;
    this.visible = true;
    this.isWireframeMode = false;

    // Color gradient stops
    this.colorNominal = new THREE.Color(0x00ff9d);
    this.colorWarning = new THREE.Color(0xffb800);
    this.colorCritical = new THREE.Color(0xff0055);

    this._initMesh();
  }

  _initMesh() {
    // Cyber metallic material with vertex colors
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.65,
      roughness: 0.35,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });

    this.wireframeMaterial = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      wireframe: true,
      transparent: true,
      opacity: 0.35,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);

    this.wireframeMesh = new THREE.Mesh(this.geometry, this.wireframeMaterial);
    this.wireframeMesh.visible = false;
    this.scene.add(this.wireframeMesh);
  }

  updateMesh(meshData) {
    if (!meshData || !meshData.vertices || !meshData.faces) return;

    const verts = meshData.vertices;
    const faces = meshData.faces;
    const stress = meshData.vertex_stress || [];

    // Flatten vertices into Float32Array
    const positions = new Float32Array(verts.length * 3);
    const colors = new Float32Array(verts.length * 3);

    for (let i = 0; i < verts.length; i++) {
      positions[i * 3] = verts[i][0];
      positions[i * 3 + 1] = verts[i][1];
      positions[i * 3 + 2] = verts[i][2];

      // Interpolate stress color
      const s = stress[i] !== undefined ? Math.min(Math.max(stress[i], 0), 1) : 0.0;
      const c = new THREE.Color();
      if (s < 0.5) {
        const t = s / 0.5;
        c.copy(this.colorNominal).lerp(this.colorWarning, t);
      } else {
        const t = (s - 0.5) / 0.5;
        c.copy(this.colorWarning).lerp(this.colorCritical, t);
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    // Set or update attributes
    if (!this.geometry.attributes.position || this.geometry.attributes.position.count !== verts.length) {
      this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      // Flatten faces into index
      const indices = [];
      for (let f of faces) {
        indices.push(f[0], f[1], f[2]);
      }
      this.geometry.setIndex(indices);
    } else {
      this.geometry.attributes.position.array.set(positions);
      this.geometry.attributes.position.needsUpdate = true;

      this.geometry.attributes.color.array.set(colors);
      this.geometry.attributes.color.needsUpdate = true;
    }

    this.geometry.computeVertexNormals();
  }

  setWireframeMode(enabled) {
    this.isWireframeMode = enabled;
    this.material.wireframe = enabled;
    this.wireframeMesh.visible = !enabled && this.visible;
  }

  setVisible(visible) {
    this.visible = visible;
    this.mesh.visible = visible;
    if (this.wireframeMesh) {
      this.wireframeMesh.visible = visible && !this.isWireframeMode;
    }
  }
}
