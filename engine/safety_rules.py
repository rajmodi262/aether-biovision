"""
Biomechanical Safety Rule Engine & Violation Detection
Detects:
1. Dynamic Knee Valgus (inward collapse > 12 deg).
2. Lumbar Spine Flexion under load.
3. Insufficient Squat Depth (failure to hit parallel).
4. Barbell Path Horizontal Deviation (> 10 cm).
5. Asymmetric Drive / Lateral Hip Shift.
Calculates overall Form Quality Index (0-100%).
"""

from typing import Dict, Any, List, Optional


class BiomechanicalSafetyDetector:
    """
    Real-Time Deterministic Rule Engine for Compound Lifts:
    Barbell Squat, Deadlift, Overhead Press.
    """

    def __init__(self, lift_type: str = "Barbell_Squat"):
        self.lift_type = lift_type
        self.active_violations: List[Dict[str, Any]] = []
        self.violation_history: List[Dict[str, Any]] = []

    def set_lift_type(self, lift_type: str):
        self.lift_type = lift_type
        self.active_violations.clear()

    def evaluate_frame(self, telemetry: Dict[str, Any]) -> Dict[str, Any]:
        """
        Evaluates frame kinematics against deterministic biomechanical thresholds.
        """
        violations = []
        joint_stress = {
            "left_knee": 0.0,
            "right_knee": 0.0,
            "spine1": 0.0,
            "spine2": 0.0,
            "pelvis": 0.0,
            "neck": 0.0,
            "left_shoulder": 0.0,
            "right_shoulder": 0.0
        }

        valgus = telemetry.get("valgus", {})
        lumbar = telemetry.get("lumbar", {})
        barbell = telemetry.get("barbell", {})
        rep = telemetry.get("rep", {})
        joint_angles = telemetry.get("joint_angles", {})
        current_state = rep.get("current_state", "SETUP")

        max_valgus = valgus.get("max_valgus_deg", 0.0)
        lumbar_flex = lumbar.get("lumbar_flexion_deg", 0.0)
        bar_drift = barbell.get("bar_drift_horizontal_cm", 0.0)
        left_knee_angle = joint_angles.get("left_knee_angle", 180.0)
        right_knee_angle = joint_angles.get("right_knee_angle", 180.0)

        # 1. Dynamic Knee Valgus Violation (Primarily during CONCENTRIC ascent or bottom of squat)
        if max_valgus > 12.0:
            severity = "CRITICAL" if max_valgus > 16.0 else "WARNING"
            stress_level = min(1.0, max_valgus / 20.0)
            joint_stress["left_knee"] = max(joint_stress["left_knee"], stress_level)
            joint_stress["right_knee"] = max(joint_stress["right_knee"], stress_level)

            violations.append({
                "code": "DYNAMIC_KNEE_VALGUS",
                "severity": severity,
                "title": "Dynamic Knee Valgus Detected",
                "message": f"Inward knee collapse of {max_valgus:.1f}° detected (Threshold: 12.0°).",
                "tactical_cue": "Drive knees outward over 2nd toes. Spread the floor through your glutes.",
                "value": round(float(max_valgus), 1),
                "threshold": 12.0
            })
        elif max_valgus > 7.0:
            joint_stress["left_knee"] = 0.35
            joint_stress["right_knee"] = 0.35

        # 2. Lumbar Spine Flexion Violation (Rounding under load)
        if lumbar_flex > 15.0:
            severity = "CRITICAL" if lumbar_flex > 22.0 else "WARNING"
            stress_level = min(1.0, lumbar_flex / 25.0)
            joint_stress["spine1"] = max(joint_stress["spine1"], stress_level)
            joint_stress["spine2"] = max(joint_stress["spine2"], stress_level * 0.8)
            joint_stress["pelvis"] = max(joint_stress["pelvis"], stress_level * 0.7)

            violations.append({
                "code": "LUMBAR_SPINE_FLEXION",
                "severity": severity,
                "title": "Lumbar Spine Rounding",
                "message": f"Lower spine flexion deflection of {lumbar_flex:.1f}° detected (Threshold: 15.0°).",
                "tactical_cue": "Chest up and pack your lats! Maintain neutral lordosis, do not round lower back.",
                "value": round(float(lumbar_flex), 1),
                "threshold": 15.0
            })

        # 3. Barbell Path Sagittal Drift (> 10 cm from mid-foot vertical)
        if bar_drift > 10.0 and current_state in ["ECCENTRIC", "INFLECTION", "CONCENTRIC"]:
            severity = "WARNING" if bar_drift < 18.0 else "CRITICAL"
            violations.append({
                "code": "BAR_PATH_DEVIATION",
                "severity": severity,
                "title": "Excessive Bar Path Drift",
                "message": f"Horizontal bar displacement of {bar_drift:.1f} cm from midfoot.",
                "tactical_cue": "Keep bar path vertical directly over mid-foot balance line.",
                "value": round(float(bar_drift), 1),
                "threshold": 10.0
            })

        # 4. Insufficient Squat Depth (at bottom of squat)
        if self.lift_type in ["Barbell_Squat", "Front_Squat"]:
            if current_state == "INFLECTION":
                inflection_knee = rep.get("inflection_knee_angle", 180.0)
                if inflection_knee > 105.0:
                    violations.append({
                        "code": "INSUFFICIENT_DEPTH",
                        "severity": "WARNING",
                        "title": "Above Parallel Depth",
                        "message": f"Squat depth reached {inflection_knee:.1f}° (Target: < 95° for full parallel).",
                        "tactical_cue": "Sink hips lower. Hip crease must pass below top of the knee.",
                        "value": round(float(inflection_knee), 1),
                        "threshold": 95.0
                    })

        # 5. Bilateral Asymmetry / Hip Shift
        asymmetry_deg = abs(left_knee_angle - right_knee_angle)
        if asymmetry_deg > 14.0 and current_state in ["ECCENTRIC", "CONCENTRIC"]:
            joint_stress["pelvis"] = max(joint_stress["pelvis"], 0.6)
            violations.append({
                "code": "BILATERAL_ASYMMETRY",
                "severity": "WARNING",
                "title": "Lateral Asymmetry / Hip Shift",
                "message": f"Left vs Right joint angle disparity of {asymmetry_deg:.1f}°.",
                "tactical_cue": "Distribute drive evenly through both legs. Avoid lateral hip shifting.",
                "value": round(float(asymmetry_deg), 1),
                "threshold": 14.0
            })

        # Calculate Form Quality Index (FQI) [0 - 100%]
        # Base: 100%, each critical violation deducts 25%, warning deducts 12%
        deductions = 0
        for v in violations:
            if v["severity"] == "CRITICAL":
                deductions += 25
            else:
                deductions += 12

        form_quality_index = max(10, 100 - deductions)

        self.active_violations = violations
        if violations:
            self.violation_history.append({
                "timestamp": telemetry.get("timestamp", 0.0),
                "violations": violations
            })

        return {
            "violations": violations,
            "has_violations": len(violations) > 0,
            "has_critical": any(v["severity"] == "CRITICAL" for v in violations),
            "form_quality_index": form_quality_index,
            "joint_stress": joint_stress
        }
