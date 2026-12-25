# PinPilot

把 ESP32 的 GPIO 绑定到 Android 控件、实时曲线和可旋转的 3D 模型。打开应用就能离线试用。接入新板卡时，板端声明允许使用的引脚，手机根据能力表生成可选项。

[下载 Android 测试版](https://github.com/Z-bitlance/PinPilot/releases/download/v0.1.0/PinPilot-debug.apk) · [下载离线交互预览](https://github.com/Z-bitlance/PinPilot/releases/download/v0.1.0/PinPilot-preview.html) · [接入板卡](docs/boards.md) · [通信协议与扩展](docs/protocol.md)

<p align="center">
  <img src="docs/images/arm.png" alt="机械臂精细调节" width="24%">
  <img src="docs/images/stick.png" alt="工业模式摇杆" width="24%">
  <img src="docs/images/mapping.png" alt="GPIO 通道绑定" width="24%">
  <img src="docs/images/signal.png" alt="输入采样曲线" width="24%">
</p>

**v0.1.0 是开发预览版。** APK 使用 Android 调试签名，声明最低 API 26。3D 视图需要能运行 WebGL 2 的现代系统 WebView。HTML 可在桌面浏览器中直接打开，硬件通信由 Android 原生层提供。协议使用明文配对码，只适合可信、隔离的实验环境。工业模式指界面风格。

## 从第一只舵机开始

1. 在模拟模式下拖动「底座旋转」，模型和 GPIO 3 的目标值会同步变化。点数字直接输入角度，点加减键每次微调一度。
2. 拖动模型切换视角。点模型上的 GPIO 标签，查看通道、名义脉宽和对应动作。切到「摇杆控制」可同时驱动两个关节。摇杆松开后回中，目标停留在最后的位置。
3. 在「引脚映射」里点通道，可换针、互换兼容引脚、设置限幅和反向输出。方案可复制为 JSON，在同板型、同模板之间导入。模拟与实机的本地配置分开保存。
4. 点左上角的模板名称，可选三轴机械臂、双轴云台或 GPIO 实验台。点右上角月亮或太阳切换界面。设备页提供 ESP32-C3、ESP32-S3、ESP32 三种模拟配置。
5. 打开「信号」，点选通道查看最近 10 秒的趋势、最小值、均值和最大值。暂停仅冻结图表。输入来自模拟器或板端采样，输出曲线来自模拟值或板端确认的逻辑设定值。

| 模板 | 可操作的输出 | 可选输入 |
| --- | --- | --- |
| 三轴机械臂 | 底座、肩部、肘部三路位置舵机 | 电位器、限位开关 |
| 双轴云台 | 两路位置舵机、一路 PWM 补光 | 光敏输入 |
| GPIO 实验台 | 数字电平、PWM、舵机，可新增或删除通道 | 数字输入、ADC |

输入名称是示例角色。限位通道只显示信号，没有联锁逻辑。关节模型按目标值演示运动，没有编码器反馈、碰撞检测或实际行程校准。没有适配固件的开发板需先实现 [PinPilot v1](docs/protocol.md)。

## 本地开发

使用 Node.js 22 或更新版本、npm、Python 3 和 Bash。构建 APK 还需要 JDK 17、Android SDK Platform 34、Build Tools 36.0.0 和 zip。可用 `ANDROID_SDK_ROOT`、`BUILD_TOOLS_VERSION`、`ANDROID_DEBUG_KEYSTORE` 覆盖默认路径或版本。构建脚本在缺少调试密钥时通过 keytool 生成。

```sh
npm ci
npm test
npm run build
npm run apk
```

- `build/www/index.html` 是包含 Three.js、样式和模型代码的单文件预览，打开时不依赖 CDN。
- `build/PinPilot-debug.apk` 可用 `adb install -r build/PinPilot-debug.apk` 安装到测试设备。
- 首次运行浏览器测试前用 `npx playwright-core install chromium` 安装测试浏览器，然后运行 `npm run smoke`。截图写入 `build/screens/`。

| 层 | 入口 | 扩展点 |
| --- | --- | --- |
| 模板与会话 | [core.js](src/core.js) | 模式、能力、角色、校验、收发顺序 |
| 操作面板 | [main.js](src/main.js) · [ui.css](src/ui.css) | 精调、摇杆、映射、曲线、样式 |
| 3D 设备 | [scene.js](src/scene.js) | 关节层级、动作函数和标注锚点 |
| Android | [MainActivity.java](android/src/io/pinpilot/app/MainActivity.java) | 本地 WebView、TCP、BLE GATT、生命周期 |
| MicroPython | [pinpilot.py](firmware/pinpilot.py) · [protocol.py](firmware/protocol.py) | 板端收发、超时释放、GPIO 与 PWM 适配 |

## 已验证的范围

- 10 项 JavaScript 测试、7 项 Python 测试，包含模拟 GATT 事件、超时释放和 PWM 换算。浏览器回归覆盖三类模板、深浅主题、摇杆、通道增删、引脚互换、导入与保存。
- Android 14 模拟器安装与启动、3D 显示、滑杆与摇杆。经本机 TCP 测试端点验证能力读取、输入曲线、写入回执、停止、切后台断开。测试端点复用固件协议层，使用虚拟 I/O。
- 两个板端程序通过 MicroPython `mpy-cross` 1.29.0 编译。实体开发板、实体 BLE 链路、物理 GPIO 波形、供电和负载动作仍需在台架上验证。

3D 渲染使用 [Three.js](https://github.com/mrdoob/three)，其 MIT 许可随单文件构建产物一起分发。
