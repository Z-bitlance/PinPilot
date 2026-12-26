# 不接设备的联调与验收

以下命令在项目根目录执行。下载固件包后也可以在解压目录运行其中的三个虚拟板脚本。虚拟板使用固定测试码 `TestOnly`。TCP 和 TLS 只监听 `127.0.0.1`，蓝牙用 Android 模拟器内的虚拟控制器。它们都不会打开物理引脚。

## 用自己的方案模拟一块板

在应用里进入「引脚映射 → 通道方案」，用「导出 JSON」保存自己的映射。把文件放到电脑，也可从随包示例开始。

| 方案 | 模拟资源 | 可以检查的操作 |
| --- | --- | --- |
| [三轴机械臂](../examples/arm-limited.json) | C3，3 路舵机，1 路 ADC，1 路数字输入 | 检查限幅和肩部的反向映射 |
| [传感云台](../examples/sensor-reversed.json) | S3，2 路 ADC | 观察升序和降序标定，核对 CSV 原始值 |
| [混合实验台](../examples/bench-mixed.json) | ESP，数字输入与输出、PWM、ADC 和舵机 | 将电平与 PWM 置零，观察舵机指令保持不变 |

先为本机测试生成独立身份，再启动虚拟板。首次运行需准备 Python 3.9+ 和 OpenSSL。若目录已经存在，跳过第一条命令或另选目录。

```sh
python3 firmware/create_identity.py .private/demo
python3 tests/loopback.py --tls .private/demo --profile examples/arm-limited.json
```

1. 将 `.private/demo/pinpilot-public.pem` 放到 Android 模拟器。打开 PinPilot 的「设备 → Wi-Fi TLS」，导入公开证书并核对完整指纹。[证书选择与更新](tls.md)介绍了文件用途。
2. 输入 `10.0.2.2` 和 `TestOnly`。连接后，机械臂第一轴应限制在 60° 到 120°，另外两轴分别为 45° 到 135°、40° 到 145°。连接和启用本身都不应出现 `SET`。
3. 虚拟板读取方案中的板型、引脚、模式和范围。它不会传回名称、反向、标定和起始姿态。要验证这些客户端设置，先把同一份方案保存到本机方案库，连接后在输出锁定时核对并应用这份方案。
4. 在虚拟板上启用输出，将反向的肩部目标填成 60°，日志应出现 `SET 4 S 120`。切到信号页，点「停止输出」，应出现 `RELEASE` 和 `TX !`。断开连接后不再发指令。
5. 需要测试另一个板时可用 Ctrl+C 退出，替换 `--profile` 后的路径再启动。加 `--once` 将在一个客户端断开后退出。省略 `--profile` 时提供 P1 演示板，省略 `--tls` 时只在本机提供 8765 明文兼容测试。

## 虚拟蓝牙

需要运行支持 [Android Netsim 的模拟器和 Bumble](https://google.github.io/bumble/platforms/android.html)。在模拟器所在电脑上执行，示例使用 Python 3.12 的独立虚拟环境。

```sh
python3.12 -m venv build/ble
build/ble/bin/python -m pip install 'bumble[android]==0.0.236'
build/ble/bin/python -u tests/ble_loopback.py --profile examples/arm-limited.json
```

出现 `Android Netsim ready` 后，在模拟器中选「蓝牙 BLE」，授权扫描，输入测试码，选择地址 `C0:DE:00:02:00:01`。可复用上述读写和停止步骤。省略 `--profile` 时提供 P2 演示板，仅 GPIO 3 配置 60° 至 120° 的舵机限幅。脚本使用虚拟蓝牙栈，Android 端会实际调用 [BluetoothGatt](https://developer.android.com/reference/android/bluetooth/BluetoothGatt) 的服务发现、订阅和写入接口。射频、实际配对行为和特定板卡的 BLE 固件仍需单独验证。

## Unix MicroPython

可选测试需要启用 `ssl`、`select` 和 `socket` 的 [MicroPython Unix 端口](https://github.com/micropython/micropython/blob/v1.29.0/ports/unix/README.md)。以下第二条命令供 Android 使用，模拟器连接方式和证书与前面的 TLS 示例相同。末尾的 `1` 表示服务端只接收一个客户端。

```sh
export MPY=/path/to/micropython
"$MPY" tests/mp_loopback.py .private/demo 8766 1
```

完整源码里还提供自动互操作检查。命令使用临时证书和回环端口，编译 Android 项目中的证书校验类，并用 Unix MicroPython 运行相同的 `pp_stream.py` 和 `protocol.py`。覆盖正常停止、越界写入、半帧超时释放。需要 JDK 17 和 OpenSSL。

```sh
python3 tests/micropython_check.py "$MPY"
```

## 维护者回归

从完整源码安装依赖。`npm test` 执行 Node 和 Python 测试，缺少 JDK 或 OpenSSL 时 TLS 互操作测试会被跳过，应检查这两组结果。`npm run smoke` 运行浏览器交互和模拟 Android 桥接测试，并保存模拟模式截图。浏览器脚本检查模型像素、上下文丢失、视角、标签位置、小屏、横屏、标定、操控、文件、限幅和延迟回执。

```sh
npm ci
npx playwright-core install chromium
npm run smoke
npm run package
cd build/release
shasum -a 256 -c SHA256SUMS.txt
```

发布前还应在测试设备或 Android 模拟器安装待发的 APK，验证冷启动有模型、连接默认锁定、系统文件选择器、权限、蓝牙与 TLS、导航和弹窗内停止。收到停止回执后应回到锁定。输出启用时直接切到后台，客户端关闭连接，若缺少停止回执，返回时显示「停止未确认」。这一状态需要人工核对设备。

在虚拟板上通过上述步骤只能验证软件约定。连接硬件前请参照[板卡接入](boards.md)，逐项核对引脚占用、电平、PWM 波形、反馈、断链行为、独立保护和机械行程。
