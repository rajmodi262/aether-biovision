import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

export class TelemetryCharts {
  constructor() {
    this.maxPoints = 60;
    this.labels = Array(this.maxPoints).fill('');
    this.kneeData = Array(this.maxPoints).fill(180);
    this.barVelData = Array(this.maxPoints).fill(0);

    this._initKneeChart();
    this._initVelocityChart();
  }

  _initKneeChart() {
    const ctx = document.getElementById('chart-knee-angle').getContext('2d');
    this.kneeChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: this.labels,
        datasets: [
          {
            label: 'Knee Angle (°)',
            data: this.kneeData,
            borderColor: '#00e5ff',
            backgroundColor: 'rgba(0, 229, 255, 0.1)',
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 0,
            fill: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
          x: { display: false },
          y: {
            min: 60,
            max: 185,
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
            ticks: { color: '#8892b0', font: { size: 9, family: 'JetBrains Mono' } }
          }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  _initVelocityChart() {
    const ctx = document.getElementById('chart-bar-velocity').getContext('2d');
    this.velChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: this.labels,
        datasets: [
          {
            label: 'Bar Velocity (m/s)',
            data: this.barVelData,
            borderColor: '#ffb800',
            backgroundColor: 'rgba(255, 184, 0, 0.1)',
            borderWidth: 2,
            tension: 0.3,
            pointRadius: 0,
            fill: true
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
          x: { display: false },
          y: {
            min: -1.5,
            max: 1.5,
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
            ticks: { color: '#8892b0', font: { size: 9, family: 'JetBrains Mono' } }
          }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }

  update(kneeAngle, barVelocity) {
    this.kneeData.push(kneeAngle);
    this.kneeData.shift();

    this.barVelData.push(barVelocity);
    this.barVelData.shift();

    this.kneeChart.update('none');
    this.velChart.update('none');
  }

  reset() {
    this.kneeData.fill(180);
    this.barVelData.fill(0);
    this.kneeChart.update('none');
    this.velChart.update('none');
  }
}
