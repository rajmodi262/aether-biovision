r"""
3D Vector Kinematics Engine
Calculates:
1. 3D Anatomical Joint Angles (\theta_K) via vector dot-products.
2. Angular Velocity (\omega_K) and Angular Acceleration (\alpha_K).
3. Dynamic Knee Valgus (medial collapse angle).
4. Lumbar Spine Curvature (Thoracic -> Lumbar -> Pelvis deflection).
5. Barbell Trajectory and Mid-Foot Balance Line Deviation.
6. Rep Phase State Machine & Velocity Tracking.
"""

import math
import numpy as np
from typing import Dict, Any, List, Optional, Tuple
from .filters import SavitzkyGolayTrajectorySmoother


def vector_angle_3d(v1: np.ndarray, v2: np.ndarray) -> float:
    """
    Computes 3D angle in degrees between two vectors v1 and v2:
    \theta = arccos( (v1 . v2) / (||v1|| * ||v2||) )
    """
    norm1 = np.linalg.norm(v1)
    norm2 = np.linalg.norm(v2)
    if norm1 < 1e-7 or norm2 < 1e-7:
        return 0.0
    cos_val = np.dot(v1, v2) / (norm1 * norm2)
    cos_val = np.clip(cos_val, -1.0, 1.0)
    return float(np.degrees(np.arccos(cos_val)))


class BiomechanicalKinematicsEngine:
    """
    Computes full biomechanical telemetry from 3D joint coordinates.
    """

    def __init__(self):
        # Velocity and acceleration smoothers for primary joints
        self.knee_angle_smoother_l = SavitzkyGolayTrajectorySmoother(window_size=7)
        self.knee_angle_smoother_r = SavitzkyGolayTrajectorySmoother(window_size=7)
        self.hip_angle_smoother_l = SavitzkyGolayTrajectorySmoother(window_size=7)
        self.hip_angle_smoother_r = SavitzkyGolayTrajectorySmoother(window_size=7)
        self.barbell_y_smoother = SavitzkyGolayTrajectorySmoother(window_size=7)

        # Barbell trajectory history trail for 3D ribbon rendering
        self.barbell_trail: List[List[float]] = []
        self.max_trail_length = 120

        # Rep state machine
        self.rep_state = "SETUP"  # "SETUP", "ECCENTRIC", "INFLECTION", "CONCENTRIC", "LOCKOUT"
        self.rep_count = 0
        self.current_rep_start_time = 0.0
        self.rep_inflection_knee_angle = 180.0
        self.rep_peak_concentric_vel = 0.0
        self.completed_reps_data: List[Dict[str, Any]] = []

    def compute_joint_angles(self, joints: Dict[str, np.ndarray]) -> Dict[str, float]:
        """
        Computes 3D joint angles for major kinetic chains.
        """
        angles = {}

        # 1. Left Knee Flexion: Hip -> Knee vs Ankle -> Knee
        if "left_hip" in joints and "left_knee" in joints and "left_ankle" in joints:
            thigh_vec = joints["left_hip"] - joints["left_knee"]
            shank_vec = joints["left_ankle"] - joints["left_knee"]
            angles["left_knee_angle"] = vector_angle_3d(thigh_vec, shank_vec)

        # 2. Right Knee Flexion: Hip -> Knee vs Ankle -> Knee
        if "right_hip" in joints and "right_knee" in joints and "right_ankle" in joints:
            thigh_vec = joints["right_hip"] - joints["right_knee"]
            shank_vec = joints["right_ankle"] - joints["right_knee"]
            angles["right_knee_angle"] = vector_angle_3d(thigh_vec, shank_vec)

        # 3. Left Hip Flexion: Trunk (Shoulder -> Hip) vs Thigh (Knee -> Hip)
        if "left_shoulder" in joints and "left_hip" in joints and "left_knee" in joints:
            trunk_vec = joints["left_shoulder"] - joints["left_hip"]
            thigh_vec = joints["left_knee"] - joints["left_hip"]
            angles["left_hip_angle"] = vector_angle_3d(trunk_vec, thigh_vec)

        # 4. Right Hip Flexion: Trunk vs Thigh
        if "right_shoulder" in joints and "right_hip" in joints and "right_knee" in joints:
            trunk_vec = joints["right_shoulder"] - joints["right_hip"]
            thigh_vec = joints["right_knee"] - joints["right_hip"]
            angles["right_hip_angle"] = vector_angle_3d(trunk_vec, thigh_vec)

        # 5. Trunk Inclination Angle relative to vertical [0, 1, 0]
        if "left_shoulder" in joints and "right_shoulder" in joints and "left_hip" in joints and "right_hip" in joints:
            mid_shoulder = (joints["left_shoulder"] + joints["right_shoulder"]) * 0.5
            mid_hip = (joints["left_hip"] + joints["right_hip"]) * 0.5
            spine_vec = mid_shoulder - mid_hip
            vertical = np.array([0.0, 1.0, 0.0])
            angles["trunk_angle"] = vector_angle_3d(spine_vec, vertical)

        # 6. Elbow Flexion (Left and Right)
        if "left_shoulder" in joints and "left_elbow" in joints and "left_wrist" in joints:
            upper_arm = joints["left_shoulder"] - joints["left_elbow"]
            forearm = joints["left_wrist"] - joints["left_elbow"]
            angles["left_elbow_angle"] = vector_angle_3d(upper_arm, forearm)

        if "right_shoulder" in joints and "right_elbow" in joints and "right_wrist" in joints:
            upper_arm = joints["right_shoulder"] - joints["right_elbow"]
            forearm = joints["right_wrist"] - joints["right_elbow"]
            angles["right_elbow_angle"] = vector_angle_3d(upper_arm, forearm)

        # 7. Ankle Dorsiflexion
        if "left_knee" in joints and "left_ankle" in joints and "left_foot" in joints:
            shank = joints["left_knee"] - joints["left_ankle"]
            foot = joints["left_foot"] - joints["left_ankle"]
            angles["left_ankle_angle"] = vector_angle_3d(shank, foot)

        if "right_knee" in joints and "right_ankle" in joints and "right_foot" in joints:
            shank = joints["right_knee"] - joints["right_ankle"]
            foot = joints["right_foot"] - joints["right_ankle"]
            angles["right_ankle_angle"] = vector_angle_3d(shank, foot)

        return angles

    def compute_dynamic_knee_valgus(self, joints: Dict[str, np.ndarray]) -> Dict[str, float]:
        """
        Computes Dynamic Knee Valgus (medial inward collapse of knee relative to hip-ankle plane).
        In healthy alignment, the knee tracks directly over the foot in the frontal/transverse projection.
        When valgus occurs, the knee collapses inwards toward the centerline.
        """
        res = {"left_valgus_deg": 0.0, "right_valgus_deg": 0.0, "max_valgus_deg": 0.0}

        # Check left knee
        if "left_hip" in joints and "left_knee" in joints and "left_ankle" in joints:
            hip = joints["left_hip"]
            knee = joints["left_knee"]
            ankle = joints["left_ankle"]

            # Line from hip to ankle
            hip_to_ankle = ankle - hip
            norm_ha = np.linalg.norm(hip_to_ankle)
            if norm_ha > 1e-6:
                ha_dir = hip_to_ankle / norm_ha
                # Projected point on the hip-ankle axis
                knee_rel = knee - hip
                proj_len = np.dot(knee_rel, ha_dir)
                proj_pt = hip + ha_dir * proj_len
                # Lateral/medial offset vector
                medial_vec = knee - proj_pt
                # X coordinate: inward toward center is positive valgus
                # For left leg (negative X in standard pose), inward is +X direction
                medial_disp = medial_vec[0]
                valgus_angle = float(np.degrees(np.arctan2(medial_disp, norm_ha * 0.5)))
                res["left_valgus_deg"] = max(0.0, valgus_angle)

        # Check right knee
        if "right_hip" in joints and "right_knee" in joints and "right_ankle" in joints:
            hip = joints["right_hip"]
            knee = joints["right_knee"]
            ankle = joints["right_ankle"]

            hip_to_ankle = ankle - hip
            norm_ha = np.linalg.norm(hip_to_ankle)
            if norm_ha > 1e-6:
                ha_dir = hip_to_ankle / norm_ha
                knee_rel = knee - hip
                proj_len = np.dot(knee_rel, ha_dir)
                proj_pt = hip + ha_dir * proj_len
                medial_vec = knee - proj_pt
                # For right leg (positive X in standard pose), inward is -X direction
                medial_disp = -medial_vec[0]
                valgus_angle = float(np.degrees(np.arctan2(medial_disp, norm_ha * 0.5)))
                res["right_valgus_deg"] = max(0.0, valgus_angle)

        res["max_valgus_deg"] = max(res["left_valgus_deg"], res["right_valgus_deg"])
        return res

    def compute_lumbar_spine_flexion(self, joints: Dict[str, np.ndarray]) -> Dict[str, float]:
        """
        Computes Lumbar Spine Curvature / Flexion:
        Evaluates angle along Thoracic (mid-shoulder) -> Lumbar (mid-trunk) -> Pelvis.
        In neutral spine posture, deflection is low (0 - 8 deg).
        Under excessive load/rounding (flexion failure), deflection angle increases.
        """
        res = {"lumbar_flexion_deg": 0.0, "is_lumbar_flexed": False}

        if "left_shoulder" in joints and "right_shoulder" in joints and "left_hip" in joints and "right_hip" in joints:
            mid_shoulder = (joints["left_shoulder"] + joints["right_shoulder"]) * 0.5
            mid_hip = (joints["left_hip"] + joints["right_hip"]) * 0.5

            # If spine joints exist, use them; otherwise interpolate
            lumbar_pt = joints.get("spine1", mid_hip + (mid_shoulder - mid_hip) * 0.4)

            upper_spine = mid_shoulder - lumbar_pt
            lower_spine = mid_hip - lumbar_pt

            # Angle between upper and lower spine segments
            angle = vector_angle_3d(upper_spine, lower_spine)
            # Straight neutral alignment corresponds to ~180 degrees
            flexion = abs(180.0 - angle)
            res["lumbar_flexion_deg"] = float(flexion)
            res["is_lumbar_flexed"] = bool(flexion > 15.0)

        return res

    def compute_barbell_trajectory_and_midfoot(
        self,
        joints: Dict[str, np.ndarray],
        timestamp: float
    ) -> Dict[str, Any]:
        """
        Computes 3D Barbell position (from wrists/hands) and horizontal drift
        relative to the mid-foot balance projection line.
        """
        res = {
            "barbell_pos_3d": [0.0, 0.0, 0.0],
            "midfoot_pos_3d": [0.0, 0.0, 0.0],
            "bar_drift_horizontal_cm": 0.0,
            "bar_velocity_y": 0.0,
            "bar_acceleration_y": 0.0,
            "bar_trail": []
        }

        # Estimate Barbell Center from Wrists
        if "left_wrist" in joints and "right_wrist" in joints:
            bar_pos = (joints["left_wrist"] + joints["right_wrist"]) * 0.5
            res["barbell_pos_3d"] = [float(bar_pos[0]), float(bar_pos[1]), float(bar_pos[2])]

            # Update trail
            self.barbell_trail.append(res["barbell_pos_3d"])
            if len(self.barbell_trail) > self.max_trail_length:
                self.barbell_trail.pop(0)
            res["bar_trail"] = list(self.barbell_trail)

            # Smooth Y position to get vertical bar velocity and acceleration
            y_smooth = self.barbell_y_smoother.update(float(bar_pos[1]), timestamp)
            res["bar_velocity_y"] = float(y_smooth["velocity"])
            res["bar_acceleration_y"] = float(y_smooth["acceleration"])

        # Estimate Mid-foot Center from Ankles and Feet
        if "left_ankle" in joints and "right_ankle" in joints:
            mid_ankle = (joints["left_ankle"] + joints["right_ankle"]) * 0.5
            if "left_foot" in joints and "right_foot" in joints:
                mid_foot_front = (joints["left_foot"] + joints["right_foot"]) * 0.5
                midfoot = (mid_ankle + mid_foot_front) * 0.5
            else:
                midfoot = mid_ankle

            res["midfoot_pos_3d"] = [float(midfoot[0]), float(midfoot[1]), float(midfoot[2])]

            # Sagittal / horizontal deviation: Difference in Z/X plane relative to midfoot
            if "left_wrist" in joints:
                # In standard sagittal view, depth Z is front-to-back
                drift_z = abs(res["barbell_pos_3d"][2] - res["midfoot_pos_3d"][2])
                drift_x = abs(res["barbell_pos_3d"][0] - res["midfoot_pos_3d"][0])
                total_drift_meters = math.sqrt(drift_z**2 + drift_x**2)
                res["bar_drift_horizontal_cm"] = float(total_drift_meters * 100.0)

        return res

    def update_rep_state_machine(
        self,
        knee_angle: float,
        bar_vel_y: float,
        timestamp: float
    ) -> Dict[str, Any]:
        """
        High-precision State Machine for Compound Lift Repetitions:
        SETUP -> ECCENTRIC (descent) -> INFLECTION (hole/max depth) -> CONCENTRIC (ascent) -> LOCKOUT.
        Tracks reps, rep duration, inflection depth, peak concentric velocity, sticking points, and fatigue.
        """
        prev_state = self.rep_state
        state_changed = False
        sticking_point_event = False

        if self.rep_state == "SETUP":
            # Rep begins when knee starts flexing and bar velocity is negative
            if knee_angle < 165.0 and bar_vel_y < -0.05:
                self.rep_state = "ECCENTRIC"
                self.current_rep_start_time = timestamp
                self.rep_inflection_knee_angle = knee_angle
                self.rep_peak_concentric_vel = 0.0
                self.rep_min_concentric_vel = 999.0
                self.concentric_start_time = 0.0
                self.sticking_point_detected = False
                state_changed = True

        elif self.rep_state == "ECCENTRIC":
            # Track deepest point (lowest knee angle)
            if knee_angle < self.rep_inflection_knee_angle:
                self.rep_inflection_knee_angle = knee_angle

            # Inflection / Hole: velocity reverses to positive and depth reached
            if bar_vel_y > 0.02 and knee_angle < 130.0:
                self.rep_state = "INFLECTION"
                state_changed = True

        elif self.rep_state == "INFLECTION":
            # Concentric ascent begins
            if bar_vel_y > 0.08:
                self.rep_state = "CONCENTRIC"
                self.concentric_start_time = timestamp
                self.rep_min_concentric_vel = bar_vel_y
                state_changed = True

        elif self.rep_state == "CONCENTRIC":
            # Track peak concentric velocity
            if bar_vel_y > self.rep_peak_concentric_vel:
                self.rep_peak_concentric_vel = bar_vel_y

            # Sticking Point Detection:
            # During concentric drive, if velocity had accelerated (>0.25 m/s)
            # and then dips into a local minimum before re-accelerating
            if bar_vel_y < self.rep_min_concentric_vel and (timestamp - self.concentric_start_time > 0.4):
                self.rep_min_concentric_vel = bar_vel_y
                if not self.sticking_point_detected and self.rep_peak_concentric_vel > 0.30 and bar_vel_y < 0.22:
                    self.sticking_point_detected = True
                    sticking_point_event = True

            # Lockout reached when knees extend back near neutral
            if knee_angle > 165.0:
                self.rep_state = "LOCKOUT"
                self.rep_count += 1
                duration = timestamp - self.current_rep_start_time if self.current_rep_start_time > 0 else 2.5
                rep_summary = {
                    "rep_num": self.rep_count,
                    "duration_sec": round(float(duration), 2),
                    "min_knee_angle": round(float(self.rep_inflection_knee_angle), 1),
                    "peak_concentric_vel": round(float(self.rep_peak_concentric_vel), 3),
                    "sticking_point_vel": round(float(self.rep_min_concentric_vel), 3) if self.sticking_point_detected else 0.0,
                    "timestamp": round(float(timestamp), 2)
                }
                self.completed_reps_data.append(rep_summary)
                state_changed = True

        elif self.rep_state == "LOCKOUT":
            # Brief pause before ready for next rep
            if knee_angle < 160.0:
                self.rep_state = "ECCENTRIC"
                self.current_rep_start_time = timestamp
                self.rep_inflection_knee_angle = knee_angle
                self.rep_peak_concentric_vel = 0.0
                self.rep_min_concentric_vel = 999.0
                self.concentric_start_time = 0.0
                self.sticking_point_detected = False
                state_changed = True

        # Compute fatigue index (velocity loss compared to Rep 1)
        fatigue_loss_pct = 0.0
        if len(self.completed_reps_data) > 1:
            first_peak = self.completed_reps_data[0]["peak_concentric_vel"]
            if first_peak > 0:
                latest_peak = self.completed_reps_data[-1]["peak_concentric_vel"]
                fatigue_loss_pct = max(0.0, ((first_peak - latest_peak) / first_peak) * 100.0)

        return {
            "current_state": self.rep_state,
            "prev_state": prev_state,
            "state_changed": state_changed,
            "rep_count": self.rep_count,
            "inflection_knee_angle": self.rep_inflection_knee_angle,
            "peak_concentric_vel": self.rep_peak_concentric_vel,
            "sticking_point_detected": getattr(self, "sticking_point_detected", False),
            "sticking_point_event": sticking_point_event,
            "fatigue_loss_pct": round(float(fatigue_loss_pct), 1),
            "completed_reps": self.completed_reps_data
        }

    def compute_kinetics_and_power(
        self,
        joints: Dict[str, np.ndarray],
        barbell_telemetry: Dict[str, Any],
        system_mass_kg: float = 100.0
    ) -> Dict[str, Any]:
        """
        Inverse Dynamics & Kinetic Calculus:
        1. Ground Reaction Force (GRF): F = m * (g + a_y)
        2. Instantaneous Mechanical Power: P = F * v_y (Watts)
        3. Lumbar Moment Arm & Torque: \tau = F * d_moment (N.m)
        4. Center of Pressure (CoP) Foot Balance (Forefoot % / Midfoot % / Heel %)
        """
        g = 9.81
        ay = barbell_telemetry.get("bar_acceleration_y", 0.0)
        vy = barbell_telemetry.get("bar_velocity_y", 0.0)

        # 1. Ground Reaction Force (Newtons)
        grf_newtons = max(0.0, system_mass_kg * (g + ay))

        # 2. Instantaneous Power (Watts)
        # Power is positive during concentric vertical drive
        instant_power_watts = max(0.0, grf_newtons * vy)

        # 3. Lumbar Moment Arm and Torque
        # Distance from mid-lumbar spine to barbell vertical line in sagittal plane (Z-axis)
        bar_pos = barbell_telemetry.get("barbell_pos_3d", [0, 0, 0])
        lumbar_z = 0.0
        if "spine1" in joints:
            lumbar_z = float(joints["spine1"][2])
        elif "left_hip" in joints and "left_shoulder" in joints:
            lumbar_z = float((joints["left_hip"][2] + joints["left_shoulder"][2]) * 0.5)

        lumbar_moment_arm_m = abs(bar_pos[2] - lumbar_z)
        lumbar_moment_arm_cm = round(lumbar_moment_arm_m * 100.0, 1)

        # Lumbar Torque (N.m)
        lumbar_torque_nm = round(grf_newtons * lumbar_moment_arm_m, 1)

        # 4. Center of Pressure (CoP) Balance
        # Evaluates position of barbell relative to ankle (heel) and foot (toe)
        midfoot_z = barbell_telemetry.get("midfoot_pos_3d", [0, 0, 0])[2]
        sagittal_offset = bar_pos[2] - midfoot_z  # positive is forward (forefoot), negative is backward (heel)

        # Normalize to distribution percentages
        # Balance window: +/- 8 cm
        norm_offset = np.clip(sagittal_offset / 0.08, -1.0, 1.0)
        if norm_offset > 0:
            # Shifted toward toes
            forefoot_pct = round(40.0 + norm_offset * 40.0, 1)
            midfoot_pct = round(40.0 * (1.0 - norm_offset * 0.5), 1)
            heel_pct = round(100.0 - forefoot_pct - midfoot_pct, 1)
        else:
            # Shifted toward heels
            abs_off = abs(norm_offset)
            heel_pct = round(40.0 + abs_off * 40.0, 1)
            midfoot_pct = round(40.0 * (1.0 - abs_off * 0.5), 1)
            forefoot_pct = round(100.0 - heel_pct - midfoot_pct, 1)

        return {
            "grf_newtons": round(float(grf_newtons), 1),
            "instant_power_watts": round(float(instant_power_watts), 1),
            "lumbar_moment_arm_cm": lumbar_moment_arm_cm,
            "lumbar_torque_nm": lumbar_torque_nm,
            "cop_balance": {
                "forefoot_pct": forefoot_pct,
                "midfoot_pct": midfoot_pct,
                "heel_pct": heel_pct,
                "balance_bias": "ANTERIOR_TOES" if norm_offset > 0.35 else ("POSTERIOR_HEELS" if norm_offset < -0.35 else "OPTIMAL_MIDFOOT")
            }
        }

    def process_frame(
        self,
        joints: Dict[str, np.ndarray],
        timestamp: float
    ) -> Dict[str, Any]:
        """
        End-to-End Kinematic Calculus pipeline on a single frame.
        """
        # 1. Joint angles
        angles = self.compute_joint_angles(joints)

        # 2. Smooth primary knee angle and get angular velocity/acceleration
        primary_knee = angles.get("left_knee_angle", angles.get("right_knee_angle", 180.0))
        knee_smooth = self.knee_angle_smoother_l.update(primary_knee, timestamp)

        # 3. Dynamic Knee Valgus
        valgus = self.compute_dynamic_knee_valgus(joints)

        # 4. Lumbar Spine Flexion
        lumbar = self.compute_lumbar_spine_flexion(joints)

        # 5. Barbell Trajectory & Mid-Foot Balance
        bar_telemetry = self.compute_barbell_trajectory_and_midfoot(joints, timestamp)

        # 6. Rep State Machine
        rep_telemetry = self.update_rep_state_machine(
            knee_angle=primary_knee,
            bar_vel_y=bar_telemetry["bar_velocity_y"],
            timestamp=timestamp
        )

        # 7. Kinetics & Power Estimation
        kinetics = self.compute_kinetics_and_power(joints, bar_telemetry)

        return {
            "timestamp": timestamp,
            "joint_angles": angles,
            "primary_knee_angle": float(knee_smooth["val"]),
            "knee_angular_velocity": float(knee_smooth["velocity"]),
            "knee_angular_acceleration": float(knee_smooth["acceleration"]),
            "valgus": valgus,
            "lumbar": lumbar,
            "barbell": bar_telemetry,
            "rep": rep_telemetry,
            "kinetics": kinetics
        }
