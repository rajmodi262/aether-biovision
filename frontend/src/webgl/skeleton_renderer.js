import * as THREE from 'three';

export class KinematicSkeletonRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.visible = true;

    // Joint pairs for bones
    this.BONE_PAIRS = [
      ["pelvis", "left_hip"],
      ["pelvis", "right_hip"],
      ["pelvis", "spine1"],
      ["spine1", "spine2"],
      ["spine2", "spine3"],
      ["spine3", "neck"],
      ["neck", "head"],
      ["spine3", "left_shoulder"],
      ["spine3", "right_shoulder"],
      ["left_shoulder", "left_elbow"],
      ["right_shoulder", "right_elbow"],
      ["left_elbow", "left_wrist"],
      ["right_elbow", "right_wrist"],
      ["left_hip", "left_knee"],
      ["right_hip", "right_knee"],
      ["left_knee", "left_ankle"],
      ["right_knee", "right_ankle"],
      ["left_ankle", "left_foot"],
      ["right_ankle", "right_foot"]
    ];

    this.jointMeshes = {};
    this.boneMeshes = [];

    this._initMaterials();
  }

  _initMaterials() {
    this.jointMaterial = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.8,
      roughness: 0.2,
      metalness: 0.8
    });

    this.boneMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.25,
      roughness: 0.4,
      metalness: 0.6,
      transparent: true,
      opacity: 0.85
    });

    this.jointSphereGeo = new THREE.SphereGeometry(0.024, 16, 16);
    this.boneCylinderGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 12);
  }

  updateSkeleton(joints3D) {
    if (!joints3D || Object.keys(joints3D).length === 0) return;

    // 1. Update or create joint spheres
    for (const [name, pos] of Object.entries(joints3D)) {
      if (!this.jointMeshes[name]) {
        const sphere = new THREE.Mesh(this.jointSphereGeo, this.jointMaterial);
        this.group.add(sphere);
        this.jointMeshes[name] = sphere;
      }
      this.jointMeshes[name].position.set(pos[0], pos[1], pos[2]);
    }

    // 2. Update bone cylinders
    let boneIdx = 0;
    for (const [jA, jB] of this.BONE_PAIRS) {
      if (joints3D[jA] && joints3D[jB]) {
        const pA = new THREE.Vector3(...joints3D[jA]);
        const pB = new THREE.Vector3(...joints3D[jB]);
        const dist = pA.distanceTo(pB);

        if (dist > 1e-4) {
          if (!this.boneMeshes[boneIdx]) {
            const cylinder = new THREE.Mesh(this.boneCylinderGeo, this.boneMaterial);
            this.group.add(cylinder);
            this.boneMeshes.push(cylinder);
          }

          const bone = this.boneMeshes[boneIdx];
          bone.visible = true;

          // Position at midpoint
          const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
          bone.position.copy(mid);

          // Scale cylinder along Y to match distance
          bone.scale.set(1, dist, 1);

          // Rotate cylinder to align with bone vector
          const dir = new THREE.Vector3().subVectors(pB, pA).normalize();
          const up = new THREE.Vector3(0, 1, 0);
          const quat = new THREE.Quaternion().setFromUnitVectors(up, dir);
          bone.setRotationFromQuaternion(quat);

          boneIdx++;
        }
      }
    }

    // Hide extra bones
    for (let i = boneIdx; i < this.boneMeshes.length; i++) {
      this.boneMeshes[i].visible = false;
    }
  }

  setVisible(visible) {
    this.visible = visible;
    this.group.visible = visible;
  }
}
