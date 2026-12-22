"""
Spatial and Temporal Filtering Module
Implements:
1. Adaptive 1D/ND Exponential Low-Pass Filter (One-Euro Filter) for low-latency jitter elimination.
2. Savitzky-Golay Polynomial Smoother for continuous velocity and acceleration estimation.
"""

import math
import numpy as np
from typing import Optional, Union, List


class OneEuroFilter:
    """
    Adaptive 1D/ND One-Euro Filter (Casiez et al., 2012).
    Dynamically modulates cutoff frequency based on movement speed:
    - Low speeds: low cutoff frequency -> extreme smoothing, jitter elimination.
    - High speeds: high cutoff frequency -> zero phase lag on fast transitions.
    """

    def __init__(
        self,
        t0: float = 0.0,
        x0: Optional[np.ndarray] = None,
        min_cutoff: float = 1.0,
        beta: float = 0.007,
        d_cutoff: float = 1.0,
    ):
        self.min_cutoff = float(min_cutoff)
        self.beta = float(beta)
        self.d_cutoff = float(d_cutoff)
        self.x_prev: Optional[np.ndarray] = np.array(x0, dtype=np.float64) if x0 is not None else None
        self.dx_prev: Optional[np.ndarray] = None
        self.t_prev: float = float(t0)

    @staticmethod
    def _smoothing_factor(t_e: float, cutoff: Union[float, np.ndarray]) -> Union[float, np.ndarray]:
        r = 2 * math.pi * cutoff * t_e
        return r / (r + 1)

    def filter(self, x: Union[float, List[float], np.ndarray], timestamp: float) -> np.ndarray:
        x_arr = np.array(x, dtype=np.float64)

        if self.x_prev is None:
            self.x_prev = x_arr
            self.dx_prev = np.zeros_like(x_arr)
            self.t_prev = timestamp
            return x_arr

        t_e = timestamp - self.t_prev
        if t_e <= 1e-6:
            return self.x_prev

        # Estimate derivative of the signal
        dx = (x_arr - self.x_prev) / t_e
        if self.dx_prev is None:
            self.dx_prev = np.zeros_like(dx)

        a_d = self._smoothing_factor(t_e, self.d_cutoff)
        dx_hat = a_d * dx + (1 - a_d) * self.dx_prev

        # Compute dynamic cutoff frequency
        speed = np.abs(dx_hat)
        cutoff = self.min_cutoff + self.beta * speed

        # Filter the signal with the dynamic cutoff
        a = self._smoothing_factor(t_e, cutoff)
        x_hat = a * x_arr + (1 - a) * self.x_prev

        # Store previous states
        self.x_prev = x_hat
        self.dx_prev = dx_hat
        self.t_prev = timestamp

        return x_hat

    def reset(self):
        self.x_prev = None
        self.dx_prev = None
        self.t_prev = 0.0


class KeypointsFilterBank:
    """
    Maintains a bank of One-Euro filters across multiple landmarks/keypoints (e.g. 33 MediaPipe joints).
    """

    def __init__(self, num_keypoints: int = 33, dims: int = 3, min_cutoff: float = 1.2, beta: float = 0.05):
        self.num_keypoints = num_keypoints
        self.dims = dims
        self.filters = [
            OneEuroFilter(min_cutoff=min_cutoff, beta=beta, d_cutoff=1.0)
            for _ in range(num_keypoints)
        ]

    def filter(self, keypoints: np.ndarray, timestamp: float) -> np.ndarray:
        """
        Args:
            keypoints: ndarray of shape (num_keypoints, dims)
            timestamp: frame timestamp in seconds
        Returns:
            filtered_keypoints: ndarray of shape (num_keypoints, dims)
        """
        filtered = np.zeros_like(keypoints, dtype=np.float64)
        for i in range(min(len(keypoints), len(self.filters))):
            filtered[i] = self.filters[i].filter(keypoints[i], timestamp)
        return filtered

    def reset(self):
        for f in self.filters:
            f.reset()


class SavitzkyGolayTrajectorySmoother:
    """
    Sliding window Savitzky-Golay polynomial filter.
    Computes smoothed signal, instantaneous velocity, and angular/linear acceleration.
    """

    def __init__(self, window_size: int = 7, poly_order: int = 2):
        if window_size % 2 == 0:
            window_size += 1
        self.window_size = window_size
        self.poly_order = poly_order
        self.buffer: List[float] = []
        self.time_buffer: List[float] = []

    def update(self, val: float, timestamp: float) -> dict:
        """
        Updates buffer with latest value and returns smoothed value, 1st derivative (velocity), and 2nd derivative.
        """
        self.buffer.append(float(val))
        self.time_buffer.append(float(timestamp))

        if len(self.buffer) > self.window_size:
            self.buffer.pop(0)
            self.time_buffer.pop(0)

        n = len(self.buffer)
        if n < 3:
            # Not enough points for polyfit
            return {
                "val": float(val),
                "velocity": 0.0,
                "acceleration": 0.0
            }

        # Approximate average dt
        dt = (self.time_buffer[-1] - self.time_buffer[0]) / (n - 1) if n > 1 else 0.033
        if dt <= 1e-6:
            dt = 0.033

        # Local coordinates centered at the latest frame
        x = np.arange(n) - (n - 1)
        y = np.array(self.buffer)

        poly_deg = min(self.poly_order, n - 1)
        coeffs = np.polyfit(x, y, deg=poly_deg)

        # Evaluate polynomial and its derivatives at x = 0 (current time)
        # Poly: p(x) = c0*x^2 + c1*x + c2  (for deg 2)
        val_smooth = float(coeffs[-1])

        if poly_deg >= 1:
            # 1st derivative: dy/dx * (1/dt)
            vel = float(coeffs[-2]) / dt
        else:
            vel = 0.0

        if poly_deg >= 2:
            # 2nd derivative: d^2y/dx^2 * (1/dt^2)
            acc = float(2 * coeffs[-3]) / (dt ** 2)
        else:
            acc = 0.0

        return {
            "val": val_smooth,
            "velocity": vel,
            "acceleration": acc
        }

    def reset(self):
        self.buffer.clear()
        self.time_buffer.clear()
