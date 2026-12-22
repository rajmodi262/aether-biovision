import * as THREE from 'three';

export class KinematicVectorOverlays {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.visibleVectors = true;
    this.visibleMidfoot = true;

    this._initMidfootLaser();
    this._initBarbellRibbon();
    this._initValgusVectors();
    this._initGRFVector();
    this._initLumbarMomentArm();
  }

  _initMidfootLaser() {
    // Vertical Laser Reference Plane (Height 2.4m, Width 0.5m)
    const planeGeo = new THREE.PlaneGeometry(0.6, 2.4);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.laserPlane = new THREE.Mesh(planeGeo, planeMat);
    this.laserPlane.position.set(0, 1.2, 0);
    this.group.add(this.laserPlane);

    // Laser border lines
    const edges = new THREE.EdgesGeometry(planeGeo);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.5 });
    this.laserBorder = new THREE.LineSegments(edges, lineMat);
    this.laserBorder.position.set(0, 1.2, 0);
    this.group.add(this.laserBorder);
  }

  _initBarbellRibbon() {
    // 3D Barbell trajectory trail
    this.maxTrailPoints = 120;
    this.trailPositions = new Float32Array(this.maxTrailPoints * 3);
    this.trailGeometry = new THREE.BufferGeometry();
    this.trailGeometry.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));

    this.trailMaterial = new THREE.LineBasicMaterial({
      color: 0xffb800,
      linewidth: 3,
      transparent: true,
      opacity: 0.85
    });

    this.barbellTrailLine = new THREE.Line(this.trailGeometry, this.trailMaterial);
    this.group.add(this.barbellTrailLine);

    // Glowing Barbell Center Marker
    const markerGeo = new THREE.SphereGeometry(0.045, 16, 16);
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xffb800,
      emissive: 0xffb800,
      emissiveIntensity: 0.9,
      metalness: 0.9,
      roughness: 0.1
    });
    this.barbellMarker = new THREE.Mesh(markerGeo, markerMat);
    this.group.add(this.barbellMarker);
  }

  _initValgusVectors() {
    // Left Knee Valgus Arrow
    this.leftValgusArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      0.15,
      0xff0055,
      0.04,
      0.03
    );
    this.leftValgusArrow.visible = false;
    this.group.add(this.leftValgusArrow);

    // Right Knee Valgus Arrow
    this.rightValgusArrow = new THREE.ArrowHelper(
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 0, 0),
      0.15,
      0xff0055,
      0.04,
      0.03
    );
    this.rightValgusArrow.visible = false;
    this.group.add(this.rightValgusArrow);
  }

  _initGRFVector() {
    // Ground Reaction Force (GRF) glowing arrow shooting upwards from ground center
    this.grfArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 0),
      0.5,
      0x00ff9d,
      0.08,
      0.05
    );
    this.grfArrow.visible = false;
    this.group.add(this.grfArrow);
  }

  _initLumbarMomentArm() {
    // 3D Lumbar Moment Arm Line connecting lumbar joint to barbell line
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 0)
    ]);
    const lineMat = new THREE.LineDashedMaterial({
      color: 0xff0055,
      dashSize: 0.04,
      gapSize: 0.02,
      linewidth: 2,
      transparent: true,
      opacity: 0.8
    });
    this.lumbarMomentLine = new THREE.Line(lineGeo, lineMat);
    this.lumbarMomentLine.computeLineDistances();
    this.lumbarMomentLine.visible = false;
    this.group.add(this.lumbarMomentLine);
  }

  updateVectors(telemetry, joints3D) {
    if (!telemetry) return;

    const barbell = telemetry.barbell || {};
    const valgus = telemetry.valgus || {};
    const kinetics = telemetry.kinetics || {};

    // 1. Update Midfoot Laser Plane position
    if (barbell.midfoot_pos_3d) {
      const mf = barbell.midfoot_pos_3d;
      this.laserPlane.position.set(mf[0], 1.2, mf[2]);
      this.laserBorder.position.set(mf[0], 1.2, mf[2]);
    }

    // 2. Update Barbell Marker and Trajectory Ribbon
    if (barbell.barbell_pos_3d) {
      const bp = barbell.barbell_pos_3d;
      this.barbellMarker.position.set(bp[0], bp[1], bp[2]);
    }

    if (barbell.bar_trail && barbell.bar_trail.length > 1) {
      const trail = barbell.bar_trail;
      const count = Math.min(trail.length, this.maxTrailPoints);
      const posArr = this.trailGeometry.attributes.position.array;

      for (let i = 0; i < count; i++) {
        posArr[i * 3] = trail[i][0];
        posArr[i * 3 + 1] = trail[i][1];
        posArr[i * 3 + 2] = trail[i][2];
      }
      this.trailGeometry.setDrawRange(0, count);
      this.trailGeometry.attributes.position.needsUpdate = true;
    }

    // 3. Update Knee Valgus Inward Arrows
    if (joints3D && joints3D.left_knee && valgus.left_valgus_deg > 6.0) {
      const lk = new THREE.Vector3(...joints3D.left_knee);
      this.leftValgusArrow.position.copy(lk);
      const intensity = Math.min(0.3, valgus.left_valgus_deg * 0.015);
      this.leftValgusArrow.setLength(intensity, 0.04, 0.03);
      this.leftValgusArrow.setColor(valgus.left_valgus_deg > 12.0 ? 0xff0055 : 0xffb800);
      this.leftValgusArrow.visible = this.visibleVectors;
    } else {
      this.leftValgusArrow.visible = false;
    }

    if (joints3D && joints3D.right_knee && valgus.right_valgus_deg > 6.0) {
      const rk = new THREE.Vector3(...joints3D.right_knee);
      this.rightValgusArrow.position.copy(rk);
      const intensity = Math.min(0.3, valgus.right_valgus_deg * 0.015);
      this.rightValgusArrow.setLength(intensity, 0.04, 0.03);
      this.rightValgusArrow.setColor(valgus.right_valgus_deg > 12.0 ? 0xff0055 : 0xffb800);
      this.rightValgusArrow.visible = this.visibleVectors;
    } else {
      this.rightValgusArrow.visible = false;
    }

    // 4. Update Ground Reaction Force (GRF) arrow
    if (barbell.midfoot_pos_3d && kinetics.grf_newtons) {
      const mf = barbell.midfoot_pos_3d;
      this.grfArrow.position.set(mf[0], 0.02, mf[2]);
      // Scale length proportional to force (e.g. 1000N = 0.5m)
      const grfLength = Math.min(1.0, Math.max(0.2, (kinetics.grf_newtons / 1000.0) * 0.45));
      this.grfArrow.setLength(grfLength, 0.08, 0.05);
      this.grfArrow.visible = this.visibleVectors;
    } else {
      this.grfArrow.visible = false;
    }

    // 5. Update Lumbar Moment Arm Line
    if (joints3D && joints3D.spine1 && barbell.barbell_pos_3d) {
      const s1 = joints3D.spine1;
      const bp = barbell.barbell_pos_3d;
      const pA = new THREE.Vector3(s1[0], s1[1], s1[2]);
      const pB = new THREE.Vector3(s1[0], s1[1], bp[2]); // Project to barbell Z plane
      const positions = new Float32Array([pA.x, pA.y, pA.z, pB.x, pB.y, pB.z]);
      this.lumbarMomentLine.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      this.lumbarMomentLine.computeLineDistances();
      this.lumbarMomentLine.visible = this.visibleVectors && (kinetics.lumbar_moment_arm_cm > 5.0);
    } else {
      this.lumbarMomentLine.visible = false;
    }
  }

  setVectorsVisible(visible) {
    this.visibleVectors = visible;
    this.barbellTrailLine.visible = visible;
    this.barbellMarker.visible = visible;
  }

  setMidfootVisible(visible) {
    this.visibleMidfoot = visible;
    this.laserPlane.visible = visible;
    this.laserBorder.visible = visible;
  }
}
