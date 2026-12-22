import * as THREE from 'three';

export class GhostRepRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.visible = false; // toggled via button

    this._initMaterials();
    this._initIdealBones();
  }

  _initMaterials() {
    this.ghostJointMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xffd700,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.65,
    });

    this.ghostBoneMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xffb800,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.4,
      wireframe: true
    });

    this.sphereGeo = new THREE.SphereGeometry(0.02, 12, 12);
    this.cylinderGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 8);
    this.jointSpheres = {};
    this.boneCylinders = [];
  }

  _initIdealBones() {
    this.BONE_PAIRS = [
      ["pelvis", "left_hip"], ["pelvis", "right_hip"],
      ["left_hip", "left_knee"], ["right_hip", "right_knee"],
      ["left_knee", "left_ankle"], ["right_knee", "right_ankle"],
      ["pelvis", "spine1"], ["spine1", "neck"],
      ["neck", "left_shoulder"], ["neck", "right_shoulder"],
      ["left_shoulder", "left_elbow"], ["right_shoulder", "right_elbow"],
      ["left_elbow", "left_wrist"], ["right_elbow", "right_wrist"]
    ];
  }

  updateGhost(joints3D) {
    if (!this.visible || !joints3D) return;

    // Synthesize "ideal" clean posture from current frame:
    // If knees had valgus, remove medial displacement and enforce knees out over toes!
    const ghostJoints = JSON.parse(JSON.stringify(joints3D));

    if (ghostJoints.left_knee && ghostJoints.left_ankle) {
      // In ideal squat, knee X matches or is slightly lateral to ankle X
      ghostJoints.left_knee[0] = Math.min(ghostJoints.left_knee[0], ghostJoints.left_ankle[0] - 0.03);
    }
    if (ghostJoints.right_knee && ghostJoints.right_ankle) {
      ghostJoints.right_knee[0] = Math.max(ghostJoints.right_knee[0], ghostJoints.right_ankle[0] + 0.03);
    }

    // Enforce neutral spine
    if (ghostJoints.spine1 && ghostJoints.pelvis && ghostJoints.neck) {
      ghostJoints.spine1[2] = (ghostJoints.pelvis[2] + ghostJoints.neck[2]) * 0.5;
    }

    // Update ghost joint spheres
    for (const [name, pos] of Object.entries(ghostJoints)) {
      if (!this.jointSpheres[name]) {
        const sphere = new THREE.Mesh(this.sphereGeo, this.ghostJointMat);
        this.group.add(sphere);
        this.jointSpheres[name] = sphere;
      }
      this.jointSpheres[name].position.set(pos[0], pos[1], pos[2]);
    }

    // Update ghost bones
    let idx = 0;
    for (const [jA, jB] of this.BONE_PAIRS) {
      if (ghostJoints[jA] && ghostJoints[jB]) {
        const pA = new THREE.Vector3(...ghostJoints[jA]);
        const pB = new THREE.Vector3(...ghostJoints[jB]);
        const dist = pA.distanceTo(pB);

        if (dist > 1e-4) {
          if (!this.boneCylinders[idx]) {
            const cyl = new THREE.Mesh(this.cylinderGeo, this.ghostBoneMat);
            this.group.add(cyl);
            this.boneCylinders.push(cyl);
          }
          const b = this.boneCylinders[idx];
          b.visible = true;
          const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
          b.position.copy(mid);
          b.scale.set(1, dist, 1);
          const dir = new THREE.Vector3().subVectors(pB, pA).normalize();
          const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          b.setRotationFromQuaternion(quat);
          idx++;
        }
      }
    }

    for (let i = idx; i < this.boneCylinders.length; i++) {
      this.boneCylinders[i].visible = false;
    }
  }

  setVisible(visible) {
    this.visible = visible;
    this.group.visible = visible;
  }
}
