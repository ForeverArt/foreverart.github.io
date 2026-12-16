# Feature: Spin Speed

| Field | Value |
|-------|-------|
| Feature ID | `spin.spin_speed` |
| Status | active |
| Unit | RPM (revolutions per minute) |
| Code | `rpm` in SpinMetrics |

## Definition

肩部左右 X 差信号的相邻下降过零点间距对应完整周期。见 [spin.speed](speed.md)。

## Importance

转速是观测量，无法仅凭它判定减速原因。

## Inputs

Shoulder landmarks over history + FPS.

## Formula

1. `signal = leftShoulder.x - rightShoulder.x`
2. Zero crossings (pos→neg) → full periods
3. `rpm = fps / avgPeriodFrames * 60`
4. Filter outside 30–800 RPM

## Validation

- Synthetic sinusoidal shoulder signal at known period → expected RPM
- Vitest: `computeRPM`

## References

- `knowledge/biomechanics/angular_velocity.md`
- Heuristic `minRPM`（非 ISU）
