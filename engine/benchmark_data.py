"""
Benchmark Multi-Angle Kinematic Dataset Generator
Synthesizes high-precision kinematic and 3D landmark trajectories for:
1. Clean Barbell Squat (Perfect parallel depth, strict knee alignment, vertical bar path).
2. Valgus Collapse Squat (Severe inward knee medial collapse on concentric ascent).
3. Lumbar Rounding Deadlift (Cat-back spinal flexion under heavy pull).
4. Overhead Press (Kinematic trajectory with sagittal bar drift and lockout).
"""

import math
import numpy as np
from typing import Dict, Any, List


def generate_benchmark_lift(lift_id: str = "valgus_squat", fps: int = 30, duration_sec: float = 4.0) -> List[Dict[str, Any]]:
    """
    Generates time-series frames with realistic 3D landmark positions.
    """
    total_frames = int(fps * duration_sec)
    frames = []

    # Rest joint positions baseline
    pelvis_base = np.array([0.0, 0.95, 0.0])
    l_hip_base = np.array([-0.12, 0.90, 0.0])
    r_hip_base = np.array([0.12, 0.90, 0.0])
    l_knee_base = np.array([-0.14, 0.52, 0.0])
    r_knee_base = np.array([0.14, 0.52, 0.0])
    l_ankle_base = np.array([-0.14, 0.12, 0.0])
    r_ankle_base = np.array([0.14, 0.12, 0.0])
    l_foot_base = np.array([-0.14, 0.02, 0.12])
    r_foot_base = np.array([0.14, 0.02, 0.12])

    spine1_base = np.array([0.0, 1.10, 0.0])
    neck_base = np.array([0.0, 1.48, 0.0])
    head_base = np.array([0.0, 1.70, 0.0])
    l_shoulder_base = np.array([-0.22, 1.42, 0.0])
    r_shoulder_base = np.array([0.22, 1.42, 0.0])
    l_elbow_base = np.array([-0.35, 1.15, -0.05])
    r_elbow_base = np.array([0.35, 1.15, -0.05])
    l_wrist_base = np.array([-0.30, 1.35, 0.05])
    r_wrist_base = np.array([0.30, 1.35, 0.05])

    for i in range(total_frames):
        t = i / float(fps)
        progress = t / duration_sec  # 0.0 to 1.0

        joints = {}

        if "squat" in lift_id:
            # Squat movement:
            # 0.0 -> 0.2: Setup
            # 0.2 -> 0.5: Eccentric descent (hips & knees flex, pelvis drops)
            # 0.5 -> 0.6: Inflection / Hole
            # 0.6 -> 0.9: Concentric ascent
            # 0.9 -> 1.0: Lockout
            if progress < 0.2:
                depth_ratio = 0.0
            elif progress < 0.55:
                # Descent
                depth_ratio = math.sin((progress - 0.2) / 0.35 * (math.pi / 2))
            elif progress < 0.85:
                # Ascent
                depth_ratio = math.cos((progress - 0.55) / 0.30 * (math.pi / 2))
            else:
                depth_ratio = 0.0

            # Kinematic drops
            drop_y = depth_ratio * 0.42
            hip_push_back_z = -depth_ratio * 0.25
            knee_forward_z = depth_ratio * 0.12

            pelvis = pelvis_base + np.array([0.0, -drop_y, hip_push_back_z])
            l_hip = l_hip_base + np.array([0.0, -drop_y, hip_push_back_z])
            r_hip = r_hip_base + np.array([0.0, -drop_y, hip_push_back_z])

            # Knee Valgus Fault Injection (during concentric ascent for valgus_squat)
            valgus_collapse = 0.0
            if lift_id == "valgus_squat" and 0.50 <= progress <= 0.80:
                # Peak inward collapse at 65% progress
                valgus_factor = math.sin((progress - 0.50) / 0.30 * math.pi)
                valgus_collapse = valgus_factor * 0.065  # 6.5 cm medial collapse (~15-16 deg valgus)

            l_knee = l_knee_base + np.array([valgus_collapse, -drop_y * 0.5, knee_forward_z])
            r_knee = r_knee_base + np.array([-valgus_collapse, -drop_y * 0.5, knee_forward_z])

            l_ankle = np.copy(l_ankle_base)
            r_ankle = np.copy(r_ankle_base)
            l_foot = np.copy(l_foot_base)
            r_foot = np.copy(r_foot_base)

            # Torso inclination
            torso_lean_z = hip_push_back_z * 0.6
            spine1 = spine1_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            neck = neck_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            head = head_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            l_shoulder = l_shoulder_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            r_shoulder = r_shoulder_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])

            # Barbell sits on traps
            l_elbow = l_elbow_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            r_elbow = r_elbow_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            l_wrist = l_wrist_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])
            r_wrist = r_wrist_base + np.array([0.0, -drop_y * 0.85, torso_lean_z])

        elif lift_id == "lumbar_deadlift":
            # Deadlift with Lumbar Spine Flexion:
            # 0.0 -> 0.2: Setup at floor
            # 0.2 -> 0.7: Pull phase
            # 0.7 -> 0.9: Lockout
            # 0.9 -> 1.0: Reset
            if progress < 0.2:
                lift_ratio = 0.0
            elif progress < 0.7:
                lift_ratio = (progress - 0.2) / 0.5
            else:
                lift_ratio = 1.0

            floor_drop = (1.0 - lift_ratio) * 0.40

            pelvis = pelvis_base + np.array([0.0, -floor_drop * 0.6, - (1.0 - lift_ratio) * 0.15])
            l_hip = l_hip_base + np.array([0.0, -floor_drop * 0.6, - (1.0 - lift_ratio) * 0.15])
            r_hip = r_hip_base + np.array([0.0, -floor_drop * 0.6, - (1.0 - lift_ratio) * 0.15])

            l_knee = l_knee_base + np.array([0.0, -floor_drop * 0.3, (1.0 - lift_ratio) * 0.08])
            r_knee = r_knee_base + np.array([0.0, -floor_drop * 0.3, (1.0 - lift_ratio) * 0.08])

            l_ankle = np.copy(l_ankle_base)
            r_ankle = np.copy(r_ankle_base)
            l_foot = np.copy(l_foot_base)
            r_foot = np.copy(r_foot_base)

            # Severe Lumbar rounding: spine1 bends severely forward
            lumbar_round = 0.0
            if 0.2 <= progress <= 0.75:
                # Injected spinal rounding
                lumbar_round = math.sin((progress - 0.2) / 0.55 * math.pi) * 0.14

            spine1 = spine1_base + np.array([0.0, -floor_drop * 0.7, (1.0 - lift_ratio) * 0.22 + lumbar_round])
            neck = neck_base + np.array([0.0, -floor_drop * 0.8, (1.0 - lift_ratio) * 0.15])
            head = head_base + np.array([0.0, -floor_drop * 0.8, (1.0 - lift_ratio) * 0.15])
            l_shoulder = l_shoulder_base + np.array([0.0, -floor_drop * 0.8, (1.0 - lift_ratio) * 0.15])
            r_shoulder = r_shoulder_base + np.array([0.0, -floor_drop * 0.8, (1.0 - lift_ratio) * 0.15])

            # Barbell in hands hanging down
            bar_y = 0.20 + lift_ratio * 0.65
            l_elbow = l_shoulder + np.array([0.0, -0.30, 0.0])
            r_elbow = r_shoulder + np.array([0.0, -0.30, 0.0])
            l_wrist = np.array([-0.25, bar_y, 0.05])
            r_wrist = np.array([0.25, bar_y, 0.05])

        else:  # overhead_press
            # Pressing bar from clavicle to full overhead extension
            if progress < 0.2:
                press_ratio = 0.0
            elif progress < 0.55:
                press_ratio = (progress - 0.2) / 0.35
            elif progress < 0.8:
                press_ratio = 1.0
            else:
                press_ratio = 1.0 - (progress - 0.8) / 0.2

            pelvis = np.copy(pelvis_base)
            l_hip = np.copy(l_hip_base)
            r_hip = np.copy(r_hip_base)
            l_knee = np.copy(l_knee_base)
            r_knee = np.copy(r_knee_base)
            l_ankle = np.copy(l_ankle_base)
            r_ankle = np.copy(r_ankle_base)
            l_foot = np.copy(l_foot_base)
            r_foot = np.copy(r_foot_base)

            spine1 = np.copy(spine1_base)
            neck = np.copy(neck_base)
            head = np.copy(head_base)
            l_shoulder = np.copy(l_shoulder_base)
            r_shoulder = np.copy(r_shoulder_base)

            bar_y = 1.45 + press_ratio * 0.55
            l_elbow = np.array([-0.30, 1.25 + press_ratio * 0.40, 0.0])
            r_elbow = np.array([0.30, 1.25 + press_ratio * 0.40, 0.0])
            l_wrist = np.array([-0.28, bar_y, 0.02])
            r_wrist = np.array([0.28, bar_y, 0.02])

        joints = {
            "pelvis": pelvis,
            "left_hip": l_hip,
            "right_hip": r_hip,
            "left_knee": l_knee,
            "right_knee": r_knee,
            "left_ankle": l_ankle,
            "right_ankle": r_ankle,
            "left_foot": l_foot,
            "right_foot": r_foot,
            "spine1": spine1,
            "neck": neck,
            "head": head,
            "left_shoulder": l_shoulder,
            "right_shoulder": r_shoulder,
            "left_elbow": l_elbow,
            "right_elbow": r_elbow,
            "left_wrist": l_wrist,
            "right_wrist": r_wrist,
        }

        frames.append({
            "timestamp": t,
            "frame_idx": i,
            "joints": {k: v.tolist() for k, v in joints.items()}
        })

    return frames


def get_benchmark_metadata(lift_id: str) -> Dict[str, Any]:
    """
    Returns annotated keyframe bookmarks for interactive timeline navigation.
    """
    if "squat" in lift_id:
        return {
            "lift_id": lift_id,
            "duration_sec": 4.0,
            "bookmarks": [
                {"id": "setup", "label": "SETUP", "time_sec": 0.0, "pct": 0},
                {"id": "descent", "label": "DESCENT", "time_sec": 0.80, "pct": 20},
                {"id": "hole", "label": "BOTTOM HOLE", "time_sec": 2.20, "pct": 55},
                {"id": "sticking", "label": "STICKING POINT", "time_sec": 2.60, "pct": 65},
                {"id": "lockout", "label": "LOCKOUT", "time_sec": 3.40, "pct": 85}
            ]
        }
    elif "deadlift" in lift_id:
        return {
            "lift_id": lift_id,
            "duration_sec": 4.0,
            "bookmarks": [
                {"id": "setup", "label": "FLOOR SETUP", "time_sec": 0.0, "pct": 0},
                {"id": "pull", "label": "FLOOR PULL", "time_sec": 0.80, "pct": 20},
                {"id": "knee_pass", "label": "KNEE PASS", "time_sec": 1.80, "pct": 45},
                {"id": "lockout", "label": "LOCKOUT", "time_sec": 2.80, "pct": 70}
            ]
        }
    else:
        return {
            "lift_id": lift_id,
            "duration_sec": 4.0,
            "bookmarks": [
                {"id": "setup", "label": "RACK SETUP", "time_sec": 0.0, "pct": 0},
                {"id": "chin_pass", "label": "CHIN PASS", "time_sec": 1.20, "pct": 30},
                {"id": "sticking", "label": "STICKING POINT", "time_sec": 1.80, "pct": 45},
                {"id": "lockout", "label": "LOCKOUT", "time_sec": 2.60, "pct": 65}
            ]
        }
