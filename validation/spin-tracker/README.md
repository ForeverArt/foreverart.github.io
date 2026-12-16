# Spin Tracker 实拍验证，2026-12-16

生产版本 [3a7c3c3](https://github.com/ForeverArt/foreverart.github.io/commit/3a7c3c32a06feb3c9b8937247d72333b727cdb2f)，入口 `https://app.foreverart.vip/spin-tracker`，实测 JS `index-wDg5wDvt.js`。使用 Chromium、真实 MediaPipe、原始画幅和 1× 文件时间轴，选择自由练习，整段导入、逐帧分析后读出训练记录。没有模拟关节点或修改网页算法。本轮只测文件分析，没有对耳机和实时相机延迟打分。

小红书公开搜索在本次网络环境返回 300012，公开索引没有检索到能同时核实文案和视频的对应笔记。本轮是独立的公开素材对照集：5 个来源、7 个文件。大学社团三段同源。个人练习与大学社团不是初学者标签；赛事身份来自原作者文案。没有用人气、点赞或运动员履历替代对画面的判断。

## 观察与结果

全部 1,692 帧解码成功，其中 1,543 帧通过肩髋观测门限（91.2%）。12 个参考区间内人工数到 66 个连续周期，系统输出 28 个。全文件合计输出 42 个周期，其中 37 个无明确姿态，4 个为蹲姿，1 个为直立。2 个非定点旋转对照区间各有 1 次完整误计。漏计、误计、边界相位和重复来源并存，**不能将 28/66 作为准确率或召回率**。

| 来源及文案 | 画面核对与样本用途 | 选段参考圈 → 系统圈 | 全片系统分组 |
|---|---|---:|---|
| [Jeff · Scratch Spin](https://archive.org/details/Scratch_Spin) 个人练习 | 自由腿展开到交叉收紧，加速明显；多人背景、镜头变焦、前景遮脚。只核对身体周期。 | 展开 4 → 0；收紧 9 → 5 | 2、1、4、2、1 |
| [UNL 社团 · Upright](https://commons.wikimedia.org/wiki/Special:Redirect/page/76199702) | 一次连续旋转中有躯干姿态变化；远景，后段回直。分组碎裂。 | 7 → 6；2 → 2 | 4、1、4 |
| UNL 社团 · Sit | 低位保持且周期逐渐变长；躯干前屈、四肢重叠。 | 6 → 0 | 无 |
| UNL 社团 · Flying Camel | 只核对接跳之后的燕式；身体长时间近水平。唯一输出在起身之后。 | 4 → 0 | 1 |
| [Deniss Vasiljevs · 世锦赛蹲转](https://commons.wikimedia.org/wiki/Special:Redirect/page/165077700) | 低位伸展转入交叉姿态，选段计圈吻合，但整片仅 4 圈识别为蹲姿。 | 3 → 3；9 → 9 | 14 |
| [Jason Brown · 抓足燕式](https://commons.wikimedia.org/wiki/Special:Redirect/page/165077741) | 抓足形态持续，周期可见，108/113 帧肩髋可用，唯一检出圈姿态待确认。 | 6 → 1 | 1 |
| [Nina Pinzarrone · 两段旋转](https://commons.wikimedia.org/wiki/Special:Redirect/page/165077760) | 直立变化、连接滑行、躬身提刀。运动员明显离开原地后仍有误计。 | 2 → 1；9 → 1；5 → 0 | 1、5、1 |

**口径**：`clips.json` 中 `marks` 是在带帧号的画面上按同向重复姿态人工选取的近似帧（0 起算），相邻两个标记为一个周期。不同区间的间隙不补算。每个参考区间单独计算 `60 × fps × (标记数 - 1) / (末帧 - 首帧)`；系统周期中点落在半开区间 `[首帧,末帧)` 才计入。负例要求检测周期全落在区间内。全片分组独立计算，所以和选段计数不必相等。人工看图有约 1–3 帧定位误差，单人标注且未盲测，文案没有逐圈标准答案。参考 RPM 按发布视频时间轴折算，无法证明原始拍摄未变速。跟拍视频不能作为冰面走位真值。

**影响**：目前可用来慢放、人工标记和比较。自动计圈、动作分类、基于分组的个人最佳与技术提示不适宜单独作为训练达标依据。尤其注意 `自由练习` 的圈数不代表姿态已确认。优先排查肩线投影缩短、左右肩交换、可见度中断和连接步误报；应分别记录周期连续性和姿态识别的置信度。以上是待验证的解释，不是本次已经证实的根因。

## 复测

1. 见 [clips.json](clips.json) 的来源、作者、许可、原片 URL 与摘要。视频不入库。直接使用 `practice.mp4`、`sit.webm`、`camel.webm`、`combo.webm`；社团源片命名为 `club.webm`。本机素材目录是 `/tmp/opencode/spin-eval-dec16`。
2. 社团三段按 `sourceFrames` 的左闭右开帧范围裁剪，保留 1920×1080，不改播放速度。命令模板：`ffmpeg -i club.webm -vf "trim=start_frame=2560:end_frame=2728,setpts=PTS-STARTPTS" -c:v libx264 -threads 5 -preset veryfast -crf 15 -fps_mode passthrough -an club-upright.mp4`。其余两段也按清单取帧。编码器版本差异会改变哈希；脚本拒绝与本次不一致的文件，需另作版本记录。
3. 从本目录运行 `node evaluate.cjs /tmp/opencode/spin-eval-dec16 --from-logs` 可用本次每条片段的本地 JSON 重算。去掉 `--from-logs` 通过真实网页重跑，需提供 Node 20 和 Playwright Chromium；环境变量 `SPIN_URL` 可指定候选版本，`SPIN_RESULT` 可指定新的输出文件。默认输出在素材目录，不能覆盖仓库中的 [本次基线](results-3a7c3c3.json)。
4. 新增小红书材料时，记录笔记链接、作者文案、是否原速、单镜头起止、同向参考帧与负例。按人而非按片段划分后续调参和留出样本，单独覆盖固定机位、正反直立、初学者、连续多组和未起转。
