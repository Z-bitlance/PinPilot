# PinPilot

为 ESP32 等开发板搭建 Android 控制面板。把 GPIO 绑定到滑杆、摇杆、实时曲线和可旋转的 3D 模型，用同一份 JSON 在不同板卡间迁移接线与标定。应用内置模拟器，离线即可体验。

[下载 Android 测试版](https://github.com/Z-bitlance/PinPilot/releases/download/v0.2.0/PinPilot-debug.apk) · [离线交互预览](https://github.com/Z-bitlance/PinPilot/releases/download/v0.2.0/PinPilot-preview.html) · [MicroPython 固件与示例](https://github.com/Z-bitlance/PinPilot/releases/download/v0.2.0/PinPilot-firmware.zip) · [SHA-256](https://github.com/Z-bitlance/PinPilot/releases/download/v0.2.0/SHA256SUMS.txt)

<p align="center">
  <img src="docs/images/arm.png" alt="轻盈模式下的三轴机械臂和逐度精调" width="24%">
  <img src="docs/images/stick.png" alt="工业模式下的双轴摇杆" width="24%">
  <img src="docs/images/mapping.png" alt="引脚能力与通道绑定" width="24%">
  <img src="docs/images/dual.png" alt="两路 ADC 在同一时窗内对照" width="24%">
</p>

**v0.2.0 开发预览版**使用 Android 调试签名，最低 API 26。请使用较新的系统 WebView。3D 视图使用 WebGL 2，无可用上下文时切换到可操作的二维示意图。单文件 HTML 下载后可在现代桌面浏览器中打开，Wi-Fi 和蓝牙通信由 Android 原生层提供。

## 第一次上手

1. **精调一个关节**　打开应用，在模拟模式下拖动「底座旋转」。点数字输入角度，点加减键逐度调整。拖动模型转动视角，双指缩放。点模型上的 GPIO 标签查看映射值、名义脉宽和信号记录。
2. **同时控制两个轴**　进入「摇杆控制」，点「双轴 · 线性」调整速度、中心死区和响应曲线。只想动一个轴时选「仅 X」或「仅 Y」。松手后摇杆回中，目标保留。右上角可切换明亮的轻盈模式和深色工业模式。
3. **把输入变成运动**　点模型左上角的模板名，选择「传感云台」。用两个已知端点标定每一路 ADC，观看模型随输入变化。点「双通道对照」冻结曲线、拖动游标或导出 CSV。
4. **换板继续用**　在「引脚映射 → 通道方案」保存副本。在「设备」切换 ESP32-C3、ESP32-S3 或 ESP32 模拟板，再从本机方案库选择同一副本。核对自动分配的 GPIO 和范围，确认后应用。

<p align="center">
  <img src="docs/images/sensor.png" alt="输入驱动的只读传感云台" width="24%">
  <img src="docs/images/transfer.png" alt="从 ESP32-C3 到 S3 的换针预览" width="24%">
  <img src="docs/images/eight.png" alt="自定义八路 GPIO 实验台" width="24%">
  <img src="docs/images/signal.png" alt="采样时窗与主通道统计" width="24%">
</p>

## 四个内置模板

| 模板 | 控制与采集 | 可下载的方案 |
| --- | --- | --- |
| 三轴机械臂 | 3 路位置舵机，可选 ADC 和数字输入 | [三路限幅、肩部反向](examples/arm-limited.json) |
| 双轴云台 | 2 路位置舵机、PWM 补光，可选 ADC | 内置默认方案 |
| 传感云台 | 2 路只读 ADC，分别做两点标定，推算角度 | [俯仰反向标定](examples/sensor-reversed.json) |
| GPIO 实验台 | 自定义 1 至 8 路数字输入、数字输出、PWM、舵机、ADC | [五种信号混合](examples/bench-mixed.json) |

[方案、标定与信号指南](docs/projects.md)介绍 JSON 格式、跨板匹配、反向映射和 CSV 字段。波形提供 2、10、30 秒时窗。实际连接时，统计仅使用收到的有效采样或写入回执。暂停图表时，设备采集和心跳继续。

<p align="center"><img src="docs/images/compact-844.png" alt="横屏同时显示 3D 模型和控制区域" width="82%"></p>

## 接入设备

- **没有硬件时**，可以在电脑上运行[虚拟板](docs/verification.md)，把导出的方案作为引脚能力表，验证 Android 的 TLS、BLE、输入更新和输出回执。应用内模拟模式无需电脑。
- **接入 MicroPython 板卡时**，先按[板卡接入](docs/boards.md)核对原理图、可用引脚和模式。默认使用 [Wi-Fi TLS](docs/tls.md)，手机导入并核对每块板的公开证书。明文 Wi-Fi 和 BLE 仅用于可信、隔离的实验环境。
- **已有固件时**，客户端兼容 P1。新版参考端配置 `OUTPUT_LIMITS` 或独立 `ENABLE` 输入后使用 P2，需先升级客户端。手机读取板端范围，并与本机限幅取交集。通信协议和移植接口见 [P1 / P2 说明](docs/protocol.md)。

每次连接默认锁定输出，切换方案或启用不会回放历史动作。调节后才发指令。正常停止会等待板端回执。启用期间异常断开时，界面会提示「停止未确认」，需要核对设备状态。板端软件超时依赖主循环正常运行。

**使用边界**　工业模式是界面风格。输出回执只代表板端处理了设定值，传感云台显示标定后的估算值。低频趋势不能测量 PWM 脉冲形状。限位开关示例仅显示输入。接入机构前请先断开负载检查接线、行程、停止和失联行为，并配置独立的物理保护。

## 本地开发

准备 Node.js 22+、npm、Python 3.9+、Bash。构建 APK 另需 JDK 17、Android SDK Platform 34、Build Tools 36.0.0 和 zip。TLS 测试需要 OpenSSL 或 LibreSSL。

```sh
npm ci
npm run build
npm test
npx playwright-core install chromium
npm run smoke
npm run package
```

- `npm run build` 生成 `build/www/index.html`，包含 Three.js、样式和模型，无需 CDN。
- `npm run apk` 生成 `build/PinPilot-debug.apk`。可设置 `ANDROID_SDK_ROOT`、`BUILD_TOOLS_VERSION`、`ANDROID_DEBUG_KEYSTORE`，缺少调试密钥时会在本机创建。
- `npm run package` 运行单元测试并构建 APK，在 `build/release/` 生成 APK、同内容 HTML、固件包和校验文件。固件包按公开文件清单打包。浏览器回归单独执行。
- [联调与验收](docs/verification.md)包含模拟器、Unix MicroPython、虚拟 BLE 和回归步骤。开发预览已在 Android 14 模拟器与虚拟 I/O 上联调。实体开发板、无线环境、物理 GPIO 波形和带负载运动仍需实测。

| 想扩展的部分 | 入口 |
| --- | --- |
| 板型、模板和引脚分配 | [core.js](src/core.js) · [profiles.js](src/profiles.js) · [signals.js](src/signals.js) |
| 3D 模型、相机、二维后备视图 | [scene.js](src/scene.js) · [orbit.js](src/orbit.js) · [schematic.js](src/schematic.js) |
| 手感、输入换算、采样与曲线 | [joystick.js](src/joystick.js) · [sensor.js](src/sensor.js) · [trace.js](src/trace.js) · [scope.js](src/scope.js) |
| 界面、方案库和连接会话 | [main.js](src/main.js) · [ui.css](src/ui.css) · [profile-ui.js](src/profile-ui.js) · [session.js](src/session.js) |
| Android WebView、文件、TCP/TLS、GATT | [Android 原生层](android/src/io/pinpilot/app/) |
| MicroPython GPIO 与传输 | [pinpilot.py](firmware/pinpilot.py) · [protocol.py](firmware/protocol.py) · [pp_stream.py](firmware/pp_stream.py) |

3D 渲染使用 [Three.js](https://github.com/mrdoob/three)，其 MIT 许可随单文件构建产物一起分发。
