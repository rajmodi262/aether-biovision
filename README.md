<h1 align="center">Aether BioVision</h1>
<p align="center"><b>A 3D movement coach for squats, deadlifts and overhead presses.</b></p>
<p align="center">
<img alt="Python" src="https://img.shields.io/badge/Python-FastAPI-3776AB?logo=python&logoColor=white">
<img alt="Three.js" src="https://img.shields.io/badge/Three.js-WebGL-000000?logo=threedotjs&logoColor=white">
<img alt="Tests" src="https://img.shields.io/badge/tests-14%20passing-2ea44f">
</p>

![Skeleton and bar tracking](docs/images/02-valgus.jpg)


A dual-pathway edge vision and kinematic calculus platform for compound lifts (Barbell Squat, Conventional/Sumo Deadlift, and Overhead Press).

---

## Architecture Overview

```
                                  ┌────────────────────────────────────────────────┐
                                  │       Video Ingestion Pipeline (60 FPS)        │
                                  │    (Webcam / Video Upload / Benchmark Lifts)   │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                                  ┌───────────────────────▼────────────────────────┐
                                  │      Dual-Pathway Vision Architecture          │
                                  └────────────────────────────────────────────────┘
                                     /                                          \
                 [Pathway A: Edge 2D Filtered Stream]         [Pathway B: Monocular 3D Parametric Mesh Engine]
                 • MediaPipe Pose 33-Landmarks                • Parametric formulation (Shape β, Pose θ, γ)
                 • One-Euro Adaptive Low-Pass Filter          • SMPL-X compatible Vertex & Joint Regressor
                 • Savitzky-Golay Polynomial Smoother         • Anatomical Prior & Reprojection Optimization
                                     \                                          /
                                  ┌───▼────────────────────────────────────────▼───┐
                                  │          3D Vector Kinematic Calculus          │
                                  │  • 3D Joint Angles (θ_K)                       │
                                  │  • Angular Velocity (ω_K) & Accel (α_K)        │
                                  │  • Barbell Trajectory & Mid-Foot Balance Line  │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                                  ┌───────────────────────▼────────────────────────┐
                                  │      Biomechanical Safety Rule Engine          │
                                  │  • Dynamic Knee Valgus (> 12° collapse)        │
                                  │  • Lumbar Spine Flexion & Butt-Wink Under Load │
                                  │  • Bar Path Drift & Asymmetry Detection        │
                                  │  • Lift Phase State Machine & Rep Counter      │
                                  └───────────────────────┬────────────────────────┘
                                                          │
                        ┌─────────────────────────────────┴─────────────────────────────────┐
                        │                                                                   │
┌───────────────────────▼────────────────────────┐                 ┌────────────────────────▼───────────────────────┐
│    Gemini Multimodal Coaching Pipeline         │                 │   Three.js WebGL Cyber-Biomechanical HUD       │
│ • Serialized Telemetry JSON payload            │                 │ • Real-time 3D Parametric Mesh + Wireframe     │
│ • Gemini 3.8 Flash Tactical Coaching Cues      │                 │ • Dynamic Joint Stress Heatmaps (RGB shaders)  │
│ • Local Real-Time Fallback Expert Engine       │                 │ • 3D Kinematic Vectors (Laser plane, Valgus)   │
│ • Web Speech Audio Synthesizer Cues            │                 │ • Live Telemetry Dashboard & Rep Charts        │
└────────────────────────────────────────────────┘                 └────────────────────────────────────────────────┘
```

---

## Key Features

1. **Dual-Pathway Edge Vision Engine**:
   - **Pathway A (60–120 FPS)**: MediaPipe Pose landmark tracking filtered via an **Adaptive 1D Exponential Filter (One-Euro Filter)** and **Savitzky-Golay Polynomial Smoother** for zero jitter and zero phase lag during explosive transitions.
   - **Pathway B (30–60 FPS)**: Monocular 3D Parametric Mesh Recovery (SMPL-X formulation with shape $\boldsymbol{\beta}$, pose $\boldsymbol{\theta}$, linear blend skinning, and anatomical joint limit prior $\mathcal{L}_{\text{prior}}$).
2. **3D Vector Kinematics Engine**:
   - Computes exact 3D anatomical joint angles ($\theta_K$), angular velocities ($\boldsymbol{\omega}_K$), and accelerations ($\boldsymbol{\alpha}_K$).
   - Calculates **Dynamic Knee Valgus** medial collapse angle.
   - Measures **Lumbar Spine Flexion** curvature across Thoracic $\to$ Lumbar $\to$ Pelvis chain.
   - Tracks 3D **Barbell Sagittal Drift** relative to the mid-foot vertical balance line.
   - High-precision **Rep State Machine** (`SETUP` $\to$ `ECCENTRIC` $\to$ `INFLECTION` $\to$ `CONCENTRIC` $\to$ `LOCKOUT`).
3. **Biomechanical Safety Rule Engine**:
   - Deterministic triggers for Dynamic Knee Valgus ($> 12^\circ$), Lumbar Spine Flexion ($> 15^\circ$), Insufficient Parallel Squat Depth, and Bar Drift ($> 10\text{ cm}$).
   - Computes composite **Form Quality Index (FQI)** (0–100%).
4. **Gemini 3.8 Flash Multimodal Agent**:
   - Serializes kinematic telemetry JSON to Gemini Flash for real-time Olympic coaching directives.
   - Instant fallback to an embedded **Autonomous Biomechanical Expert Engine** when offline.
5. **Futuristic Three.js WebGL HUD**:
   - Real-time 3D Parametric Human Mesh with dynamic per-vertex RGB stress heatmaps (Green $\to$ Amber $\to$ Red).
   - 3D Kinematic Skeleton with glowing joint spheres and bone cylinders.
   - 3D Kinematic Overlays: Translucent Mid-Foot Vertical Laser Plane, 3D Barbell Path Ribbon, Knee Valgus Directional Arrows.
   - Side-by-side synchronized 2D optical analysis overlay with scrubbable timeline.
   - Web Speech API voice coach for real-time audio cues during lifts.
   - 1-Click Preloaded Benchmark Lift Scenarios (Valgus Squat Fault, Clean Squat, Lumbar Deadlift Fault, Overhead Press).

---

## Screens

| Side view during a squat | Deadlift benchmark |
|---|---|
| ![Side view](docs/images/03-sagittal.jpg) | ![Deadlift](docs/images/04-deadlift.jpg) |

## Data sent for every frame

```mermaid
erDiagram
  LIFT ||--|{ FRAME : has
  FRAME ||--|{ JOINT : tracks
  FRAME ||--o{ VIOLATION : raises
  LIFT { string lift_id
    string type "squat, deadlift, press" }
  FRAME { float time
    float knee_angle
    float lumbar_flexion
    float bar_drift_cm
    string phase
    float form_quality }
  VIOLATION { string rule
    string severity }
```

| API | Use |
|---|---|
| `GET /api/health` | Is the engine running? |
| `GET /api/benchmark/{lift_id}` | Load a built-in lift |
| `POST /api/config/lift` | Choose the lift |
| `POST /api/config/gemini` | Set the optional AI coach key |
| `WS /ws/stream` | Live frames |

## Quick Start

### 1. Installation
Ensure Python 3.10+ and Node.js 18+ are installed.

```bash
# Python dependencies
pip install -r requirements.txt

# Frontend dependencies
cd frontend
npm install
cd ..
```

### 2. Run Test Suite
```bash
python -m pytest tests/ -v
```

### 3. Launch Platform
Double-click `run.bat` (or run `.\run.ps1` in PowerShell), then navigate to:
```
http://localhost:5173
```

## Known limits

- The benchmark lifts are generated by code, not filmed athletes.
- Speeds named above are design targets. They were not measured for this README.
- This is a student project, not medical advice.
