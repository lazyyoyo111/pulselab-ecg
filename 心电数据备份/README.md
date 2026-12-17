# PulseLab 心电数据备份

## 3.0 补充数据

- PTB-XL-1.0.3 目录保存 Wagner 等人的 [PTB-XL](https://physionet.org/content/ptb-xl/1.0.3/) 受试者子集。320 组 records100 与 records500 文件按 subset.json 配对，各含 .hea 和 .dat，使用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
- svdb 目录保存 [MIT-BIH Supraventricular Arrhythmia Database 1.0.0](https://physionet.org/content/svdb/1.0.0/) 的 800–809 号记录、头文件及逐拍标注，采用 [ODC-BY 1.0](https://opendatacommons.org/licenses/by/1-0/)。用于探索性外部验证。
- 在同级心电图实验室中运行 npm run verify:data，可核验原归档的 290 份文件及以上 1,310 份文件。后者与各自目录的 SHA256SUMS.txt 比对。[使用及复现](../心电图实验室/docs/3.0使用与复现.md)

## 前期数据与来源

原始数据从 PhysioNet 获取。本次增加的 12 条使用 PhysioNet 公开 S3 镜像，逐一比对版本 1.0.0 官方 SHA-256 清单。MIT-BIH 记录保留版本 1.0.0 下载原件。噪声记录的版本页提供介绍和引用，实际文件从 PhysioNet 官方归档取得。

| 目录 | 数据 |
| --- | --- |
| `原始记录/mitdb/` | 开发 100、101，留出测试 105、118、119、208，扩展 103、106、108、109、111、112、113、114、115、116、117、121、122、123、124、200、201、202、203、205、209、223。每条含 `.dat` 双导联时序、`.hea` 头文件、`.atr` 标注。含 PhysioNet 官方 SHA256SUMS |
| `原始记录/nstdb/` | 118e24、118e12、118e06、118e00，每条保留同样三种原始文件 |
| `浏览器片段/` | 九段共 18 个派生 CSV，每段 36 秒。波形表保存两路 mV 时序，参考表保存对应心拍时间和类型 |
| `校验清单.json` | 30 个原始文件和 18 个派生文件的大小、SHA-256 及下载来源 |
| `扩展片段/` | 88 个图谱片段的双导联波形及参考标注，共 176 个 CSV。波形的第一列信号统一为 MLII，原始通道号保留在结果中 |
| `扩展校验清单.json` | 66 个扩展原始文件和 176 个派生文件的大小与 SHA-256 |

浏览器片段 100、119、208 从原始记录开始。105 从第 325 秒开始，用于观察原记录中的伪迹。118 与四条噪声记录均从第 300 秒开始，便于同一窗口对齐。六条完整 MIT-BIH 记录和四条加噪记录均用于脚本实验。九段浏览器片段保留原采样率 360 Hz，波形及参考时间改用片段内相对秒。

在本目录运行 `node 验证备份.js` 可逐一核对归档。完整实验按项目复现说明执行。 [实验文档](../心电图实验室/docs/复现实验.md)

## 数据出处与许可

George B. Moody、Roger G. Mark，MIT-BIH Arrhythmia Database v1.0.0。 [PhysioNet 与 DOI](https://doi.org/10.13026/C2F305)

George B. Moody、W. E. Muldrow、Roger G. Mark，MIT-BIH Noise Stress Test Database v1.0.0。 [PhysioNet 与 DOI](https://doi.org/10.13026/C2HS3T) · [原始文件实际下载入口](https://archive.physionet.org/physiobank/database/nstdb/)

两个数据集均使用 Open Data Commons Attribution License v1.0。保留数据集作者、数据名称、DOI 和许可。浏览器数据是对原始记录的截取、解码与时间重定位。 [ODC-BY 1.0](https://opendatacommons.org/licenses/by/1-0/)
