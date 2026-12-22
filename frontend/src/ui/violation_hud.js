export class ViolationHUD {
  constructor(onVoiceSpeak) {
    this.onVoiceSpeak = onVoiceSpeak;
    this.lastSpokenCode = '';
    this.lastSpokenTime = 0;

    // Elements
    this.valKneeAngle = document.getElementById('val-knee-angle');
    this.valKneeVel = document.getElementById('val-knee-vel');
    this.gaugeKneeFill = document.getElementById('gauge-knee-fill');

    this.valValgusAngle = document.getElementById('val-valgus-angle');
    this.gaugeValgusFill = document.getElementById('gauge-valgus-fill');

    this.valLumbarAngle = document.getElementById('val-lumbar-angle');
    this.gaugeLumbarFill = document.getElementById('gauge-lumbar-fill');

    this.valFormIndex = document.getElementById('val-form-index');
    this.gaugeFormFill = document.getElementById('gauge-form-fill');

    this.repCountNum = document.getElementById('rep-counter-num');
    this.barDriftVal = document.getElementById('bar-drift-val');
    this.barVelVal = document.getElementById('bar-vel-val');

    this.alertContainer = document.getElementById('violation-alert-container');
    this.phaseSteps = {
      SETUP: document.getElementById('phase-SETUP'),
      ECCENTRIC: document.getElementById('phase-ECCENTRIC'),
      INFLECTION: document.getElementById('phase-INFLECTION'),
      CONCENTRIC: document.getElementById('phase-CONCENTRIC'),
      LOCKOUT: document.getElementById('phase-LOCKOUT')
    };

    this.jointRows = {
      knees: document.getElementById('row-knees'),
      lumbar: document.getElementById('row-lumbar'),
      barbell: document.getElementById('row-barbell'),
      depth: document.getElementById('row-depth')
    };
  }

  update(telemetry, safety, coaching) {
    if (!telemetry) return;

    const angles = telemetry.joint_angles || {};
    const valgus = telemetry.valgus || {};
    const lumbar = telemetry.lumbar || {};
    const barbell = telemetry.barbell || {};
    const rep = telemetry.rep || {};

    const kneeDeg = telemetry.primary_knee_angle !== undefined ? telemetry.primary_knee_angle : 180.0;
    const kneeVel = telemetry.knee_angular_velocity !== undefined ? telemetry.knee_angular_velocity : 0.0;
    const maxValgus = valgus.max_valgus_deg || 0.0;
    const lumbarDeg = lumbar.lumbar_flexion_deg || 0.0;
    const fqi = safety ? safety.form_quality_index : 100;

    // 1. Update circular gauges (Track circumference = 264)
    if (this.valKneeAngle) this.valKneeAngle.textContent = `${Math.round(kneeDeg)}°`;
    if (this.valKneeVel) this.valKneeVel.textContent = `${Math.round(kneeVel)}°/s`;
    if (this.gaugeKneeFill) {
      const offset = 264 * (1 - Math.min(Math.max(kneeDeg / 180, 0), 1));
      this.gaugeKneeFill.style.strokeDashoffset = offset;
    }

    if (this.valValgusAngle) this.valValgusAngle.textContent = `${maxValgus.toFixed(1)}°`;
    if (this.gaugeValgusFill) {
      const offset = 264 * (1 - Math.min(Math.max(maxValgus / 20.0, 0), 1));
      this.gaugeValgusFill.style.strokeDashoffset = offset;
      this.gaugeValgusFill.style.stroke = maxValgus > 12.0 ? '#ff0055' : (maxValgus > 7.0 ? '#ffb800' : '#00e5ff');
    }

    if (this.valLumbarAngle) this.valLumbarAngle.textContent = `${lumbarDeg.toFixed(1)}°`;
    if (this.gaugeLumbarFill) {
      const offset = 264 * (1 - Math.min(Math.max(lumbarDeg / 25.0, 0), 1));
      this.gaugeLumbarFill.style.strokeDashoffset = offset;
      this.gaugeLumbarFill.style.stroke = lumbarDeg > 15.0 ? '#ff0055' : (lumbarDeg > 8.0 ? '#ffb800' : '#00e5ff');
    }

    if (this.valFormIndex) this.valFormIndex.textContent = `${Math.round(fqi)}%`;
    if (this.gaugeFormFill) {
      const offset = 264 * (1 - Math.min(Math.max(fqi / 100.0, 0), 1));
      this.gaugeFormFill.style.strokeDashoffset = offset;
      this.gaugeFormFill.style.stroke = fqi > 80 ? '#00ff9d' : (fqi > 55 ? '#ffb800' : '#ff0055');
    }

    // 2. Rep Count & Optical stats
    if (this.repCountNum) this.repCountNum.textContent = rep.rep_count || 0;
    if (this.barDriftVal) this.barDriftVal.textContent = `${(barbell.bar_drift_horizontal_cm || 0).toFixed(1)} cm`;
    if (this.barVelVal) this.barVelVal.textContent = `${(barbell.bar_velocity_y || 0).toFixed(2)} m/s`;

    // 3. Phase Pipeline Step
    const currentPhase = rep.current_state || 'SETUP';
    for (const [phaseKey, element] of Object.entries(this.phaseSteps)) {
      if (element) {
        if (phaseKey === currentPhase) {
          element.classList.add('active');
        } else {
          element.classList.remove('active');
        }
      }
    }

    // 4. Violation Alerts
    const violations = safety ? safety.violations : [];
    this._renderViolations(violations, coaching);

    // 5. Joint Stress Matrix
    const stress = safety ? (safety.joint_stress || {}) : {};
    this._updateJointRow('knees', Math.max(stress.left_knee || 0, stress.right_knee || 0), '12.0° LIMIT');
    this._updateJointRow('lumbar', stress.spine1 || 0, '15.0° LIMIT');
    this._updateJointRow('barbell', (barbell.bar_drift_horizontal_cm || 0) / 20.0, '10 cm LIMIT');
    this._updateJointRow('depth', currentPhase === 'INFLECTION' && kneeDeg > 100 ? 0.8 : 0.0, 'PARALLEL');
  }

  _renderViolations(violations, coaching) {
    if (!this.alertContainer) return;

    if (!violations || violations.length === 0) {
      this.alertContainer.innerHTML = `
        <div class="nominal-banner">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          <span>ALL KINEMATIC VECTORS NOMINAL</span>
        </div>
      `;
      return;
    }

    let html = '';
    for (const v of violations) {
      html += `
        <div class="alert-banner ${v.severity}">
          <div class="alert-title">${v.title}</div>
          <div class="alert-msg">${v.message}</div>
          <div class="alert-cue">💡 COACH CUE: ${v.tactical_cue}</div>
        </div>
      `;
    }
    this.alertContainer.innerHTML = html;

    // Trigger voice coach speech cue if violation code changed or 3 seconds passed
    const now = Date.now();
    const primaryV = violations[0];
    if (this.onVoiceSpeak && primaryV && (primaryV.code !== this.lastSpokenCode || now - this.lastSpokenTime > 3500)) {
      this.lastSpokenCode = primaryV.code;
      this.lastSpokenTime = now;
      const speechText = (coaching && coaching.audio_cue) ? coaching.audio_cue : primaryV.tactical_cue;
      this.onVoiceSpeak(speechText);
    }
  }

  _updateJointRow(rowKey, stressVal, label) {
    const row = this.jointRows[rowKey];
    if (!row) return;

    const val = Math.min(Math.max(stressVal, 0), 1);
    const bar = row.querySelector('.meter-bar');
    const statusText = row.querySelector('.joint-status-text');

    if (bar) {
      bar.style.width = `${Math.round(val * 100)}%`;
      if (val > 0.65) {
        bar.style.backgroundColor = '#ff0055';
      } else if (val > 0.3) {
        bar.style.backgroundColor = '#ffb800';
      } else {
        bar.style.backgroundColor = '#00ff9d';
      }
    }

    if (statusText) {
      if (val > 0.65) {
        statusText.textContent = 'CRITICAL';
        statusText.style.color = '#ff0055';
      } else if (val > 0.3) {
        statusText.textContent = 'WARN';
        statusText.style.color = '#ffb800';
      } else {
        statusText.textContent = 'NOMINAL';
        statusText.style.color = '#00ff9d';
      }
    }
  }
}
