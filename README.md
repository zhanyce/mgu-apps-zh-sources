# MGU 中文应用构建源码

车机请添加 [zhanyce/mgu-apps-zh](https://github.com/zhanyce/mgu-apps-zh)，选择 **发布版本（Releases）**。浏览应用和安装说明见[中文应用目录](https://zhanyce.github.io/mgu-apps-zh/)。本仓库只供构建使用，无需添加到车机。

## 维护源码

- `mgu-repo.json` 登记应用、工具和构建输入，路径相对于本仓库根目录。
- `sources/projects/` 保留上游源码、原项目提交记录、中文适配及项目许可。`sources/shared/` 保存按内容区分的共享文件。`sources/zh/` 保存中文资源。
- `tools/` 内的脚本是安装包的构建输入。变更后，发布器会复核引用它们的所有组件。
- 应用目录、网站、运行组件源、质量检查与 GitHub Releases 由[主仓库](https://github.com/zhanyce/mgu-apps-zh)维护。请从主仓库检出 `src` 子模块，在主仓库根目录执行[维护检查](https://github.com/zhanyce/mgu-apps-zh/blob/main/docs/releases.md)。

每次更新先提交源码，再由主仓库固定本仓库的完整提交。仅变更此仓库不会触发发布。禁止提交私有 SDK、生成的安装包、缓存或车辆数据。

## 许可

应用、组件、字体和译文遵循各自的许可证和原项目署名，见各项目目录和 [licenses](licenses/)。本项目的构建工具采用 [MIT 许可证](LICENSE)。
