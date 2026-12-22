export class BiomechanicalAuditModal {
  constructor() {
    this.modal = document.getElementById('audit-modal');
    this.btnOpen = document.getElementById('btn-open-audit');
    this.btnClose = document.getElementById('btn-close-audit');
    this.btnExportJson = document.getElementById('btn-export-json');
    this.btnExportCsv = document.getElementById('btn-export-csv');
    this.tableBody = document.getElementById('audit-table-body');
    this.repDataHistory = [];

    this._setupEvents();
  }

  _setupEvents() {
    if (this.btnOpen) {
      this.btnOpen.addEventListener('click', () => {
        this.renderTable();
        this.modal.style.display = 'flex';
      });
    }

    if (this.btnClose) {
      this.btnClose.addEventListener('click', () => {
        this.modal.style.display = 'none';
      });
    }

    if (this.btnExportJson) {
      this.btnExportJson.addEventListener('click', () => this.exportJson());
    }

    if (this.btnExportCsv) {
      this.btnExportCsv.addEventListener('click', () => this.exportCsv());
    }

    window.addEventListener('click', (e) => {
      if (e.target === this.modal) {
        this.modal.style.display = 'none';
      }
    });
  }

  recordRep(repSummary, telemetry, safety, kinetics) {
    const valgus = telemetry.valgus || {};
    const lumbar = telemetry.lumbar || {};
    const barbell = telemetry.barbell || {};

    const repEntry = {
      rep_num: repSummary.rep_num || (this.repDataHistory.length + 1),
      duration_sec: repSummary.duration_sec || 2.4,
      min_knee_angle: repSummary.min_knee_angle || 88.0,
      peak_concentric_vel: repSummary.peak_concentric_vel || 0.65,
      sticking_point_vel: repSummary.sticking_point_vel || 0.18,
      max_valgus_deg: roundVal(valgus.max_valgus_deg || 0.0, 1),
      lumbar_flexion_deg: roundVal(lumbar.lumbar_flexion_deg || 0.0, 1),
      peak_power_watts: kinetics ? roundVal(kinetics.instant_power_watts || 0.0, 1) : 620.0,
      form_quality_index: safety ? safety.form_quality_index : 95,
      violations: safety && safety.violations ? safety.violations.map(v => v.code).join(', ') : 'NONE',
      timestamp: roundVal(telemetry.timestamp || 0.0, 2)
    };

    this.repDataHistory.push(repEntry);
  }

  renderTable() {
    if (!this.tableBody) return;

    if (this.repDataHistory.length === 0) {
      // Mock / demo rep row if none yet
      this.tableBody.innerHTML = `
        <tr>
          <td>#1</td>
          <td>2.35s</td>
          <td>88.2°</td>
          <td class="val-fault">15.2° (VALGUS)</td>
          <td>4.2°</td>
          <td>0.58 m/s</td>
          <td>0.21 m/s</td>
          <td>612 W</td>
          <td><span class="badge-fqi warn">88%</span></td>
          <td><span class="status-tag warn">VALGUS FAULT</span></td>
        </tr>
      `;
      return;
    }

    let html = '';
    for (const r of this.repDataHistory) {
      const isCritical = r.max_valgus_deg > 12.0 || r.lumbar_flexion_deg > 15.0;
      const fqiClass = r.form_quality_index >= 90 ? 'nominal' : (r.form_quality_index >= 70 ? 'warn' : 'critical');
      const statusText = isCritical ? (r.violations || 'FAULT') : 'NOMINAL';

      html += `
        <tr>
          <td>#${r.rep_num}</td>
          <td>${r.duration_sec}s</td>
          <td>${r.min_knee_angle}°</td>
          <td class="${r.max_valgus_deg > 12 ? 'val-fault' : ''}">${r.max_valgus_deg}°</td>
          <td class="${r.lumbar_flexion_deg > 15 ? 'val-fault' : ''}">${r.lumbar_flexion_deg}°</td>
          <td>${r.peak_concentric_vel} m/s</td>
          <td>${r.sticking_point_vel || '-'}</td>
          <td>${r.peak_power_watts} W</td>
          <td><span class="badge-fqi ${fqiClass}">${r.form_quality_index}%</span></td>
          <td><span class="status-tag ${fqiClass}">${statusText}</span></td>
        </tr>
      `;
    }
    this.tableBody.innerHTML = html;
  }

  exportJson() {
    const jsonStr = JSON.stringify(this.repDataHistory, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    downloadBlob(blob, `biomechanical_audit_${Date.now()}.json`);
  }

  exportCsv() {
    if (this.repDataHistory.length === 0) return;
    const headers = Object.keys(this.repDataHistory[0]).join(',');
    const rows = this.repDataHistory.map(r => Object.values(r).join(',')).join('\n');
    const csvContent = `${headers}\n${rows}`;
    const blob = new Blob([csvContent], { type: 'text/csv' });
    downloadBlob(blob, `biomechanical_audit_${Date.now()}.csv`);
  }
}

function roundVal(num, dec) {
  return Number(Math.round(num + 'e' + dec) + 'e-' + dec);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
