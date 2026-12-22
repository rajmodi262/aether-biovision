import * as THREE from 'three';

export class OlympicBarbellRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.visible = true;

    this._initBarbellModel();
  }

  _initBarbellModel() {
    // 1. Olympic Barbell Shaft (Length 2.2m, Radius 0.015m)
    const shaftGeo = new THREE.CylinderGeometry(0.014, 0.014, 2.2, 24);
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0xcccccc,
      metalness: 0.9,
      roughness: 0.25,
    });
    this.shaft = new THREE.Mesh(shaftGeo, shaftMat);
    // Orient cylinder horizontally along X-axis
    this.shaft.rotation.z = Math.PI / 2;
    this.shaft.castShadow = true;
    this.group.add(this.shaft);

    // 2. Left & Right Sleeves (50mm diameter = radius 0.025m)
    const sleeveGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.42, 24);
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0xaaaaaa,
      metalness: 0.95,
      roughness: 0.15,
    });

    this.sleeveLeft = new THREE.Mesh(sleeveGeo, sleeveMat);
    this.sleeveLeft.rotation.z = Math.PI / 2;
    this.sleeveLeft.position.set(-0.85, 0, 0);
    this.sleeveLeft.castShadow = true;
    this.group.add(this.sleeveLeft);

    this.sleeveRight = new THREE.Mesh(sleeveGeo, sleeveMat);
    this.sleeveRight.rotation.z = Math.PI / 2;
    this.sleeveRight.position.set(0.85, 0, 0);
    this.sleeveRight.castShadow = true;
    this.group.add(this.sleeveRight);

    // 3. Competition Bumper Plates (Radius 0.225m = 450mm diameter, Thickness 0.05m)
    const plateGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.05, 32);
    // Outer rubber bumper plate (Matte cyber blue/black)
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x113355,
      roughness: 0.7,
      metalness: 0.2,
    });

    // Inner chrome hub
    const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.052, 24);
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.3,
      metalness: 0.9,
      roughness: 0.1,
    });

    // Left Bumper Plate Assembly
    this.plateGroupLeft = new THREE.Group();
    const plateL = new THREE.Mesh(plateGeo, plateMat);
    plateL.rotation.z = Math.PI / 2;
    plateL.castShadow = true;
    const hubL = new THREE.Mesh(hubGeo, hubMat);
    hubL.rotation.z = Math.PI / 2;
    this.plateGroupLeft.add(plateL);
    this.plateGroupLeft.add(hubL);
    this.plateGroupLeft.position.set(-0.92, 0, 0);
    this.group.add(this.plateGroupLeft);

    // Right Bumper Plate Assembly
    this.plateGroupRight = new THREE.Group();
    const plateR = new THREE.Mesh(plateGeo, plateMat);
    plateR.rotation.z = Math.PI / 2;
    plateR.castShadow = true;
    const hubR = new THREE.Mesh(hubGeo, hubMat);
    hubR.rotation.z = Math.PI / 2;
    this.plateGroupRight.add(plateR);
    this.plateGroupRight.add(hubR);
    this.plateGroupRight.position.set(0.92, 0, 0);
    this.group.add(this.plateGroupRight);
  }

  updateBarbell(joints3D, barbellTelemetry) {
    if (!this.visible) return;

    // Position from left and right wrists
    if (joints3D && joints3D.left_wrist && joints3D.right_wrist) {
      const pL = new THREE.Vector3(...joints3D.left_wrist);
      const pR = new THREE.Vector3(...joints3D.right_wrist);

      // Midpoint is the barbell center
      const mid = new THREE.Vector3().addVectors(pL, pR).multiplyScalar(0.5);
      this.group.position.copy(mid);

      // Rotate barbell to match grip line
      const gripVec = new THREE.Vector3().subVectors(pR, pL).normalize();
      const defaultDir = new THREE.Vector3(1, 0, 0); // bar lies along X
      const quat = new THREE.Quaternion().setFromUnitVectors(defaultDir, gripVec);
      this.group.setRotationFromQuaternion(quat);
    } else if (barbellTelemetry && barbellTelemetry.barbell_pos_3d) {
      const bp = barbellTelemetry.barbell_pos_3d;
      this.group.position.set(bp[0], bp[1], bp[2]);
      this.group.rotation.set(0, 0, 0);
    }
  }

  setVisible(visible) {
    this.visible = visible;
    this.group.visible = visible;
  }
}
