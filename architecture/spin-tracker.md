# Spin Tracker 实时训练

入口 `/spin-tracker`。需求与测量协议见 [live.md](../knowledge/features/spin/live.md)。

- 架机：初始不请求权限。用户打开相机，画面完整等比显示，按需切镜头和调整设备参数。预览看取景质量；准备时间允许独自训练的人走到镜头前。拒绝、设备断开、模型加载失败可恢复。
- 训练：每组新建独立的周期检测器。MediaPipe → 带时间的肩髋踝 → 整圈 → 阈值事件 → HUD、曲线、可选语音。模型只在预览和训练时工作；可选 MediaRecorder 只录制训练期间的无声原片。演示数据为合成轨迹，通过同一检测器，单独标识，不请求摄像头，不进入历史。
- 复盘：停止时释放相机，含中断的组保留已识别圈数。无整圈时解释缺测；可逐圈核对、回看和自行保存原片。浏览器仅保存最近 20 组有整圈的真实摘要和偏好，支持删除，禁用存储仍可训练。关闭复盘即释放临时录像。没有向报告服务发送数据。
- 验收：检查授权中取消、无人体、倒计时取消、停止/再练、切到后台、存储禁用、关闭录像、保存取消、屏幕旋转。测试公式用 `cd web` 后的 `yarn test`，生产构建用 `VITE_BACKEND_BASE_URL=https://api.foreverart.vip yarn build --outDir dist`。

## 发布路径

`master` 上推送 `web/**` 会触发 `.github/workflows/deploy-backend.yml`。Node 20、冻结 Yarn 锁文件，构建 `web/dist`，连同 Go 服务、管理端和 TrendRadar 通过 SSH 部署；`web/nginx.conf` 从 `web/dist` 为 app.foreverart.vip 返回 SPA，重载 Nginx 并重启 API。入口缓存可达一小时。上线检查入口、新哈希资源与 `/mediapipe/` 模型实际返回值，并在手机 HTTPS 环境验收权限及录像。

`build-spa.yml` 对匹配的前端源码另行构建，把根目录 `index.html`、`404.html`、`assets/`、`mediapipe/` 提交回 `master`。两个任务独立，资源名不一定相同。不要用根目录产物代替 app 域名的发布验证。前端工作流没有 Vitest 门禁，发布前需自行运行。回滚需恢复对应源码重新构建，考虑同时部署的其他服务。
